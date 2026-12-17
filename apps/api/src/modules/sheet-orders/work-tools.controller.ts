import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { EmployeeRole, Prisma } from '@prisma/client';
import { parseCalendarDateBoundary, sumScaled } from '@processing/shared';
import { z } from 'zod';
import {
  AuthenticatedContext,
  CurrentEmployee,
  Roles,
  RolesGuard,
  SessionGuard,
  ZodValidationPipe,
} from '../../common/auth-and-validation';
import { PrismaService } from '../../prisma/prisma.service';
import { buildOrderQuery } from './order-query';
import { averageTime, orderTimes } from './order-timing';

const movement = z.object({
  amount: z
    .string()
    .trim()
    .transform((x) => x.replace(',', '.'))
    .refine(
      (x) => /^[-+]?\d{1,14}(\.\d{1,4})?$/.test(x) && Number(x) !== 0,
      'Укажите ненулевую сумму USDT с точностью до 4 знаков',
    ),
  comment: z.string().trim().max(500).default(''),
});
const newMovement = movement.extend({
  day: z.string().date().optional(),
  period: z.enum(['MORNING', 'EVENING', 'NIGHT']).optional(),
  shiftId: z.string().uuid().optional(),
});
const dayMs = 86400000;
function moscowDay(ms = Date.now()) {
  return new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
}
function range(day: string, days = 1) {
  if (!z.string().date().safeParse(day).success || day > moscowDay())
    throw new BadRequestException('Укажите дату не позднее сегодняшней');
  const end = parseCalendarDateBoundary(day, false, 'Europe/Moscow').getTime() + dayMs;
  return { gte: new Date(end - days * dayMs), lt: new Date(end) };
}

