import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  type PipeTransform,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EmployeeRole, ShiftStatus } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import type { ZodSchema } from 'zod';
import { PrismaService } from '../prisma/prisma.service';

export const POST_SHIFT_SESSION_TTL_MS = 30 * 60 * 1000;

export interface AuthenticatedContext {
  sessionId: string;
  employeeId: string;
  employeeName: string;
  role: EmployeeRole;
  expiresAt?: Date;
  sessionCreatedAt?: Date;
}

export const ROLES_KEY = 'required_roles';
export const Roles = (...roles: EmployeeRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentEmployee = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedContext => {
    const req = ctx.switchToHttp().getRequest<Request & { auth?: AuthenticatedContext }>();
    if (!req.auth) {
      throw new UnauthorizedException('Сессия сотрудника не выбрана');
    }
    return req.auth;
  },
);

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { auth?: AuthenticatedContext }>();
    const rawToken = req.headers['x-session-token'] as string | undefined;

    if (!rawToken) {
      throw new UnauthorizedException('Не выбран профиль сотрудника. Войдите в систему.');
    }

    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { employee: true },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date() || !session.employee.isActive) {
      throw new UnauthorizedException('Сессия истекла или деактивирована. Войдите заново.');
    }

    if (session.employee.role === EmployeeRole.EMPLOYEE && this.prisma.shift?.findFirst) {
      const activeShift = await this.prisma.shift.findFirst({
        where: {
          employeeId: session.employeeId,
          status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] },
        },
        select: { id: true },
      });
      if (!activeShift) {
        const lastFinished = await this.prisma.shift.findFirst({
          where: {
            employeeId: session.employeeId,
            status: ShiftStatus.FINISHED,
            endedAt: { not: null },
          },
          orderBy: { endedAt: 'desc' },
          select: { endedAt: true },
        });
        if (lastFinished?.endedAt) {
          const refMs = Math.max(
            lastFinished.endedAt.getTime(),
            session.createdAt?.getTime() ?? 0,
          );
          if (Date.now() - refMs >= POST_SHIFT_SESSION_TTL_MS) {
            await this.prisma.session.update({
              where: { id: session.id },
              data: { revokedAt: new Date() },
            });
            throw new UnauthorizedException('Смена завершена более 30 минут назад. Войдите заново.');
          }
        }
      }
    }

    req.auth = {
      sessionId: session.id,
      employeeId: session.employeeId,
      employeeName: session.employee.displayName,
      role: session.employee.role,
      expiresAt: session.expiresAt,
      sessionCreatedAt: session.createdAt,
    };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<EmployeeRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const req = context.switchToHttp().getRequest<Request & { auth?: AuthenticatedContext }>();
    if (!req.auth) {
      throw new UnauthorizedException('Сессия не найдена');
    }
    const hasRequiredRole = requiredRoles.includes(req.auth.role);
    const techAdminHasAdminAccess =
      req.auth.role === EmployeeRole.TECH_ADMIN && requiredRoles.includes(EmployeeRole.ADMIN);
    if (!hasRequiredRole && !techAdminHasAdminAccess) {
      throw new ForbiddenException('Недостаточно прав доступа для выполнения этого действия');
    }
    return true;
  }
}

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join('; ');
      throw new BadRequestException(msg || 'Некорректные параметры запроса');
    }
    return parsed.data;
  }
}
