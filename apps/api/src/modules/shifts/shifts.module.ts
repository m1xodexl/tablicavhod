import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EmployeeRole, Prisma, SheetShiftPeriod, ShiftStatus } from '@prisma/client';
import {
  AdminShiftReportDetailDto,
  SheetOrderDto,
  SheetPaymentStatus,
  aggregateVhodAnalytics,
  parseCalendarDateBoundary,
  sumScaled,
} from '@processing/shared';
import { Subject } from 'rxjs';
import { z } from 'zod';
import {
  AuthenticatedContext,
  CurrentEmployee,
  POST_SHIFT_SESSION_TTL_MS,
  Roles,
  RolesGuard,
  SessionGuard,
  ZodValidationPipe,
} from '../../common/auth-and-validation';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.module';

const startShiftSchema = z
  .object({
    shiftPeriod: z.enum(['MORNING', 'EVENING', 'NIGHT']).optional(),
  })
  .optional()
  .default({});

const finishShiftSchema = z.object({ force: z.boolean().optional() }).optional().default({});

function summarizeShiftOrders(orders: Array<{ rubAmount: Prisma.Decimal; usdtAmount: Prisma.Decimal; profitUsdt: Prisma.Decimal }>) {
  const totalRub = sumScaled(orders.map((order) => order.rubAmount.toString()), 2);
  const totalUsdt = sumScaled(orders.map((order) => order.usdtAmount.toString()), 4);
  return {
    operationsCount: orders.length,
    completedCount: orders.length,
    cancelledCount: 0,
    totalRub,
    totalUsdt,
    grossProfitRub: '0.00',
    feesRub: '0.00',
    netProfitRub: '0.00',
    weightedSpreadPercent: '0.0000',
    avgOperationRub: '0.00',
    sheetOrdersCount: orders.length,
    sheetOrdersRub: totalRub,
    sheetOrdersUsdt: totalUsdt,
    sheetOrdersProfitUsdt: sumScaled(orders.map((order) => order.profitUsdt.toString()), 4),
  };
}

@Injectable()
export class ShiftsService {
  readonly shiftEvents$ = new Subject<{ employeeId: string }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private computeTimes(
    startedAt: Date,
    endedAt: Date | null,
    breaks: Array<{ startedAt: Date; endedAt: Date | null }>,
  ) {
    const end = endedAt ?? new Date();
    const durationSeconds = Math.max(0, Math.floor((end.getTime() - startedAt.getTime()) / 1000));
    // Старые записи о перерывах остаются в базе, но больше не влияют на длительность смены.
    void breaks;
    return {
      durationSeconds,
      breakSeconds: 0,
      workingSeconds: durationSeconds,
    };
  }

