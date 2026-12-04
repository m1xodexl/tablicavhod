import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EmployeeRole } from '@prisma/client';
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

const percentStr = (msg = 'Некорректный процент') =>
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/, msg)
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 100;
    }, 'Процент должен быть в диапазоне от 0 до 100');

const coefficientStr = (msg = 'Некорректный коэффициент') =>
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/, msg)
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 && n <= 2;
    }, 'Коэффициент должен быть больше 0 и не превышать 2.0000 (например, 0.9400, а не 94%)');

const positiveRateStr = (msg = 'Некорректный курс') =>
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/, msg)
    .refine((v) => Number(v) > 0, 'Курс должен быть больше 0');

const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, 'Название обязательно').max(80),
  profitPercent: percentStr('Некорректный процент').nullable().optional(),
  color: z.string().trim().min(1).max(32).default('blue'),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  profitPercent: percentStr('Некорректный процент').nullable().optional(),
  color: z.string().trim().min(1).max(32).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

const dictCreateSchema = z.object({
  name: z.string().trim().min(1, 'Название обязательно').max(80),
  color: z.string().trim().min(1).max(32).default('slate'),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

const dictUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  color: z.string().trim().min(1).max(32).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

const orderMerchantCreateSchema = z.object({
  name: z.string().trim().min(1, 'Название обязательно').max(80),
  groupName: z.string().trim().max(80).nullable().optional(),
  coefficient: coefficientStr('Некорректный коэффициент').default('1.0000'),
  nightCoefficient: coefficientStr('Некорректный коэффициент (Ночь)').nullable().optional(),
  morningCoefficient: coefficientStr('Некорректный коэффициент (Утро)').nullable().optional(),
  eveningCoefficient: coefficientStr('Некорректный коэффициент (Вечер)').nullable().optional(),
  defaultRate: positiveRateStr('Некорректный курс').default('90.0000'),
  color: z.string().trim().min(1).max(32).default('blue'),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

const orderMerchantUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  groupName: z.string().trim().max(80).nullable().optional(),
  coefficient: coefficientStr('Некорректный коэффициент').optional(),
  nightCoefficient: coefficientStr('Некорректный коэффициент (Ночь)').nullable().optional(),
  morningCoefficient: coefficientStr('Некорректный коэффициент (Утро)').nullable().optional(),
  eveningCoefficient: coefficientStr('Некорректный коэффициент (Вечер)').nullable().optional(),
  defaultRate: positiveRateStr('Некорректный курс').optional(),
  color: z.string().trim().min(1).max(32).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

const sourceCreateSchema = z.object({
  name: z.string().trim().min(1, 'Название обязательно').max(80),
  personalProfitPercent: percentStr('Некорректный процент').default('20.0000'),
  color: z.string().trim().min(1).max(32).default('slate'),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

const sourceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  personalProfitPercent: percentStr('Некорректный процент').optional(),
  color: z.string().trim().min(1).max(32).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

@Injectable()
export class DictionariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async assertCanManage(auth: AuthenticatedContext): Promise<void> {
    if (auth.role === EmployeeRole.ADMIN || auth.role === EmployeeRole.TECH_ADMIN) return;
    if (auth.role === EmployeeRole.TEAM_LEAD) {
      const settings = await this.prisma.systemSettings.findFirst();
      if (settings?.teamLeadCanEditRates) return;
    }
    throw new ForbiddenException('Недостаточно прав для изменения справочников и процентов');
  }

  async getAll(includeArchived = false) {
    const where = includeArchived ? {} : { isActive: true };
    const [categories, statuses, sources, accounts, banks, merchants] = await Promise.all([
      this.prisma.orderCategory.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.orderStatusConfig.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.orderSourceConfig.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.orderAccountConfig.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.orderBankConfig.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.orderMerchantConfig.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    ]);

    const mapSimple = (item: any) => ({
      id: item.id,
      name: item.name,
      color: item.color,
      isActive: item.isActive,
      sortOrder: item.sortOrder,
      createdAt: item.createdAt.toISOString(),
    });

    return {
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        profitPercent: c.profitPercent ? c.profitPercent.toString() : null,
        color: c.color,
        isActive: c.isActive,
        sortOrder: c.sortOrder,
        createdAt: c.createdAt.toISOString(),
      })),
      statuses: statuses.map((s) => ({ ...mapSimple(s), workflowName: s.workflowName })),
      sources: sources.map((s) => ({
        ...mapSimple(s),
        personalProfitPercent: s.personalProfitPercent.toString(),
      })),
      accounts: accounts.map(mapSimple),
      banks: banks.map(mapSimple),
      merchants: merchants.map((m) => ({
        ...mapSimple(m),
        groupName: m.groupName ?? null,
        coefficient: m.coefficient.toString(),
        nightCoefficient: m.nightCoefficient ? m.nightCoefficient.toString() : null,
        morningCoefficient: m.morningCoefficient ? m.morningCoefficient.toString() : null,
        eveningCoefficient: m.eveningCoefficient ? m.eveningCoefficient.toString() : null,
        defaultRate: m.defaultRate.toString(),
      })),
    };
  }

  async createCategory(auth: AuthenticatedContext, body: z.infer<typeof categoryCreateSchema>) {
    await this.assertCanManage(auth);
    const dup = await this.prisma.orderCategory.findUnique({ where: { name: body.name } });
    if (dup) throw new ConflictException('Категория с таким названием уже существует');

    const created = await this.prisma.orderCategory.create({
      data: {
        name: body.name,
        profitPercent: body.profitPercent ?? null,
        color: body.color,
        sortOrder: body.sortOrder,
      },
    });
    await this.audit.log(this.prisma, {
      employeeId: auth.employeeId,
      action: 'CATEGORY_CREATED',
      entityType: 'OrderCategory',
      entityId: created.id,
      newData: { name: created.name, profitPercent: created.profitPercent?.toString() ?? null },
    });
    return {
      id: created.id,
      name: created.name,
      profitPercent: created.profitPercent ? created.profitPercent.toString() : null,
      color: created.color,
      isActive: created.isActive,
      sortOrder: created.sortOrder,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async updateCategory(auth: AuthenticatedContext, id: string, body: z.infer<typeof categoryUpdateSchema>) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderCategory.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Категория не найдена');

    if (body.name && body.name !== existing.name) {
      const dup = await this.prisma.orderCategory.findUnique({ where: { name: body.name } });
      if (dup) throw new ConflictException('Категория с таким названием уже существует');
    }

    const updated = await this.prisma.orderCategory.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.profitPercent !== undefined ? { profitPercent: body.profitPercent } : {}),
        ...(body.color !== undefined ? { color: body.color } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
      },
    });

    await this.audit.log(this.prisma, {
      employeeId: auth.employeeId,
      action: 'CATEGORY_UPDATED',
      entityType: 'OrderCategory',
      entityId: id,
      previousData: { name: existing.name, profitPercent: existing.profitPercent?.toString() ?? null, isActive: existing.isActive },
      newData: { name: updated.name, profitPercent: updated.profitPercent?.toString() ?? null, isActive: updated.isActive },
    });

    return {
      id: updated.id,
      name: updated.name,
      profitPercent: updated.profitPercent ? updated.profitPercent.toString() : null,
      color: updated.color,
      isActive: updated.isActive,
      sortOrder: updated.sortOrder,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async deleteCategory(auth: AuthenticatedContext, id: string) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderCategory.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Категория не найдена');

    const usedCount = await this.prisma.sheetOrder.count({ where: { categoryId: id } });
    if (usedCount > 0) {
      await this.prisma.orderCategory.update({ where: { id }, data: { isActive: false } });
      return { archived: true, deleted: false };
    }
    await this.prisma.orderCategory.delete({ where: { id } });
    return { archived: false, deleted: true };
  }

  async createStatus(auth: AuthenticatedContext, body: z.infer<typeof dictCreateSchema>) {
    await this.assertCanManage(auth);
    const dup = await this.prisma.orderStatusConfig.findFirst({
      where: { OR: [{ name: body.name }, { workflowName: body.name }] },
    });
    if (dup) throw new ConflictException('Статус с таким названием уже существует');
    const created = await this.prisma.orderStatusConfig.create({ data: { ...body, workflowName: body.name } });
    return { ...created, createdAt: created.createdAt.toISOString() };
  }

  async updateStatus(auth: AuthenticatedContext, id: string, body: z.infer<typeof dictUpdateSchema>) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderStatusConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Статус не найден');
    if (body.name && body.name !== existing.name) {
      const dup = await this.prisma.orderStatusConfig.findFirst({
        where: { id: { not: id }, OR: [{ name: body.name }, { workflowName: body.name }] },
      });
      if (dup) throw new ConflictException('Статус с таким названием уже существует');
    }
    const updated = await this.prisma.orderStatusConfig.update({ where: { id }, data: body });
    return { ...updated, createdAt: updated.createdAt.toISOString() };
  }

  async deleteStatus(auth: AuthenticatedContext, id: string) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderStatusConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Статус не найден');
    const usedCount = await this.prisma.sheetOrder.count({ where: { statusId: id } });
    if (usedCount > 0) {
      await this.prisma.orderStatusConfig.update({ where: { id }, data: { isActive: false } });
      return { archived: true, deleted: false };
    }
    await this.prisma.orderStatusConfig.delete({ where: { id } });
    return { archived: false, deleted: true };
  }

  async createSource(auth: AuthenticatedContext, body: z.infer<typeof sourceCreateSchema>) {
    await this.assertCanManage(auth);
    const dup = await this.prisma.orderSourceConfig.findUnique({ where: { name: body.name } });
    if (dup) throw new ConflictException('Источник с таким названием уже существует');
    const created = await this.prisma.orderSourceConfig.create({ data: body });
    return {
      ...created,
      personalProfitPercent: created.personalProfitPercent.toString(),
      createdAt: created.createdAt.toISOString(),
    };
  }

  async updateSource(auth: AuthenticatedContext, id: string, body: z.infer<typeof sourceUpdateSchema>) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderSourceConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Источник не найден');
    if (body.name && body.name !== existing.name) {
      const dup = await this.prisma.orderSourceConfig.findUnique({ where: { name: body.name } });
      if (dup) throw new ConflictException('Источник с таким названием уже существует');
    }
    const updated = await this.prisma.orderSourceConfig.update({ where: { id }, data: body });
    return {
      ...updated,
      personalProfitPercent: updated.personalProfitPercent.toString(),
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async deleteSource(auth: AuthenticatedContext, id: string) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderSourceConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Источник не найден');
    const usedCount = await this.prisma.sheetOrder.count({ where: { sourceId: id } });
    if (usedCount > 0) {
      await this.prisma.orderSourceConfig.update({ where: { id }, data: { isActive: false } });
      return { archived: true, deleted: false };
    }
    await this.prisma.orderSourceConfig.delete({ where: { id } });
    return { archived: false, deleted: true };
  }

  async createAccount(auth: AuthenticatedContext, body: z.infer<typeof dictCreateSchema>) {
    await this.assertCanManage(auth);
    const dup = await this.prisma.orderAccountConfig.findUnique({ where: { name: body.name } });
    if (dup) throw new ConflictException('Аккаунт с таким названием уже существует');
    const created = await this.prisma.orderAccountConfig.create({ data: body });
    return { ...created, createdAt: created.createdAt.toISOString() };
  }

  async updateAccount(auth: AuthenticatedContext, id: string, body: z.infer<typeof dictUpdateSchema>) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderAccountConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Аккаунт не найден');
    if (body.name && body.name !== existing.name) {
      const dup = await this.prisma.orderAccountConfig.findUnique({ where: { name: body.name } });
      if (dup) throw new ConflictException('Аккаунт с таким названием уже существует');
    }
    const updated = await this.prisma.orderAccountConfig.update({ where: { id }, data: body });
    return { ...updated, createdAt: updated.createdAt.toISOString() };
  }

  async deleteAccount(auth: AuthenticatedContext, id: string) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderAccountConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Аккаунт не найден');
    const usedCount = await this.prisma.sheetOrder.count({ where: { accountId: id } });
    if (usedCount > 0) {
      await this.prisma.orderAccountConfig.update({ where: { id }, data: { isActive: false } });
      return { archived: true, deleted: false };
    }
    await this.prisma.orderAccountConfig.delete({ where: { id } });
    return { archived: false, deleted: true };
  }

  async createBank(auth: AuthenticatedContext, body: z.infer<typeof dictCreateSchema>) {
    await this.assertCanManage(auth);
    const dup = await this.prisma.orderBankConfig.findUnique({ where: { name: body.name } });
    if (dup) throw new ConflictException('Банк с таким названием уже существует');
    const created = await this.prisma.orderBankConfig.create({ data: body });
    return { ...created, createdAt: created.createdAt.toISOString() };
  }

  async updateBank(auth: AuthenticatedContext, id: string, body: z.infer<typeof dictUpdateSchema>) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderBankConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Банк не найден');
    if (body.name && body.name !== existing.name) {
      const dup = await this.prisma.orderBankConfig.findUnique({ where: { name: body.name } });
      if (dup) throw new ConflictException('Банк с таким названием уже существует');
    }
    const updated = await this.prisma.orderBankConfig.update({ where: { id }, data: body });
    return { ...updated, createdAt: updated.createdAt.toISOString() };
  }

  async deleteBank(auth: AuthenticatedContext, id: string) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderBankConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Банк не найден');
    const [oCount, phCount, payCount] = await Promise.all([
      this.prisma.sheetOrder.count({ where: { bankId: id } }),
      this.prisma.sheetOrderPhone.count({ where: { bankId: id } }),
      this.prisma.sheetPayment.count({ where: { bankId: id } }),
    ]);
    if (oCount + phCount + payCount > 0) {
      await this.prisma.orderBankConfig.update({ where: { id }, data: { isActive: false } });
      return { archived: true, deleted: false };
    }
    await this.prisma.orderBankConfig.delete({ where: { id } });
    return { archived: false, deleted: true };
  }

  async createMerchant(auth: AuthenticatedContext, body: z.infer<typeof orderMerchantCreateSchema>) {
    await this.assertCanManage(auth);
    const dup = await this.prisma.orderMerchantConfig.findUnique({ where: { name: body.name } });
    if (dup) throw new ConflictException('Мерч с таким названием уже существует');
    const created = await this.prisma.$transaction(async (tx) => {
      const m = await tx.orderMerchantConfig.create({
        data: {
          name: body.name,
          groupName: body.groupName ?? body.name,
          coefficient: body.coefficient,
          nightCoefficient: body.nightCoefficient ?? body.coefficient,
          morningCoefficient: body.morningCoefficient ?? body.coefficient,
          eveningCoefficient: body.eveningCoefficient ?? body.coefficient,
          defaultRate: body.defaultRate,
          color: body.color,
          sortOrder: body.sortOrder,
        },
      });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'ORDER_MERCHANT_CREATED',
        entityType: 'OrderMerchantConfig',
        entityId: m.id,
        newData: {
          name: m.name,
          groupName: m.groupName,
          coefficient: m.coefficient.toString(),
          nightCoefficient: m.nightCoefficient?.toString() ?? null,
          morningCoefficient: m.morningCoefficient?.toString() ?? null,
          eveningCoefficient: m.eveningCoefficient?.toString() ?? null,
          defaultRate: m.defaultRate.toString(),
        },
      });
      return m;
    });
    return {
      ...created,
      groupName: created.groupName ?? null,
      coefficient: created.coefficient.toString(),
      nightCoefficient: created.nightCoefficient ? created.nightCoefficient.toString() : null,
      morningCoefficient: created.morningCoefficient ? created.morningCoefficient.toString() : null,
      eveningCoefficient: created.eveningCoefficient ? created.eveningCoefficient.toString() : null,
      defaultRate: created.defaultRate.toString(),
      createdAt: created.createdAt.toISOString(),
    };
  }

  async updateMerchant(auth: AuthenticatedContext, id: string, body: z.infer<typeof orderMerchantUpdateSchema>) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderMerchantConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Мерч не найден');
    if (body.name && body.name !== existing.name) {
      const dup = await this.prisma.orderMerchantConfig.findUnique({ where: { name: body.name } });
      if (dup) throw new ConflictException('Мерч с таким названием уже существует');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const m = await tx.orderMerchantConfig.update({ where: { id }, data: body });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'ORDER_MERCHANT_UPDATED',
        entityType: 'OrderMerchantConfig',
        entityId: id,
        previousData: {
          name: existing.name,
          coefficient: existing.coefficient.toString(),
          nightCoefficient: existing.nightCoefficient?.toString() ?? null,
          morningCoefficient: existing.morningCoefficient?.toString() ?? null,
          eveningCoefficient: existing.eveningCoefficient?.toString() ?? null,
          defaultRate: existing.defaultRate.toString(),
          isActive: existing.isActive,
        },
        newData: {
          name: m.name,
          coefficient: m.coefficient.toString(),
          nightCoefficient: m.nightCoefficient?.toString() ?? null,
          morningCoefficient: m.morningCoefficient?.toString() ?? null,
          eveningCoefficient: m.eveningCoefficient?.toString() ?? null,
          defaultRate: m.defaultRate.toString(),
          isActive: m.isActive,
        },
      });
      return m;
    });
    return {
      ...updated,
      groupName: updated.groupName ?? null,
      coefficient: updated.coefficient.toString(),
      nightCoefficient: updated.nightCoefficient ? updated.nightCoefficient.toString() : null,
      morningCoefficient: updated.morningCoefficient ? updated.morningCoefficient.toString() : null,
      eveningCoefficient: updated.eveningCoefficient ? updated.eveningCoefficient.toString() : null,
      defaultRate: updated.defaultRate.toString(),
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async deleteMerchant(auth: AuthenticatedContext, id: string) {
    await this.assertCanManage(auth);
    const existing = await this.prisma.orderMerchantConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Мерч не найден');
    const usedCount = await this.prisma.sheetPayment.count({ where: { merchantId: id } });
    return this.prisma.$transaction(async (tx) => {
      if (usedCount > 0) {
        await tx.orderMerchantConfig.update({ where: { id }, data: { isActive: false } });
        await this.audit.log(tx, {
          employeeId: auth.employeeId,
          action: 'ORDER_MERCHANT_ARCHIVED',
          entityType: 'OrderMerchantConfig',
          entityId: id,
          previousData: { name: existing.name, isActive: existing.isActive },
          newData: { isActive: false },
        });
        return { archived: true, deleted: false };
      }
      await tx.orderMerchantConfig.delete({ where: { id } });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'ORDER_MERCHANT_DELETED',
        entityType: 'OrderMerchantConfig',
        entityId: id,
        previousData: { name: existing.name },
      });
      return { archived: false, deleted: true };
    });
  }
}