@Controller('work')
@UseGuards(SessionGuard, RolesGuard)
export class WorkToolsController implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private readonly logger = new Logger(WorkToolsController.name);
  constructor(private readonly db: PrismaService) {}

  @Get('query')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  async orderQuery(@Query('from') from = moscowDay(), @Query('to') to = moscowDay()) {
    const window = { gte: range(from).gte, lt: range(to).lt };
    if (from > to || window.lt.getTime() - window.gte.getTime() > 31 * dayMs)
      throw new BadRequestException('Выберите от 1 до 31 дня');
    return buildOrderQuery(this.db, window);
  }

  @Get('movements')
  async movements(@CurrentEmployee() auth: AuthenticatedContext, @Query('day') day = moscowDay()) {
    const employee = auth.role === EmployeeRole.EMPLOYEE;
    if (!employee) range(day);
    return this.db.workMovement.findMany({
      where: employee ? this.activeMovements(auth) : { day },
      orderBy: { createdAt: 'asc' },
    });
  }

  private activeMovements(auth: AuthenticatedContext): Prisma.WorkMovementWhereInput {
    return {
      employeeId: auth.employeeId,
      shift: { employeeId: auth.employeeId, status: { in: ['WORKING', 'ON_BREAK'] } },
    };
  }

  @Post('movements')
  async add(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(newMovement)) body: z.infer<typeof newMovement>,
  ) {
    const data = {
      amount: new Prisma.Decimal(body.amount),
      comment: body.comment,
      employeeId: auth.employeeId,
      employeeName: auth.employeeName,
    };
    if (auth.role !== EmployeeRole.EMPLOYEE) {
      const { day, period } = body;
      if (!day || !period) throw new BadRequestException('Выберите дату и период движения');
      range(day);
      return this.db.workMovement.create({ data: { ...data, day, period } });
    }
    return this.db.$transaction(async (tx) => {
      const [shift] = await tx.$queryRaw<
        { id: string; startedAt: Date; period: Prisma.WorkMovementCreateInput['period'] | null }[]
      >`
        SELECT id, started_at AS "startedAt", shift_period AS period FROM shifts
        WHERE employee_id = ${auth.employeeId}::uuid AND status IN ('WORKING', 'ON_BREAK')
        ORDER BY started_at DESC LIMIT 1 FOR SHARE`;
      if (!shift?.period || (body.shiftId && body.shiftId !== shift.id))
        throw new BadRequestException('Нужна текущая открытая смена. Обновите страницу.');
      return tx.workMovement.create({
        data: {
          ...data,
          shiftId: shift.id,
          day: moscowDay(shift.startedAt.getTime()),
          period: shift.period,
        },
      });
    });
  }
  private scope(auth: AuthenticatedContext, id: string) {
    return auth.role === EmployeeRole.EMPLOYEE ? { id, ...this.activeMovements(auth) } : { id };
  }

  @Patch('movements/:id')
  async edit(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(movement)) body: z.infer<typeof movement>,
  ) {
    const change = await this.db.workMovement.updateMany({
      where: this.scope(auth, id),
      data: { ...body, amount: new Prisma.Decimal(body.amount) },
    });
    if (!change.count) throw new NotFoundException('Движение недоступно для редактирования');
    return change;
  }

  @Delete('movements/:id')
  async remove(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const change = await this.db.workMovement.deleteMany({ where: this.scope(auth, id) });
    if (!change.count) throw new NotFoundException('Движение недоступно для удаления');
    return change;
  }

  @Get('lost-stats')
  async stats(@CurrentEmployee() auth: AuthenticatedContext) {
    const today = range(moscowDay());
    const shift = await this.db.shift.findFirst({
      where: { employeeId: auth.employeeId, status: { in: ['WORKING', 'ON_BREAK'] } },
    });
    const [closed, myShift, open] = await Promise.all([
      this.db.lostPaymentClosure.aggregate({
        where: { closedAt: today },
        _count: true,
        _sum: { rubAmount: true },
      }),
      shift
        ? this.db.lostPaymentClosure.count({
            where: { shiftId: shift.id, closedById: auth.employeeId },
          })
        : null,
      this.db.sheetPayment.count({ where: { status: 'LOST' } }),
    ]);
    return {
      open,
      found: closed._count,
      foundRub: closed._sum.rubAmount?.toString() ?? '0',
      myShift,
    };
  }

  private async compute(day: string, days = 1) {
    const window = range(day, days);
    const [orders, moves, closed] = await this.db.$transaction(
      [
        this.db.sheetOrder.findMany({
          where: { createdAt: window },
          select: {
            id: true,
            createdAt: true,
            statusId: true,
            handoverState: true,
            employeeId: true,
            employee: { select: { displayName: true } },
            shiftPeriod: true,
            paidRub: true,
            rate: true,
            profitUsdt: true,
            personalProfitUsdt: true,
            status: { select: { workflowName: true, name: true } },
            _count: { select: { payments: true } },
          },
        }),
        this.db.workMovement.aggregate({
          where: { day: { gte: moscowDay(window.gte.getTime()), lte: day } },
          _sum: { amount: true },
        }),
        this.db.lostPaymentClosure.count({ where: { closedAt: window } }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    type Row = (typeof orders)[number];
    const times = await orderTimes(this.db, orders);
    const totals = (rows: Row[]) => {
      const paid = sumScaled(
        rows.map((x) => x.paidRub.toString()),
        2,
      );
      const turnover = rows.reduce(
        (s, x) => (Number(x.rate) > 0 ? s + Number(x.paidRub) / Number(x.rate) : s),
        0,
      );
      const profit = sumScaled(
        rows.map((x) => x.profitUsdt.toString()),
        4,
      );
      const personal = sumScaled(
        rows.map((x) => x.personalProfitUsdt.toString()),
        4,
      );
      const released = rows.filter(
        (x) => (x.status?.workflowName ?? x.status?.name)?.trim().toLowerCase() === 'релиз',
      ).length;
      return {
        paid,
        turnover: turnover.toFixed(2),
        profit,
        personal,
        released,
        checks: rows.reduce((s, x) => s + x._count.payments, 0),
        spread: turnover ? ((100 * Number(profit)) / turnover).toFixed(2) : null,
      };
    };
    const people = new Map<string, Row[]>();
    for (const x of orders) {
      if (!people.has(x.employeeId)) people.set(x.employeeId, []);
      people.get(x.employeeId)!.push(x);
    }
    const employees = Array.from(people, ([id, rows]) => ({
      id,
      name: rows[0]!.employee.displayName,
      ...averageTime(rows, times),
      ...totals(rows),
    })).sort((a, b) => Number(b.profit) - Number(a.profit));
    const periods = ['NIGHT', 'MORNING', 'EVENING'].map((period) => ({
      period,
      ...totals(orders.filter((x) => x.shiftPeriod === period)),
    }));
    return {
      day,
      days,
      ...totals(orders),
      movements: moves._sum.amount?.toString() ?? '0',
      closed,
      periods,
      employees,
    };
  }

  private async snapshot(day: string) {
    const existing = await this.db.workDayReport.findUnique({ where: { day } });
    if (existing) return existing;
    // Пока смена открыта, новые чеки меняют итог дня создания заявки.
    const active = await this.db.sheetOrder.findFirst({
      where: { createdAt: range(day), shift: { status: { in: ['WORKING', 'ON_BREAK'] } } },
      select: { id: true },
    });
    if (active) return null;
    const totals = await this.compute(day);
    return this.db.workDayReport.upsert({ where: { day }, update: {}, create: { day, totals } });
  }

  onModuleInit() {
    const pending = new Set<string>();
    const schedule = async () => {
      pending.add(moscowDay(Date.now() - dayMs));
      try {
        for (const day of pending) {
          if (await this.snapshot(day)) pending.delete(day);
        }
      } catch (err) {
        this.logger.error('Не удалось сохранить итог дня', err);
      }
      if (!this.timer) return;
      const untilMidnight = Math.max(1000, range(moscowDay()).lt.getTime() - Date.now() + 1000);
      this.timer = setTimeout(
        schedule,
        pending.size ? Math.min(60000, untilMidnight) : untilMidnight,
      );
      this.timer.unref();
    };
    this.timer = setTimeout(schedule, 0);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  @Get('daily')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  async report(@CurrentEmployee() auth: AuthenticatedContext, @Query('day') day = moscowDay()) {
    range(day);
    const saved = day === moscowDay() ? null : await this.snapshot(day);
    const data = (saved?.totals ?? (await this.compute(day))) as Awaited<
      ReturnType<WorkToolsController['compute']>
    >;
    // Поздние движения меняют только итог движений, а не сохранённые расчёты заявок.
    const movements = saved
      ? ((
          await this.db.workMovement.aggregate({ where: { day }, _sum: { amount: true } })
        )._sum.amount?.toString() ?? '0')
      : data.movements;
    return {
      ...data,
      movements,
      employeeTimes: data.employees.map(({ id, name, timedOrders, averageSeconds }) =>
        ({ id, name, timedOrders, averageSeconds })),
      employees: auth.role === EmployeeRole.TEAM_LEAD ? [] : data.employees,
      savedAt: saved?.generatedAt ?? null,
    };
  }

  @Get('performance')
  @Roles(EmployeeRole.ADMIN)
  async performance(@Query('day') day = moscowDay(), @Query('days') days = '7') {
    if (!['7', '30'].includes(days))
      throw new BadRequestException('Доступные периоды — 7 и 30 дней');
    return (await this.compute(day, Number(days))).employees;
  }
}