  async getCurrentShift(employeeId: string) {
    const shift = await this.prisma.shift.findFirst({
      where: { employeeId, status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] } },
      include: { breaks: { orderBy: { startedAt: 'asc' } } },
    });
    if (!shift) return null;

    const times = this.computeTimes(shift.startedAt, null, shift.breaks);
    return {
      id: shift.id,
      employeeId: shift.employeeId,
      status: shift.status,
      shiftPeriod: shift.shiftPeriod ?? null,
      shiftPeriodNeedsReview: shift.shiftPeriod === null,
      startedAt: shift.startedAt.toISOString(),
      endedAt: null,
      breaks: shift.breaks.map((b) => ({
        id: b.id,
        shiftId: b.shiftId,
        startedAt: b.startedAt.toISOString(),
        endedAt: b.endedAt?.toISOString() ?? null,
      })),
      ...times,
    };
  }

  async startShift(employeeId: string, shiftPeriod?: SheetShiftPeriod) {
    const emp = await this.prisma.employee?.findUnique?.({
      where: { id: employeeId },
      select: { role: true },
    });
    if (emp && (emp.role === EmployeeRole.ADMIN || emp.role === EmployeeRole.TECH_ADMIN)) {
      throw new ForbiddenException('Администраторам не требуется открывать смену');
    }

    const existing = await this.prisma.shift.findFirst({
      where: { employeeId, status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] } },
      include: { breaks: { orderBy: { startedAt: 'asc' } } },
    });
    if (existing) {
      const times = this.computeTimes(existing.startedAt, null, existing.breaks);
      return {
        resumed: true,
        shift: {
          id: existing.id,
          employeeId: existing.employeeId,
          status: existing.status,
          shiftPeriod: existing.shiftPeriod ?? null,
          shiftPeriodNeedsReview: existing.shiftPeriod === null,
          startedAt: existing.startedAt.toISOString(),
          endedAt: null,
          breaks: existing.breaks.map((b) => ({
            id: b.id,
            shiftId: b.shiftId,
            startedAt: b.startedAt.toISOString(),
            endedAt: b.endedAt?.toISOString() ?? null,
          })),
          ...times,
        },
      };
    }

    if (!shiftPeriod) {
      throw new BadRequestException('Выберите смену перед началом работы: Утро, Вечер или Ночь');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const shift = await tx.shift.create({
        data: { employeeId, status: ShiftStatus.WORKING, shiftPeriod },
      });
      await this.audit.log(tx, {
        employeeId,
        shiftId: shift.id,
        action: 'SHIFT_STARTED',
        entityType: 'SHIFT',
        entityId: shift.id,
        newData: { shiftPeriod },
      });
      return shift;
    });

    this.shiftEvents$.next({ employeeId });
    return {
      resumed: false,
      shift: {
        id: created.id,
        employeeId: created.employeeId,
        status: created.status,
        shiftPeriod: created.shiftPeriod ?? null,
        shiftPeriodNeedsReview: created.shiftPeriod === null,
        startedAt: created.startedAt.toISOString(),
        endedAt: null,
        breaks: [],
        durationSeconds: 0,
        workingSeconds: 0,
        breakSeconds: 0,
      },
    };
  }

  private async findBlockingUnreleasedOrders(tx: any, shiftId: string) {
    const rows = await tx.sheetOrder.findMany({
      where: {
        shiftId,
        status: { name: { equals: 'Нерелиз', mode: 'insensitive' } },
        OR: [{ handoverState: null }, { handoverState: { notIn: ['OPEN', 'ASSIGNED'] } }],
      },
      select: {
        id: true,
        orderNumber: true,
        dailyNumber: true,
        externalId: true,
        rubAmount: true,
        remainingRub: true,
        status: { select: { name: true } },
      },
      orderBy: [{ dailyNumber: 'asc' }, { orderNumber: 'asc' }],
    });
    return rows.map((o: any) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      dailyNumber: o.dailyNumber,
      externalId: o.externalId ?? null,
      rubAmount: o.rubAmount.toString(),
      remainingRub: o.remainingRub.toString(),
      statusName: o.status?.name ?? 'Нерелиз',
    }));
  }

  async getFinishCheck(shiftId: string, employeeId: string) {
    const shift = await this.prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift || shift.employeeId !== employeeId) throw new NotFoundException('Смена не найдена');
    const blockingOrders = await this.findBlockingUnreleasedOrders(this.prisma, shiftId);
    return {
      canFinish: blockingOrders.length === 0,
      blockingOrders,
    };
  }

  async finishShift(shiftId: string, employeeId: string, force = false) {
    const now = new Date();
    const summary = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe('SELECT id FROM shifts WHERE id = $1::uuid FOR UPDATE', shiftId);
      }
      const shift = await tx.shift.findUnique({ where: { id: shiftId } });
      if (!shift || shift.employeeId !== employeeId) throw new NotFoundException('Смена не найдена');
      if (shift.status === ShiftStatus.FINISHED) throw new ConflictException('Смена уже завершена');

      const blockingOrders = await this.findBlockingUnreleasedOrders(tx, shiftId);
      if (blockingOrders.length > 0 && !force) {
        throw new ConflictException({
          message: `Нельзя завершить смену: остались незакрытые заявки со статусом «Нерелиз» (${blockingOrders.length} шт.). Завершите их или оформите передачу.`,
          blockingOrders,
        });
      }

      await tx.shiftBreak.updateMany({
        where: { shiftId, endedAt: null },
        data: { endedAt: now },
      });
      await tx.shift.update({
        where: { id: shiftId },
        data: { status: ShiftStatus.FINISHED, endedAt: now },
      });
      await this.audit.log(tx, {
        employeeId,
        shiftId,
        action: 'SHIFT_FINISHED',
        entityType: 'SHIFT',
        entityId: shiftId,
        ...(force && blockingOrders.length > 0 ? {
          newData: { forced: true, blockingOrderIds: blockingOrders.map((order: { id: string }) => order.id) },
        } : {}),
      });
      const summary = await this.getShiftSummary(shiftId, undefined, tx, true);
      const detail = await this.getAdminReportDetail(shiftId, tx, true);
      await tx.shiftReportSnapshot.create({
        data: {
          shiftId,
          summary: summary as Prisma.InputJsonValue,
          detail: detail as unknown as Prisma.InputJsonValue,
        },
      });
      return summary;
    }, { timeout: 30_000 });

    this.shiftEvents$.next({ employeeId });
    return summary;
  }

  async getShiftSummary(shiftId: string, auth?: AuthenticatedContext, client?: Prisma.TransactionClient, bypassSnapshot = false) {
    const db = client ?? this.prisma;
    const [shift, sysSettings, sheetOrders] = await Promise.all([
      db.shift.findUnique({
        where: { id: shiftId },
        include: {
          employee: { select: { id: true, displayName: true } },
          breaks: true,
        },
      }),
      db.systemSettings.findFirst(),
      db.sheetOrder.findMany({
        where: { shiftId },
        select: { rubAmount: true, usdtAmount: true, profitUsdt: true },
      }),
    ]);
    if (!shift) throw new NotFoundException('Смена не найдена');
    if (auth && auth.role === EmployeeRole.EMPLOYEE && shift.employeeId !== auth.employeeId) {
      throw new ForbiddenException('Нет доступа к статистике чужой смены');
    }
    if (!bypassSnapshot && shift.status === ShiftStatus.FINISHED) {
      const snapshot = await db.shiftReportSnapshot.findUnique({ where: { shiftId } });
      if (snapshot) return snapshot.summary as Record<string, any>;
    }

    const timezone = sysSettings?.timezone || 'Europe/Moscow';
    const times = this.computeTimes(shift.startedAt, shift.endedAt, shift.breaks);

    const sheetOrdersRub = sumScaled(sheetOrders.map((o) => o.rubAmount.toString()), 2);
    const sheetOrdersUsdt = sumScaled(sheetOrders.map((o) => o.usdtAmount.toString()), 4);
    const sheetOrdersProfitUsdt = sumScaled(sheetOrders.map((o) => o.profitUsdt.toString()), 4);

    return {
      shiftId: shift.id,
      employeeId: shift.employeeId,
      employeeName: shift.employee.displayName,
      status: shift.status,
      shiftPeriod: shift.shiftPeriod ?? null,
      shiftPeriodNeedsReview: shift.shiftPeriod === null,
      timezone,
      startedAt: shift.startedAt.toISOString(),
      endedAt: shift.endedAt?.toISOString() ?? null,
      ...times,
      operationsCount: sheetOrders.length,
      completedCount: sheetOrders.length,
      cancelledCount: 0,
      totalRub: sheetOrdersRub,
      totalUsdt: sheetOrdersUsdt,
      grossProfitRub: '0.00',
      feesRub: '0.00',
      netProfitRub: '0.00',
      weightedSpreadPercent: '0.0000',
      avgOperationRub: '0.00',
      sheetOrdersCount: sheetOrders.length,
      sheetOrdersRub,
      sheetOrdersUsdt,
      sheetOrdersProfitUsdt,
    };
  }

  async getHistory(params: { employeeId?: string; page: number; pageSize: number }) {
    const where = params.employeeId ? { employeeId: params.employeeId } : {};
    const [total, shifts] = await Promise.all([
      this.prisma.shift.count({ where }),
      this.prisma.shift.findMany({
        where,
        include: {
          employee: { select: { id: true, displayName: true } },
          breaks: true,
          sheetOrders: { select: { rubAmount: true, usdtAmount: true, profitUsdt: true } },
          reportSnapshot: { select: { summary: true } },
        },
        orderBy: { startedAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    return {
      items: shifts.map((s) => {
        if (s.status === ShiftStatus.FINISHED && s.reportSnapshot) return s.reportSnapshot.summary;
        const times = this.computeTimes(s.startedAt, s.endedAt, s.breaks);
        return {
          shiftId: s.id,
          employeeId: s.employeeId,
          employeeName: s.employee.displayName,
          status: s.status,
          shiftPeriod: s.shiftPeriod ?? null,
          shiftPeriodNeedsReview: s.shiftPeriod === null,
          startedAt: s.startedAt.toISOString(),
          endedAt: s.endedAt?.toISOString() ?? null,
          ...times,
          ...summarizeShiftOrders(s.sheetOrders),
        };
      }),
      total,
      page: params.page,
      pageSize: params.pageSize,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
    };
  }

  async listAdminReports(params: {
    dateFrom?: string;
    dateTo?: string;
    employeeId?: string;
    shiftPeriod?: SheetShiftPeriod;
    page: number;
    pageSize: number;
  }) {
    const sysSettings = await this.prisma.systemSettings.findFirst();
    const timezone = sysSettings?.timezone || 'Europe/Moscow';

    const where: any = {
      status: ShiftStatus.FINISHED,
    };
    if (params.employeeId) where.employeeId = params.employeeId;
    if (params.shiftPeriod) where.shiftPeriod = params.shiftPeriod;
    if (params.dateFrom || params.dateTo) {
      where.startedAt = {
        ...(params.dateFrom ? { gte: parseCalendarDateBoundary(params.dateFrom, false, timezone) } : {}),
        ...(params.dateTo ? { lte: parseCalendarDateBoundary(params.dateTo, true, timezone) } : {}),
      };
    }

    const [total, shifts] = await Promise.all([
      this.prisma.shift.count({ where }),
      this.prisma.shift.findMany({
        where,
        include: {
          employee: { select: { id: true, displayName: true } },
          breaks: true,
          sheetOrders: { select: { rubAmount: true, usdtAmount: true, profitUsdt: true } },
          reportSnapshot: { select: { summary: true } },
        },
        orderBy: { startedAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    return {
      timezone,
      items: shifts.map((s) => {
        if (s.reportSnapshot) return s.reportSnapshot.summary;
        const times = this.computeTimes(s.startedAt, s.endedAt, s.breaks);
        return {
          shiftId: s.id,
          employeeId: s.employeeId,
          employeeName: s.employee.displayName,
          status: s.status,
          shiftPeriod: s.shiftPeriod ?? null,
          shiftPeriodNeedsReview: s.shiftPeriod === null,
          timezone,
          startedAt: s.startedAt.toISOString(),
          endedAt: s.endedAt?.toISOString() ?? null,
          ...times,
          ...summarizeShiftOrders(s.sheetOrders),
        };
      }),
      total,
      page: params.page,
      pageSize: params.pageSize,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
    };
  }

  async getAdminReportDetail(shiftId: string, client?: Prisma.TransactionClient, bypassSnapshot = false): Promise<AdminShiftReportDetailDto> {
    const db = client ?? this.prisma;
    if (!bypassSnapshot) {
      const snapshot = await db.shiftReportSnapshot.findUnique({ where: { shiftId } });
      if (snapshot) return snapshot.detail as unknown as AdminShiftReportDetailDto;
    }
    const [shiftSummary, orderRows, merchantRows, closureRows] = await Promise.all([
      this.getShiftSummary(shiftId, undefined, client, bypassSnapshot),
      db.sheetOrder.findMany({
        where: { shiftId },
        include: {
          employee: { select: { displayName: true } },
          shift: { select: { status: true, shiftPeriod: true } },
          category: { select: { name: true, color: true, profitPercent: true } },
          source: { select: { name: true, color: true, personalProfitPercent: true } },
          status: { select: { name: true, color: true } },
          account: { select: { name: true, color: true } },
          bank: { select: { name: true, color: true } },
          phones: {
            include: { bank: { select: { name: true } } },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
          payments: {
            include: {
              bank: { select: { name: true } },
              merchant: { select: { name: true, groupName: true, coefficient: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: [{ dailyNumber: 'asc' }, { orderNumber: 'asc' }],
      }),
      db.orderMerchantConfig.findMany({
        select: { id: true, name: true, groupName: true },
      }),
      db.lostPaymentClosure.findMany({ where: { shiftId }, orderBy: { closedAt: 'asc' } }),
    ]);

    const merchantGroupMap: Record<string, string> = {};
    for (const m of merchantRows) {
      const grp = m.groupName?.trim() || m.name;
      merchantGroupMap[m.id] = grp;
      merchantGroupMap[m.name] = grp;
    }

    const orders: SheetOrderDto[] = orderRows.map((row: any) => {
      const mappedPayments = (row.payments ?? []).map((p: any) => ({
        id: p.id,
        sheetOrderId: p.sheetOrderId,
        rubAmount: p.rubAmount.toString(),
        rate: p.rate.toString(),
        usdtAmount: p.usdtAmount.toString(),
        isAutoUsdt: Boolean(p.isAutoUsdt),
        status: p.status ?? SheetPaymentStatus.PAID,
        coefficient: p.coefficient !== null && p.coefficient !== undefined ? p.coefficient.toString() : null,
        needsMerchant: !p.merchantId || p.coefficient === null || p.coefficient === undefined,
        effectiveUsdt: p.effectiveUsdt ? p.effectiveUsdt.toString() : '0.0000',
        merchantId: p.merchantId ?? null,
        merchantName: p.merchantName ?? p.merchant?.name ?? null,
        bankId: p.bankId ?? null,
        bankName: p.bankName ?? p.bank?.name ?? null,
        requisite: p.requisite ?? null,
        comment: p.comment ?? null,
        createdAt: p.createdAt.toISOString(),
      }));
      const lostPaymentsCount = mappedPayments.filter((p: any) => p.status === SheetPaymentStatus.LOST).length;
      return {
        id: row.id,
        orderNumber: row.orderNumber,
        dailyDate: row.dailyDate,
        dailyNumber: row.dailyNumber,
        externalId: row.externalId ?? null,
        employeeId: row.employeeId,
        employeeName: row.employee?.displayName ?? '—',
        shiftId: row.shiftId ?? null,
        shiftPeriod: row.shiftPeriod ?? 'MORNING',
        shiftStatus: (row.shift?.status as any) ?? null,
        shiftPeriodNeedsReview: Boolean(row.shiftId && row.shift && row.shift.shiftPeriod === null),
        categoryId: row.categoryId ?? null,
        categoryName: row.category?.name ?? null,
        categoryColor: row.category?.color ?? null,
        sourceId: row.sourceId ?? null,
        sourceName: row.source?.name ?? null,
        sourceColor: row.source?.color ?? null,
        statusId: row.statusId ?? null,
        statusName: row.status?.name ?? null,
        statusColor: row.status?.color ?? null,
        accountId: row.accountId ?? null,
        accountName: row.account?.name ?? row.accountName ?? null,
        telegram: row.telegram ?? null,
        telegramId: row.telegramId ?? null,
        phone: row.phone ?? null,
        fullName: row.fullName ?? null,
        bankId: row.bankId ?? null,
        bankName: row.bank?.name ?? row.bankName ?? null,
        rate: row.rate.toString(),
        rubAmount: row.rubAmount.toString(),
        usdtAmount: row.usdtAmount.toString(),
        paidRub: row.paidRub.toString(),
        remainingRub: row.remainingRub.toString(),
        appliedProfitPercent: row.appliedProfitPercent ? row.appliedProfitPercent.toString() : null,
        appliedPersonalProfitPercent: row.appliedPersonalProfitPercent
          ? row.appliedPersonalProfitPercent.toString()
          : null,
        personalProfitNeedsReview: Boolean(row.sourceId && row.appliedPersonalProfitPercent === null),
        profitRub: row.profitRub.toString(),
        profitUsdt: row.profitUsdt.toString(),
        personalProfitUsdt: row.personalProfitUsdt.toString(),
        comment: row.comment ?? null,
        phones: (row.phones ?? []).map((ph: any) => ({
          id: ph.id,
          sheetOrderId: ph.sheetOrderId,
          phone: ph.phone,
          fullName: ph.fullName ?? null,
          bankId: ph.bankId ?? null,
          bankName: ph.bank?.name ?? ph.bankName ?? null,
          requisite: ph.requisite ?? null,
          comment: ph.comment ?? null,
          sortOrder: ph.sortOrder ?? 0,
          createdAt: ph.createdAt.toISOString(),
        })),
        paymentsCount: mappedPayments.length,
        lostPaymentsCount,
        hasIncompleteCalculation: mappedPayments.some((p: any) => p.needsMerchant),
        payments: mappedPayments,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });

    const summary = aggregateVhodAnalytics(orders, merchantGroupMap);
    return {
      shift: shiftSummary as any,
      summary,
      orders,
      lostClosures: closureRows.map((c) => ({ ...c, rubAmount: c.rubAmount.toString(), usdtAmount: c.usdtAmount.toString(), closedAt: c.closedAt.toISOString() })),
    };
  }
}

@ApiTags('shifts')
@UseGuards(SessionGuard, RolesGuard)
@Controller('shifts')
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @Get('current')
  current(@CurrentEmployee() auth: AuthenticatedContext) {
    return this.shifts.getCurrentShift(auth.employeeId);
  }

  @Get('post-shift-deadline')
  async postShiftDeadline(@CurrentEmployee() auth: AuthenticatedContext) {
    if (auth.role !== EmployeeRole.EMPLOYEE) {
      return { autoLogoutAt: null };
    }
    const active = await this.shifts['prisma'].shift.findFirst({
      where: {
        employeeId: auth.employeeId,
        status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] },
      },
      select: { id: true },
    });
    if (active) return { autoLogoutAt: null };
    const lastFinished = await this.shifts['prisma'].shift.findFirst({
      where: {
        employeeId: auth.employeeId,
        status: ShiftStatus.FINISHED,
        endedAt: { not: null },
      },
      orderBy: { endedAt: 'desc' },
      select: { endedAt: true },
    });
    if (!lastFinished?.endedAt) return { autoLogoutAt: null };
    const refMs = Math.max(
      lastFinished.endedAt.getTime(),
      auth.sessionCreatedAt?.getTime() ?? 0,
    );
    return {
      autoLogoutAt: new Date(refMs + POST_SHIFT_SESSION_TTL_MS).toISOString(),
    };
  }

  @Roles(EmployeeRole.ADMIN)
  @Get('history')
  history(
    @Query('employeeId') employeeId?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20',
  ) {
    return this.shifts.getHistory({
      employeeId,
      page: Math.max(1, Number(page) || 1),
      pageSize: Math.min(100, Math.max(10, Number(pageSize) || 20)),
    });
  }

  @Roles(EmployeeRole.ADMIN)
  @Get('admin-reports')
  adminReports(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('employeeId') employeeId?: string,
    @Query('shiftPeriod') shiftPeriod?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '25',
  ) {
    const validPeriod =
      shiftPeriod === 'MORNING' || shiftPeriod === 'EVENING' || shiftPeriod === 'NIGHT'
        ? (shiftPeriod as SheetShiftPeriod)
        : undefined;
    return this.shifts.listAdminReports({
      dateFrom,
      dateTo,
      employeeId: employeeId || undefined,
      shiftPeriod: validPeriod,
      page: Math.max(1, Number(page) || 1),
      pageSize: Math.min(100, Math.max(10, Number(pageSize) || 25)),
    });
  }

  @Roles(EmployeeRole.ADMIN)
  @Get('admin-reports/:id')
  adminReportDetail(@Param('id') id: string) {
    return this.shifts.getAdminReportDetail(id);
  }

  @Roles(EmployeeRole.TEAM_LEAD, EmployeeRole.ADMIN)
  @Get('active')
  async activeTeamShifts() {
    const active = await this.shifts['prisma'].shift.findMany({
      where: { status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] } },
      include: { employee: { select: { id: true, displayName: true, role: true } } },
    });
    return active.map((s) => ({
      shiftId: s.id,
      employeeId: s.employeeId,
      employeeName: s.employee.displayName,
      status: s.status,
      shiftPeriod: s.shiftPeriod ?? null,
      shiftPeriodNeedsReview: s.shiftPeriod === null,
      startedAt: s.startedAt.toISOString(),
    }));
  }

  @Roles(EmployeeRole.ADMIN)
  @Get(':id/statistics')
  summary(@Param('id') id: string, @CurrentEmployee() auth: AuthenticatedContext) {
    return this.shifts.getShiftSummary(id, auth);
  }

  @Post('start')
  start(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(startShiftSchema)) body: z.infer<typeof startShiftSchema>,
  ) {
    return this.shifts.startShift(auth.employeeId, body.shiftPeriod as SheetShiftPeriod | undefined);
  }

  @Get(':id/finish-check')
  finishCheck(@Param('id') id: string, @CurrentEmployee() auth: AuthenticatedContext) {
    return this.shifts.getFinishCheck(id, auth.employeeId);
  }

  @Post(':id/finish')
  finish(
    @Param('id') id: string,
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(finishShiftSchema)) body: z.infer<typeof finishShiftSchema>,
  ) {
    return this.shifts.finishShift(id, auth.employeeId, body.force === true);
  }
}

@Module({
  controllers: [ShiftsController],
  providers: [ShiftsService],
  exports: [ShiftsService],
})
export class ShiftsModule {}