@ApiTags('dictionaries')
@Controller('dictionaries')
@UseGuards(SessionGuard, RolesGuard)
export class DictionariesController {
  constructor(private readonly service: DictionariesService) {}

  @Get()
  getAll(@Query('includeArchived') includeArchived?: string) {
    return this.service.getAll(includeArchived === 'true');
  }

  @Post('categories')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  createCategory(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(categoryCreateSchema)) body: z.infer<typeof categoryCreateSchema>,
  ) {
    return this.service.createCategory(auth, body);
  }

  @Patch('categories/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  updateCategory(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(categoryUpdateSchema)) body: z.infer<typeof categoryUpdateSchema>,
  ) {
    return this.service.updateCategory(auth, id, body);
  }

  @Delete('categories/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  deleteCategory(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.deleteCategory(auth, id);
  }

  @Post('statuses')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  createStatus(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(dictCreateSchema)) body: z.infer<typeof dictCreateSchema>,
  ) {
    return this.service.createStatus(auth, body);
  }

  @Patch('statuses/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  updateStatus(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(dictUpdateSchema)) body: z.infer<typeof dictUpdateSchema>,
  ) {
    return this.service.updateStatus(auth, id, body);
  }

  @Delete('statuses/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  deleteStatus(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.deleteStatus(auth, id);
  }

  @Post('sources')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  createSource(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(sourceCreateSchema)) body: z.infer<typeof sourceCreateSchema>,
  ) {
    return this.service.createSource(auth, body);
  }

  @Patch('sources/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  updateSource(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sourceUpdateSchema)) body: z.infer<typeof sourceUpdateSchema>,
  ) {
    return this.service.updateSource(auth, id, body);
  }

  @Delete('sources/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  deleteSource(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.deleteSource(auth, id);
  }

  @Post('accounts')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  createAccount(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(dictCreateSchema)) body: z.infer<typeof dictCreateSchema>,
  ) {
    return this.service.createAccount(auth, body);
  }

  @Patch('accounts/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  updateAccount(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(dictUpdateSchema)) body: z.infer<typeof dictUpdateSchema>,
  ) {
    return this.service.updateAccount(auth, id, body);
  }

  @Delete('accounts/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  deleteAccount(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.deleteAccount(auth, id);
  }

  @Post('banks')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  createBank(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(dictCreateSchema)) body: z.infer<typeof dictCreateSchema>,
  ) {
    return this.service.createBank(auth, body);
  }

  @Patch('banks/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  updateBank(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(dictUpdateSchema)) body: z.infer<typeof dictUpdateSchema>,
  ) {
    return this.service.updateBank(auth, id, body);
  }

  @Delete('banks/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  deleteBank(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.deleteBank(auth, id);
  }

  @Post('merchants')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  createMerchant(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(orderMerchantCreateSchema)) body: z.infer<typeof orderMerchantCreateSchema>,
  ) {
    return this.service.createMerchant(auth, body);
  }

  @Patch('merchants/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  updateMerchant(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(orderMerchantUpdateSchema)) body: z.infer<typeof orderMerchantUpdateSchema>,
  ) {
    return this.service.updateMerchant(auth, id, body);
  }

  @Delete('merchants/:id')
  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  deleteMerchant(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.deleteMerchant(auth, id);
  }
}

@Module({
  controllers: [DictionariesController],
  providers: [DictionariesService],
  exports: [DictionariesService],
})
export class DictionariesModule {}
