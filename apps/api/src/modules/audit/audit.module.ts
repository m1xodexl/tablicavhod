import { Controller, Get, Global, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EmployeeRole, Prisma } from '@prisma/client';
import { Roles, RolesGuard, SessionGuard } from '../../common/auth-and-validation';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(
    tx: Prisma.TransactionClient | PrismaService,
    params: {
      employeeId?: string | null;
      shiftId?: string | null;
      action: string;
      entityType: string;
      entityId: string;
      reason?: string | null;
      previousData?: unknown;
      newData?: unknown;
      requestId?: string;
    },
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        employeeId: params.employeeId ?? null,
        shiftId: params.shiftId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        reason: params.reason ?? null,
        previousData: (params.previousData as Prisma.InputJsonValue) ?? undefined,
        newData: (params.newData as Prisma.InputJsonValue) ?? undefined,
        requestId: params.requestId,
      },
    });
  }

  async list(params: { entityType?: string; page: number; pageSize: number }) {
    const where: Prisma.AuditLogWhereInput = {};
    if (params.entityType) where.entityType = params.entityType;

    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        include: { employee: { select: { displayName: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        employeeName: row.employee?.displayName ?? 'Система',
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        reason: row.reason,
        previousData: row.previousData as Record<string, unknown> | null,
        newData: row.newData as Record<string, unknown> | null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      page: params.page,
      pageSize: params.pageSize,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
    };
  }
}

@ApiTags('audit')
@UseGuards(SessionGuard, RolesGuard)
@Roles(EmployeeRole.TEAM_LEAD, EmployeeRole.ADMIN)
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(
    @Query('entityType') entityType?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '50',
  ) {
    return this.audit.list({
      entityType,
      page: Math.max(1, Number(page) || 1),
      pageSize: Math.min(100, Math.max(10, Number(pageSize) || 50)),
    });
  }
}

@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
