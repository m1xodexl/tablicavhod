import {
  BadRequestException,
  Body,
  Controller,
  ConflictException,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EmployeeRole, ShiftStatus as PrismaShiftStatus } from '@prisma/client';
import {
  ShiftStatus,
  createEmployeeSchema,
  updateEmployeeSchema,
} from '@processing/shared';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Subject } from 'rxjs';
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
import { AuditService } from '../audit/audit.module';

const loginEmployeeSchema = z.object({
  employeeId: z.string().uuid('Некорректный ID сотрудника'),
  password: z.string().min(1).max(128).optional(),
  newPassword: z.string().min(6, 'Пароль должен содержать минимум 6 символов').max(128).optional(),
});

const setPasswordSchema = z.object({
  password: z.string().min(6, 'Пароль должен содержать минимум 6 символов').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Укажите текущий пароль').max(128),
  newPassword: z.string().min(6, 'Новый пароль должен содержать минимум 6 символов').max(128),
});

export function hashEmployeePassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyEmployeePassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

@Injectable()
export class EmployeesService {
  readonly revokedSessions$ = new Subject<string>();
  private readonly blockedLogoutAttempts = new Map<string, { count: number; expiresAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listEmployees(includeInactive = false) {
    const employees = await this.prisma.employee.findMany({
      where: includeInactive ? { deletedAt: null } : { isActive: true, deletedAt: null },
      include: {
        shifts: {
          where: { status: { in: [PrismaShiftStatus.WORKING, PrismaShiftStatus.ON_BREAK] } },
          take: 1,
        },
      },
      orderBy: { displayName: 'asc' },
    });

    return employees.map((e) => {
      const activeShift = e.shifts[0] ?? null;
      return {
        id: e.id,
        displayName: e.displayName,
        role: e.role,
        isActive: e.isActive,
        hasPassword: Boolean(e.passwordHash),
        shiftStatus: activeShift ? (activeShift.status as ShiftStatus) : ShiftStatus.NOT_IN_SHIFT,
        activeShiftId: activeShift?.id ?? null,
        activeShiftStartedAt: activeShift?.startedAt.toISOString() ?? null,
        activeShiftPeriod: activeShift ? (activeShift.shiftPeriod ?? null) : null,
        activeShiftPeriodNeedsReview: Boolean(activeShift && activeShift.shiftPeriod === null),
      };
    });
  }

  async selectEmployee(
    employeeId: string,
    credentials?: { password?: string; newPassword?: string },
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        shifts: {
          where: { status: { in: [PrismaShiftStatus.WORKING, PrismaShiftStatus.ON_BREAK] } },
          take: 1,
        },
      },
    });

    if (!employee || !employee.isActive) {
      throw new BadRequestException('Сотрудник не найден или деактивирован');
    }

    if (employee.passwordHash) {
      if (!credentials?.password || !verifyEmployeePassword(credentials.password, employee.passwordHash)) {
        throw new UnauthorizedException('Неверный пароль сотрудника');
      }
    } else {
      if (!credentials?.newPassword) {
        throw new BadRequestException('Для первого входа необходимо задать личный пароль (минимум 6 символов)');
      }
      const passwordHash = hashEmployeePassword(credentials.newPassword);
      await this.prisma.$transaction(async (tx) => {
        await tx.employee.update({
          where: { id: employee.id },
          data: { passwordHash },
        });
        await this.audit.log(tx, {
          employeeId: employee.id,
          action: 'EMPLOYEE_PASSWORD_INITIALIZED',
          entityType: 'EMPLOYEE',
          entityId: employee.id,
        });
      });
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600_000);

    await this.prisma.session.create({
      data: { employeeId: employee.id, tokenHash, expiresAt },
    });

    const activeShift = employee.shifts[0] ?? null;
    return {
      sessionToken: rawToken,
      expiresAt: expiresAt.toISOString(),
      employee: {
        id: employee.id,
        displayName: employee.displayName,
        role: employee.role,
        isActive: employee.isActive,
        hasPassword: true,
        shiftStatus: activeShift ? (activeShift.status as ShiftStatus) : ShiftStatus.NOT_IN_SHIFT,
        activeShiftId: activeShift?.id ?? null,
        activeShiftStartedAt: activeShift?.startedAt.toISOString() ?? null,
        activeShiftPeriod: activeShift ? (activeShift.shiftPeriod ?? null) : null,
        activeShiftPeriodNeedsReview: Boolean(activeShift && activeShift.shiftPeriod === null),
      },
    };
  }

  async logout(auth: AuthenticatedContext) {
    if (auth.role === EmployeeRole.EMPLOYEE) {
      const activeShift = await this.prisma.shift?.findFirst?.({
        where: {
          employeeId: auth.employeeId,
          status: { in: [PrismaShiftStatus.WORKING, PrismaShiftStatus.ON_BREAK] },
        },
        select: { id: true },
      });
      if (activeShift) {
        const now = Date.now();
        for (const [sessionId, attempt] of this.blockedLogoutAttempts) {
          if (attempt.expiresAt <= now) this.blockedLogoutAttempts.delete(sessionId);
        }
        const count = (this.blockedLogoutAttempts.get(auth.sessionId)?.count ?? 0) + 1;
        if (count < 7) {
          this.blockedLogoutAttempts.set(auth.sessionId, { count, expiresAt: now + 30 * 60_000 });
          throw new ConflictException('Выход невозможен, пока не завершена текущая смена');
        }
      }
    }
    await this.prisma.session.updateMany({
      where: { id: auth.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.blockedLogoutAttempts.delete(auth.sessionId);
    this.revokedSessions$.next(auth.sessionId);
    return { loggedOut: true };
  }

  async setEmployeePassword(actorId: string, targetEmployeeId: string, password: string) {
    const existing = await this.prisma.employee.findUnique({ where: { id: targetEmployeeId } });
    if (!existing) throw new NotFoundException('Сотрудник не найден');
    const passwordHash = hashEmployeePassword(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: targetEmployeeId },
        data: { passwordHash },
      });
      const activeSessions = await tx.session.findMany({
        where: { employeeId: targetEmployeeId, revokedAt: null },
        select: { id: true },
      });
      if (activeSessions.length > 0) {
        await tx.session.updateMany({
          where: { employeeId: targetEmployeeId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        for (const s of activeSessions) {
          this.revokedSessions$.next(s.id);
        }
      }
      await this.audit.log(tx, {
        employeeId: actorId,
        action: 'EMPLOYEE_PASSWORD_RESET',
        entityType: 'EMPLOYEE',
        entityId: targetEmployeeId,
      });
    });
    return { updated: true };
  }

  async changeOwnPassword(auth: AuthenticatedContext, currentPassword: string, newPassword: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id: auth.employeeId } });
    if (!employee) throw new NotFoundException('Сотрудник не найден');
    if (employee.passwordHash && !verifyEmployeePassword(currentPassword, employee.passwordHash)) {
      throw new UnauthorizedException('Текущий пароль указан неверно');
    }
    const passwordHash = hashEmployeePassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: auth.employeeId },
        data: { passwordHash },
      });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'EMPLOYEE_PASSWORD_CHANGED',
        entityType: 'EMPLOYEE',
        entityId: auth.employeeId,
      });
    });
    return { updated: true };
  }

  async createEmployee(actorId: string, body: { displayName: string; role: EmployeeRole }) {
    const created = await this.prisma.$transaction(async (tx) => {
      const emp = await tx.employee.create({
        data: { displayName: body.displayName, role: body.role },
      });
      await this.audit.log(tx, {
        employeeId: actorId,
        action: 'EMPLOYEE_CREATED',
        entityType: 'EMPLOYEE',
        entityId: emp.id,
        newData: { displayName: emp.displayName, role: emp.role },
      });
      return emp;
    });
    return created;
  }

  async archiveEmployee(actorId: string, id: string) {
    if (actorId === id) throw new BadRequestException('Нельзя удалить собственную учётную запись');
    const sessionIds = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.employee.findFirst({ where: { id, deletedAt: null } });
      if (!existing) throw new NotFoundException('Сотрудник не найден');
      const activeShift = await tx.shift.findFirst({
        where: { employeeId: id, status: { in: [PrismaShiftStatus.WORKING, PrismaShiftStatus.ON_BREAK] } },
        select: { id: true },
      });
      if (activeShift) throw new ConflictException('Сначала завершите активную смену сотрудника');
      const sessions = await tx.session.findMany({ where: { employeeId: id, revokedAt: null }, select: { id: true } });
      await tx.employee.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } });
      await tx.session.updateMany({ where: { employeeId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log(tx, {
        employeeId: actorId, action: 'EMPLOYEE_ARCHIVED', entityType: 'EMPLOYEE', entityId: id,
        previousData: { displayName: existing.displayName, role: existing.role, isActive: existing.isActive },
      });
      return sessions.map((s) => s.id);
    });
    for (const sessionId of sessionIds) this.revokedSessions$.next(sessionId);
    return { archived: true };
  }

  async updateEmployee(
    actorId: string,
    id: string,
    patch: { displayName?: string; role?: EmployeeRole; isActive?: boolean },
  ) {
    const existing = await this.prisma.employee.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Сотрудник не найден');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.employee.update({
        where: { id },
        data: patch,
      });
      if (patch.role === EmployeeRole.ADMIN || patch.role === EmployeeRole.TECH_ADMIN) {
        const now = new Date();
        const openShifts = await tx.shift.findMany({
          where: { employeeId: id, status: { in: [PrismaShiftStatus.WORKING, PrismaShiftStatus.ON_BREAK] } },
          select: { id: true },
        });
        if (openShifts.length > 0) {
          const shiftIds = openShifts.map((s) => s.id);
          await tx.shiftBreak.updateMany({
            where: { shiftId: { in: shiftIds }, endedAt: null },
            data: { endedAt: now },
          });
          await tx.shift.updateMany({
            where: { id: { in: shiftIds } },
            data: { status: PrismaShiftStatus.FINISHED, endedAt: now },
          });
        }
      }
      await this.audit.log(tx, {
        employeeId: actorId,
        action: patch.role && patch.role !== existing.role ? 'ROLE_CHANGED' : 'EMPLOYEE_UPDATED',
        entityType: 'EMPLOYEE',
        entityId: id,
        previousData: { displayName: existing.displayName, role: existing.role, isActive: existing.isActive },
        newData: { displayName: updated.displayName, role: updated.role, isActive: updated.isActive },
      });
      return updated;
    });
  }
}

@ApiTags('employees')
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  list() {
    return this.employees.listEmployees(false);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(EmployeeRole.TEAM_LEAD, EmployeeRole.ADMIN)
  @Get('all')
  listAll() {
    return this.employees.listEmployees(true);
  }

  @Post('select')
  select(@Body(new ZodValidationPipe(loginEmployeeSchema)) body: z.infer<typeof loginEmployeeSchema>) {
    return this.employees.selectEmployee(body.employeeId, {
      password: body.password,
      newPassword: body.newPassword,
    });
  }

  @UseGuards(SessionGuard)
  @Post('logout')
  logout(@CurrentEmployee() auth: AuthenticatedContext) {
    return this.employees.logout(auth);
  }

  @UseGuards(SessionGuard)
  @Post('change-password')
  changeOwnPassword(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>,
  ) {
    return this.employees.changeOwnPassword(auth, body.currentPassword, body.newPassword);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(EmployeeRole.ADMIN)
  @Post(':id/password')
  setPassword(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(setPasswordSchema)) body: z.infer<typeof setPasswordSchema>,
  ) {
    return this.employees.setEmployeePassword(auth.employeeId, id, body.password);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(EmployeeRole.ADMIN)
  @Post()
  create(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(createEmployeeSchema)) body: { displayName: string; role: EmployeeRole },
  ) {
    return this.employees.createEmployee(auth.employeeId, body);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(EmployeeRole.ADMIN)
  @Delete(':id')
  remove(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.employees.archiveEmployee(auth.employeeId, id);
  }

  @UseGuards(SessionGuard, RolesGuard)
  @Roles(EmployeeRole.ADMIN)
  @Patch(':id')
  update(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateEmployeeSchema)) body: any,
  ) {
    return this.employees.updateEmployee(auth.employeeId, id, body);
  }
}

@Module({
  controllers: [EmployeesController],
  providers: [EmployeesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
