import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  MessageEvent,
  Module,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EmployeeRole, Prisma, type SheetPayment, SheetPaymentStatus, SheetShiftPeriod, ShiftStatus } from '@prisma/client';
import {
  aggregateVhodAnalytics,
  calculateSheetOrderVhod,
  calculateSheetPaymentEffectiveUsdt,
  getShiftPeriodFromDate,
  LostPaymentItemDto,
  LostPaymentsResponseDto,
  parseCalendarDateBoundary,
  resolveMerchantCoefficientForShift,
  SheetOrderDto,
  sumScaled,
} from '@processing/shared';
import { Observable, Subject, filter, map, merge, takeUntil, timer } from 'rxjs';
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
import { EmployeesModule, EmployeesService } from '../employees/employees.module';
import { WorkToolsController } from './work-tools.controller';
import { ShiftsModule, ShiftsService } from '../shifts/shifts.module';

const rubDecimalStr = (msg = 'Сумма в рублях должна содержать не более 2 знаков после запятой') =>
  z.string().trim().regex(/^\d+(\.\d{1,2})?$/, msg);

const decimalStr = (msg = 'Некорректное число (до 4 знаков после запятой)') =>
  z.string().trim().regex(/^\d+(\.\d{1,4})?$/, msg);

const usdtInputDecimalStr = (msg = 'Некорректная сумма USDT') =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(',', '.'))
    .pipe(z.string().regex(/^\d+(\.\d{1,12})?$/, msg));

const positiveRateStr = (msg = 'Курс должен быть положительным числом') =>
  decimalStr(msg).refine((v) => Number(v) > 0, 'Курс должен быть больше 0');

const createSheetOrderSchema = z.object({
  externalId: z.string().trim().max(64).nullable().optional(),
  employeeId: z.string().uuid().optional(),
  shiftId: z.string().uuid().nullable().optional(),
  shiftPeriod: z.enum(['NIGHT', 'MORNING', 'EVENING']).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  sourceId: z.string().uuid().nullable().optional(),
  statusId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  accountName: z.string().trim().max(120).nullable().optional(),
  telegram: z.string().trim().max(120).nullable().optional(),
  telegramId: z.string().trim().max(64).nullable().optional(),
  phone: z.string().trim().max(64).nullable().optional(),
  fullName: z.string().trim().max(160).nullable().optional(),
  bankId: z.string().uuid().nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  rate: positiveRateStr('Некорректный курс').optional(),
  rubAmount: rubDecimalStr('Некорректная сумма RUB (до 2 знаков после запятой)').default('0.00'),
  comment: z.string().trim().max(1000).nullable().optional(),
});

const confirmation = z.string().max(250).optional();

const updateSheetOrderSchema = z.object({
  confirmation,
  externalId: z.string().trim().max(64).nullable().optional(),
  shiftPeriod: z.enum(['NIGHT', 'MORNING', 'EVENING']).optional(),
  recalculateShiftCoefficients: z.boolean().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  sourceId: z.string().uuid().nullable().optional(),
  statusId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  accountName: z.string().trim().max(120).nullable().optional(),
  telegram: z.string().trim().max(120).nullable().optional(),
  telegramId: z.string().trim().max(64).nullable().optional(),
  phone: z.string().trim().max(64).nullable().optional(),
  fullName: z.string().trim().max(160).nullable().optional(),
  bankId: z.string().uuid().nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  rate: positiveRateStr('Некорректный курс').optional(),
  rubAmount: rubDecimalStr('Некорректная сумма RUB (до 2 знаков после запятой)').optional(),
  comment: z.string().trim().max(1000).nullable().optional(),
});

const phoneCreateSchema = z.object({
  phone: z.string().trim().min(1, 'Укажите номер телефона').max(64),
  fullName: z.string().trim().max(160).nullable().optional(),
  bankId: z.string().uuid().nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  requisite: z.string().trim().max(160).nullable().optional(),
  comment: z.string().trim().max(500).nullable().optional(),
});

const phoneUpdateSchema = z.object({
  phone: z.string().trim().min(1, 'Укажите номер телефона').max(64).optional(),
  fullName: z.string().trim().max(160).nullable().optional(),
  bankId: z.string().uuid().nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  requisite: z.string().trim().max(160).nullable().optional(),
  comment: z.string().trim().max(500).nullable().optional(),
});

const paymentCreateSchema = z.object({
  confirmation,
  phoneId: z.string().uuid().nullable().optional(),
  clientRequestId: z.string().uuid().optional(),
  rubAmount: rubDecimalStr('Некорректная сумма платежа (до 2 знаков после запятой)'),
  usdtAmount: usdtInputDecimalStr('Некорректная сумма USDT').refine(
    (value) => Number(value) > 0,
    'Укажите сумму USDT с чека',
  ),
  status: z.enum(['PAID', 'LOST']).optional(),
  merchantId: z.string({ required_error: 'Выберите площадку', invalid_type_error: 'Выберите площадку' }).uuid('Выберите площадку'),
  rate: positiveRateStr('Некорректный курс').optional(),
  bankId: z.string().uuid().nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  requisite: z.string().trim().max(160).nullable().optional(),
  platformOrderId: z.string().trim().max(120).nullable().optional(),
  comment: z.string().trim().max(500).nullable().optional(),
});

const paymentUpdateSchema = z.object({
  confirmation,
  rubAmount: rubDecimalStr('Некорректная сумма платежа (до 2 знаков после запятой)').optional(),
  usdtAmount: usdtInputDecimalStr('Некорректная сумма USDT').optional(),
  status: z.enum(['PAID', 'LOST']).optional(),
  merchantId: z.string({ invalid_type_error: 'Выберите площадку' }).uuid('Выберите площадку').optional(),
  rate: positiveRateStr('Некорректный курс').optional(),
  bankId: z.string().uuid().nullable().optional(),
  bankName: z.string().trim().max(120).nullable().optional(),
  requisite: z.string().trim().max(160).nullable().optional(),
  platformOrderId: z.string().trim().max(120).nullable().optional(),
  comment: z.string().trim().max(500).nullable().optional(),
});

function requireTransferBalance(remaining: string) {
  if (Number(remaining) <= 0) throw new BadRequestException('Нет остатка для передачи. Проверьте сумму и оформите релиз.');
}

function requireConfirmation(answer: string | undefined, key: string, message: string) {
  if (answer !== key) throw new ConflictException({ code: 'CONFIRM_ORDER:' + key, message });
}

export function checkReceipt(rub: string, usdt: string, rate: string, answer?: string, rateEdit = false) {
  const amount = new Prisma.Decimal(rub);
  const cost = new Prisma.Decimal(usdt).toDecimalPlaces(4);
  if (!amount.isPositive() || amount.isZero() || cost.lte(0)) throw new BadRequestException('Укажите положительные суммы чека');
  if (Number(rate) <= 0) throw new BadRequestException('Сначала укажите курс заявки');
  const expected = cost.mul(rate);
  if (amount.gte(expected.mul(2)) || amount.mul(2).lte(expected)) {
    requireConfirmation(answer, rateEdit ? `order-rate:${rate}` : `rate:${amount}:${cost}:${rate}`,
      `Чек ${amount} ₽ / ${cost} USDT даёт курс ${amount.div(cost).toFixed(4)}. Курс заявки ${rate}. Разница вдвое или больше. Сохранить?`);
  }
}

export function checkRelease(remaining: string, answer?: string) {
  const delta = Number(remaining);
  if (delta > 0) {
    requireConfirmation(answer, 'release:' + remaining, `Недолив ${remaining} ₽. КА согласовал получение меньшей суммы? Подтвердите релиз.`);
  } else if (delta < 0) {
    requireConfirmation(answer, 'release:' + remaining, `Перелив ${-delta} ₽. Подтвердить релиз?`);
  }
}

const lostCaseUpdateSchema = z.object({
  platformOrderId: z.string().trim().max(120).nullable().optional(),
  comment: z.string().trim().max(500).nullable().optional(),
});

const lostCaseCloseSchema = z
  .object({
    closingComment: z.string().trim().max(500).nullable().optional(),
  })
  .optional()
  .default({});

const handoverInitiateSchema = z.object({
  targetEmployeeId: z.string().uuid().nullable().optional(),
  comment: z.string().trim().max(500).nullable().optional(),
});

const handoverAssignSchema = z.object({
  targetEmployeeId: z.string().uuid('Укажите сотрудника-получателя'),
  comment: z.string().trim().max(500).nullable().optional(),
});

type Recipient = {
  phone: string | null;
  fullName: string | null;
  bankId: string | null;
  bankName: string | null;
};
type OrderRecipient = Recipient & { phones: Array<Recipient & { id: string; requisite: string | null }> };

// Some older rows have a name only on the order. Never share it with a second recipient.
function phoneFullName(order: OrderRecipient, phone: OrderRecipient['phones'][number]) {
  if (phone.fullName) return phone.fullName;
  return phone.id === order.phones[0]?.id && phone.phone === order.phone && phone.bankId === order.bankId &&
    phone.bankName === order.bankName ? order.fullName ?? null : null;
}

function paymentRecipient(p: Pick<SheetPayment,
  'phoneId' | 'recipientFullName' | 'recipientPhone' | 'clientRequestId' | 'requisite' | 'bankId' | 'bankName'>,
  order: OrderRecipient,
) {
  if (p.phoneId || p.recipientPhone || p.recipientFullName || p.clientRequestId) {
    return {
      phoneId: p.phoneId ?? null,
      recipientPhone: p.recipientPhone ?? null,
      recipientFullName: p.recipientFullName ?? null,
    };
  }
  // Legacy payments have no snapshot. Only use an unambiguous exact match, without a backfill.
  const phones = order.phones ?? [];
  const matches = phones.filter(ph => (ph.phone === p.requisite || (!!ph.requisite && ph.requisite === p.requisite))
    && (!p.bankId || ph.bankId === p.bankId) && (!p.bankName || ph.bankName === p.bankName));
  const match = matches.length === 1 ? matches[0] : undefined;
  const primary = !phones.length && (!p.requisite || p.requisite === order.phone)
    && (!p.bankId || p.bankId === order.bankId) && (!p.bankName || p.bankName === order.bankName);
  return {
    phoneId: null,
    recipientPhone: match?.phone ?? p.requisite ?? (primary ? order.phone : null) ?? null,
    recipientFullName: match ? phoneFullName(order, match) : primary ? order.fullName ?? null : null,
  };
}

function mapOrder(row: any, empNameMap?: Map<string, string>): SheetOrderDto {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    internalId: row.internalId ? `VH-${row.internalId}` : undefined,
    dailyDate: row.dailyDate,
    dailyNumber: row.dailyNumber,
    externalId: row.externalId ?? null,
    employeeId: row.employeeId,
    employeeName: row.employee?.displayName ?? '—',
    shiftId: row.shiftId ?? null,
    shiftPeriod: row.shiftPeriod ?? 'MORNING',
    shiftStatus: row.shift?.status ?? null,
    shiftPeriodNeedsReview: Boolean(row.shiftId && row.shift && row.shift.shiftPeriod === null),
    categoryId: row.categoryId ?? null,
    categoryName: row.category?.name ?? null,
    categoryColor: row.category?.color ?? null,
    sourceId: row.sourceId ?? null,
    sourceName: row.source?.name ?? null,
    sourceColor: row.source?.color ?? null,
    statusId: row.statusId ?? null,
    statusName: row.status?.name ?? null,
    statusWorkflowName: row.status?.workflowName ?? null,
    statusColor: row.status?.color ?? null,
    accountId: row.accountId ?? null,
    accountName: row.account?.name ?? row.accountName ?? null,
    telegram: row.telegram ?? null,
    telegramId: row.telegramId ?? null,
    phone: row.phone ?? null,
    fullName: row.fullName ?? null,
    bankId: row.bankId ?? null,
    bankName: row.bankName ?? row.bank?.name ?? null,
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
    personalProfitUsdt: row.personalProfitUsdt ? row.personalProfitUsdt.toString() : '0.0000',
    comment: row.comment ?? null,
    phones: (row.phones ?? []).map((ph: any) => ({
      id: ph.id,
      sheetOrderId: ph.sheetOrderId,
      phone: ph.phone,
      fullName: phoneFullName(row, ph),
      bankId: ph.bankId ?? null,
      bankName: ph.bankName ?? ph.bank?.name ?? null,
      requisite: ph.requisite ?? null,
      comment: ph.comment ?? null,
      sortOrder: ph.sortOrder,
      createdAt: ph.createdAt.toISOString(),
    })),
    ...(() => {
      const mappedPayments = (row.payments ?? []).map((p: any) => ({
        id: p.id,
        sheetOrderId: p.sheetOrderId,
        clientRequestId: p.clientRequestId ?? null,
        ...paymentRecipient(p, row),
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
        platformOrderId: p.platformOrderId ?? null,
        comment: p.comment ?? null,
        createdAt: p.createdAt.toISOString(),
      }));
      const lostCount = mappedPayments.filter((p: any) => p.status === SheetPaymentStatus.LOST).length;
      return {
        paymentsCount: mappedPayments.length,
        lostPaymentsCount: lostCount,
        hasIncompleteCalculation: mappedPayments.some((p: any) => p.needsMerchant),
        payments: mappedPayments,
      };
    })(),
    handoverState: (row.handoverState as any) ?? null,
    handoverFromEmployeeId: row.handoverFromEmployeeId ?? null,
    handoverFromEmployeeName:
      row.handoverFromEmployeeId && empNameMap ? (empNameMap.get(row.handoverFromEmployeeId) ?? null) : null,
    handoverFromShiftId: row.handoverFromShiftId ?? null,
    handoverTargetEmployeeId: row.handoverTargetEmployeeId ?? null,
    handoverTargetEmployeeName:
      row.handoverTargetEmployeeId && empNameMap ? (empNameMap.get(row.handoverTargetEmployeeId) ?? null) : null,
    handoverAssignedById: row.handoverAssignedById ?? null,
    handoverInitiatedAt: row.handoverInitiatedAt ? row.handoverInitiatedAt.toISOString() : null,
    handoverClaimedAt: row.handoverClaimedAt ? row.handoverClaimedAt.toISOString() : null,
    handoverComment: row.handoverComment ?? null,
    handoverInitialRemainingRub:
      row.handoverInitialRemainingRub !== null && row.handoverInitialRemainingRub !== undefined
        ? row.handoverInitialRemainingRub.toString()
        : null,
    handoverInitialPaidRub:
      row.handoverInitialPaidRub !== null && row.handoverInitialPaidRub !== undefined
        ? row.handoverInitialPaidRub.toString()
        : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const ORDER_INCLUDE = {
  employee: { select: { displayName: true } },
  shift: { select: { status: true, shiftPeriod: true } },
  category: { select: { name: true, color: true, profitPercent: true } },
  source: { select: { name: true, color: true, personalProfitPercent: true } },
  status: { select: { workflowName: true, name: true, color: true } },
  account: { select: { name: true, color: true } },
  bank: { select: { name: true, color: true } },
  phones: { include: { bank: { select: { name: true } } }, orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }] },
  payments: {
    include: {
      bank: { select: { name: true } },
      merchant: { select: { name: true, groupName: true, coefficient: true } },
    },
    orderBy: { createdAt: 'asc' as const },
  },
};

const SUMMARY_SELECT = {
  handoverState: true,
  rubAmount: true,
  remainingRub: true,
  rate: true,
  paidRub: true,
  usdtAmount: true,
  profitRub: true,
  profitUsdt: true,
  personalProfitUsdt: true,
  status: { select: { workflowName: true, name: true } },
  source: { select: { name: true } },
  payments: {
    select: {
      rubAmount: true,
      effectiveUsdt: true,
      status: true,
      coefficient: true,
      merchantId: true,
      merchantName: true,
      merchant: { select: { name: true } },
    },
  },
} as const;
type SummaryRow = Prisma.SheetOrderGetPayload<{ select: typeof SUMMARY_SELECT }>;

const outgoingStates = ['OPEN', 'ASSIGNED', 'TRANSFERRED'];
const outgoingWhere = {
  OR: [
    { handoverState: { in: outgoingStates } },
    { status: { workflowName: { contains: 'передача', mode: 'insensitive' as const } } },
  ],
};

export function orderQuickCounts(rows: Array<{
  handoverState?: string | null;
  statusName?: string | null;
  statusWorkflowName?: string | null;
  payments: Array<{ status?: string }>;
}>) {
  const counts = { all: rows.length, working: 0, handover: 0, released: 0, lost: 0 };
  for (const row of rows) {
    const status = (row.statusWorkflowName ?? row.statusName ?? '').trim().toLowerCase();
    if (outgoingStates.includes(row.handoverState ?? '') || status.includes('передача')) counts.handover++;
    else if (status === 'релиз') counts.released++;
    else counts.working++;
    if (row.payments.some(p => p.status === 'LOST')) counts.lost++;
  }
  return counts;
}

@Injectable()
export class SheetOrdersService {
  private readonly summaryRowsCache = new Map<string, { expiresAt: number; promise: Promise<SummaryRow[]> }>();
  private readonly events$ = new Subject<{
    type: 'sheet-orders-changed';
    orderId: string;
    employeeId: string;
    paymentId?: string;
    broadcastAll?: boolean;
    timestamp: string;
  }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly employeesService?: EmployeesService,
    @Optional() private readonly shiftsService?: ShiftsService,
  ) {}

  private emitChange(orderId: string, employeeId: string, paymentId?: string, broadcastAll = false) {
    this.summaryRowsCache.clear();
    this.events$.next({
      type: 'sheet-orders-changed',
      orderId,
      employeeId,
      paymentId,
      broadcastAll,
      timestamp: new Date().toISOString(),
    });
  }

  private getSummaryRows(where: Record<string, unknown>) {
    const key = JSON.stringify(where);
    const cached = this.summaryRowsCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;
    if (cached) this.summaryRowsCache.delete(key);
    const promise = this.prisma.sheetOrder.findMany({ where, select: SUMMARY_SELECT });
    if (this.summaryRowsCache.size >= 25) this.summaryRowsCache.delete(this.summaryRowsCache.keys().next().value!);
    this.summaryRowsCache.set(key, { expiresAt: Date.now() + 10_000, promise });
    void promise.then(undefined, () => this.summaryRowsCache.delete(key));
    return promise;
  }

  streamEvents(auth: AuthenticatedContext): Observable<MessageEvent> {
    const expiresAtDate = auth.expiresAt ? new Date(auth.expiresAt) : new Date(Date.now() + 7 * 24 * 3600_000);
    const msUntilExpiry = Math.max(1000, expiresAtDate.getTime() - Date.now());
    const revoked$ = this.employeesService
      ? this.employeesService.revokedSessions$.pipe(filter((sid) => sid === auth.sessionId))
      : new Subject<string>();
    const stop$ = new Subject<void>();
    const subExp = timer(msUntilExpiry).subscribe(() => stop$.next());
    const subRev = revoked$.subscribe(() => stop$.next());

    return new Observable<MessageEvent>((observer) => {
      const shiftStream$ = this.shiftsService
        ? this.shiftsService.shiftEvents$.pipe(
            map((s) => ({
              type: 'shift-changed',
              orderId: '',
              employeeId: s.employeeId,
              broadcastAll: false,
              timestamp: new Date().toISOString(),
            })),
          )
        : new Subject<any>();

      const evSub = merge(this.events$, shiftStream$)
        .pipe(
          filter(
            (ev) =>
              ev.broadcastAll === true ||
              auth.role !== EmployeeRole.EMPLOYEE ||
              ev.employeeId === auth.employeeId,
          ),
          map((ev) => ({ data: ev }) as MessageEvent),
          takeUntil(stop$),
        )
        .subscribe(observer);
      return () => {
        evSub.unsubscribe();
        subExp.unsubscribe();
        subRev.unsubscribe();
        stop$.complete();
      };
    });
  }

  async listLostPayments(
    _auth: AuthenticatedContext,
    query: {
      employeeId?: string;
      merchantId?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    },
  ): Promise<LostPaymentsResponseDto> {
    const orderWhere: Record<string, unknown> = {};
    if (query.employeeId) {
      orderWhere.employeeId = query.employeeId;
    }

    const where: any = {
      status: SheetPaymentStatus.LOST,
      sheetOrder: orderWhere,
    };

    if (query.merchantId) {
      where.merchantId = query.merchantId;
    }

    if (query.dateFrom || query.dateTo) {
      const settings = await this.prisma.systemSettings.findFirst();
      const tz = settings?.timezone || 'Europe/Moscow';
      const createdAtFilter: { gte?: Date; lte?: Date } = {};
      if (query.dateFrom) {
        createdAtFilter.gte = parseCalendarDateBoundary(query.dateFrom, false, tz);
      }
      if (query.dateTo) {
        createdAtFilter.lte = parseCalendarDateBoundary(query.dateTo, true, tz);
      }
      where.AND = [{ OR: [{ lostAt: createdAtFilter }, { lostAt: null, createdAt: createdAtFilter }] }];
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      const numQ = Number(q);
      where.OR = [
        { merchantName: { contains: q, mode: 'insensitive' } },
        { bankName: { contains: q, mode: 'insensitive' } },
        { comment: { contains: q, mode: 'insensitive' } },
        { requisite: { contains: q, mode: 'insensitive' } },
        { recipientFullName: { contains: q, mode: 'insensitive' } },
        { recipientPhone: { contains: q, mode: 'insensitive' } },
        {
          phoneId: null, recipientFullName: null, recipientPhone: null, clientRequestId: null,
          sheetOrder: { OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
            { bankName: { contains: q, mode: 'insensitive' } },
          ] },
        },
        { platformOrderId: { contains: q, mode: 'insensitive' } },
        {
          sheetOrder: {
            OR: [
              ...(Number.isInteger(numQ) && numQ > 0 ? [{ orderNumber: numQ }, { dailyNumber: numQ }] : []),
              { externalId: { contains: q, mode: 'insensitive' } },
              { telegram: { contains: q, mode: 'insensitive' } },
              { telegramId: { contains: q, mode: 'insensitive' } },
              { employee: { displayName: { contains: q, mode: 'insensitive' } } },
            ],
          },
        },
      ];
    }

    const rows = await this.prisma.sheetPayment.findMany({
      where,
      include: {
        bank: { select: { name: true } },
        merchant: { select: { name: true } },
        sheetOrder: {
          select: {
            id: true,
            orderNumber: true,
            dailyNumber: true,
            externalId: true,
            dailyDate: true,
            employeeId: true,
            shiftId: true,
            shiftPeriod: true,
            telegram: true,
            telegramId: true,
            fullName: true,
            phone: true,
            bankId: true,
            bankName: true,
            phones: {
              select: { id: true, phone: true, fullName: true, bankId: true, bankName: true, requisite: true },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            },
            employee: { select: { displayName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rubValues: string[] = [];
    const usdtValues: string[] = [];

    const items: LostPaymentItemDto[] = rows.map((p: any) => {
      const rubStr = p.rubAmount.toString();
      const usdtStr = p.usdtAmount.toString();
      rubValues.push(rubStr);
      usdtValues.push(usdtStr);
      const recipient = paymentRecipient(p, p.sheetOrder);

      return {
        id: p.id,
        sheetOrderId: p.sheetOrderId,
        ...recipient,
        orderNumber: p.sheetOrder.orderNumber,
        dailyNumber: p.sheetOrder.dailyNumber,
        lostAt: p.lostAt?.toISOString(),
        externalId: p.sheetOrder.externalId ?? null,
        dailyDate: p.sheetOrder.dailyDate,
        employeeId: p.sheetOrder.employeeId,
        employeeName: p.sheetOrder.employee?.displayName ?? '—',
        shiftId: p.sheetOrder.shiftId ?? null,
        shiftPeriod: p.sheetOrder.shiftPeriod as any,
        rubAmount: rubStr,
        usdtAmount: usdtStr,
        rate: p.rate.toString(),
        merchantId: p.merchantId ?? null,
        merchantName: p.merchantName ?? p.merchant?.name ?? null,
        bankId: p.bankId ?? null,
        bankName: p.bankName ?? p.bank?.name ?? null,
        requisite: p.requisite ?? recipient.recipientPhone,
        platformOrderId: p.platformOrderId ?? null,
        telegram: p.sheetOrder.telegram ?? null,
        telegramId: p.sheetOrder.telegramId ?? null,
        fullName: recipient.recipientFullName,
        phone: recipient.recipientPhone,
        comment: p.comment ?? null,
        status: p.status as any,
        createdAt: p.createdAt.toISOString(),
      };
    });

    return {
      items,
      summary: {
        totalCount: items.length,
        totalRub: sumScaled(rubValues, 2),
        totalUsdt: sumScaled(usdtValues, 4),
      },
    };
  }

  async updateLostCase(
    auth: AuthenticatedContext,
    paymentId: string,
    body: z.infer<typeof lostCaseUpdateSchema>,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.sheetPayment.findUnique({
        where: { id: paymentId },
        include: { sheetOrder: { select: { id: true, employeeId: true } } },
      });
      if (!payment) throw new NotFoundException('Кейс потеряшки не найден');
      if (payment.status !== SheetPaymentStatus.LOST) {
        throw new BadRequestException('Платёж уже не является потеряшкой');
      }
      const changed = await tx.sheetPayment.updateMany({
        where: { id: paymentId, status: 'LOST' },
        data: {
          ...(body.platformOrderId !== undefined
            ? { platformOrderId: body.platformOrderId?.trim() || null }
            : {}),
          ...(body.comment !== undefined ? { comment: body.comment?.trim() || null } : {}),
        },
      });
      if (!changed.count) throw new ConflictException('Потеряшка уже закрыта');
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'LOST_PAYMENT_CASE_UPDATED',
        entityType: 'SheetPayment',
        entityId: paymentId,
        previousData: {
          platformOrderId: payment.platformOrderId,
          comment: payment.comment,
        },
        newData: {
          platformOrderId:
            body.platformOrderId !== undefined
              ? body.platformOrderId?.trim() || null
              : payment.platformOrderId,
          comment: body.comment !== undefined ? body.comment?.trim() || null : payment.comment,
        },
      });
      return payment.sheetOrder;
    });
    this.emitChange(updated.id, updated.employeeId, paymentId, true);
    return { updated: true };
  }

  async closeLostPayment(
    auth: AuthenticatedContext,
    paymentId: string,
    closingComment?: string | null,
  ) {
    const cleanClosingComment = closingComment?.trim() || null;
    const result = await this.prisma.$transaction(async (tx) => {
      const isAdmin = auth.role === EmployeeRole.ADMIN || auth.role === EmployeeRole.TECH_ADMIN;
      const shift = isAdmin
        ? null
        : await tx.shift.findFirst({
            where: {
              employeeId: auth.employeeId,
              status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] },
            },
            select: { id: true },
          });
      if (!isAdmin && !shift) {
        throw new BadRequestException('Чтобы закрыть потеряшку, сначала начните рабочую смену');
      }
      const payment = await tx.sheetPayment.findUnique({
        where: { id: paymentId },
        include: { sheetOrder: { select: { id: true, orderNumber: true, employeeId: true } } },
      });
      if (!payment) throw new NotFoundException('Платёж не найден');
      const changed = await tx.sheetPayment.updateMany({
        where: { id: paymentId, status: SheetPaymentStatus.LOST },
        data: { status: SheetPaymentStatus.PAID, lostAt: null },
      });
      if (changed.count !== 1) throw new ConflictException('Потеряшка уже закрыта');
      await tx.lostPaymentClosure.create({
        data: {
          paymentId,
          orderId: payment.sheetOrder.id,
          orderNumber: payment.sheetOrder.orderNumber,
          closedById: auth.employeeId,
          closedByName: auth.employeeName,
          shiftId: shift?.id ?? null,
          rubAmount: payment.rubAmount,
          usdtAmount: payment.usdtAmount,
          platformOrderId: payment.platformOrderId ?? null,
          closingComment: cleanClosingComment,
        },
      });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        shiftId: shift?.id ?? null,
        action: 'LOST_PAYMENT_CLOSED',
        entityType: 'SheetPayment',
        entityId: paymentId,
        newData: { closingComment: cleanClosingComment },
      });
      return payment.sheetOrder;
    });
    this.emitChange(result.id, result.employeeId, paymentId, true);
    return { closed: true };
  }

  async listLostClosures(page = 1, pageSize = 50) {
    const [total, rows] = await Promise.all([
      this.prisma.lostPaymentClosure.count(),
      this.prisma.lostPaymentClosure.findMany({ orderBy: [{ closedAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return {
      items: rows.map((r) => ({ ...r, rubAmount: r.rubAmount.toString(), usdtAmount: r.usdtAmount.toString(), closedAt: r.closedAt.toISOString() })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  private async getTodayDateStr(): Promise<string> {
    const settings = await this.prisma.systemSettings.findFirst();
    const tz = settings?.timezone || 'Europe/Moscow';
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  }

  private async resolveBank(bankId?: string | null, bankName?: string | null, db: Prisma.TransactionClient = this.prisma) {
    if (!bankId) return { bankId: null, bankName: bankName ?? null };
    const bank = await db.orderBankConfig.findUnique({ where: { id: bankId } });
    if (!bank) throw new BadRequestException('Указанный банк не найден');
    const isOther = bank.name === 'Другое' || bank.name === 'Другой';
    const resolvedName = isOther ? (bankName ?? bank.name) : bank.name;
    return { bankId: bank.id, bankName: resolvedName };
  }

  private async resolveAccount(accountId?: string | null, accountName?: string | null) {
    if (!accountId) return { accountId: null, accountName: accountName ?? null };
    const acc = await this.prisma.orderAccountConfig.findUnique({ where: { id: accountId } });
    if (!acc) throw new BadRequestException('Указанный аккаунт не найден');
    return { accountId: acc.id, accountName: acc.name };
  }

  async list(
    auth: AuthenticatedContext,
    query: {
      shiftId?: string;
      employeeId?: string;
      categoryId?: string;
      sourceId?: string;
      statusId?: string;
      accountId?: string;
      search?: string;
      sortBy?: string;
      sortDir?: string;
      page?: string;
      pageSize?: string;
      onlyLost?: string;
      quick?: string;
      shiftPeriod?: string;
      dailyDate?: string;
      excludeSelf?: string;
    },
  ) {
    const where: any = {};

    if (auth.role === EmployeeRole.EMPLOYEE) {
      where.employeeId = auth.employeeId;
    } else if (query.employeeId) {
      where.employeeId = query.employeeId;
    } else if (auth.role === EmployeeRole.TEAM_LEAD && query.excludeSelf === 'true') {
      where.employeeId = { not: auth.employeeId };
    }

    let noActiveShift = false;
    if (query.shiftId === 'current') {
      const targetEmp = auth.role === EmployeeRole.EMPLOYEE ? auth.employeeId : query.employeeId ?? auth.employeeId;
      const activeShift = await this.prisma.shift.findFirst({
        where: {
          employeeId: targetEmp,
          status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] },
        },
        orderBy: { startedAt: 'desc' },
      });
      if (activeShift) {
        where.shiftId = activeShift.id;
      } else {
        noActiveShift = true;
        where.id = '00000000-0000-0000-0000-000000000000';
      }
    } else if (query.shiftId && query.shiftId !== 'all') {
      where.shiftId = query.shiftId;
    }

    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.sourceId) where.sourceId = query.sourceId;
    if (query.statusId) where.statusId = query.statusId;
    if (query.accountId) where.accountId = query.accountId;
    if (
      query.shiftPeriod &&
      Object.values(SheetShiftPeriod).includes(query.shiftPeriod as SheetShiftPeriod)
    ) {
      where.shiftPeriod = query.shiftPeriod as SheetShiftPeriod;
    }
    if (query.dailyDate) where.dailyDate = query.dailyDate;

    if (query.search?.trim()) {
      const q = query.search.trim();
      const numQ = Number(q);
      const numeric = Number.isInteger(numQ) && numQ > 0 && numQ <= 2147483647;
      const manager = auth.role !== EmployeeRole.EMPLOYEE;
      const exact = manager && /^VH-\d{1,10}$/i.test(q) ? Number(q.slice(3)) : null;
      where.OR = exact !== null ? [{ internalId: exact <= 2147483647 ? exact : -1 }] : [
        ...(numeric ? [{ orderNumber: numQ }, { dailyNumber: numQ }] : []),
        ...(numeric && manager ? [{ internalId: numQ }] : []),
        { externalId: { contains: q, mode: 'insensitive' } },
        { accountName: { contains: q, mode: 'insensitive' } },
        { telegram: { contains: q, mode: 'insensitive' } },
        { telegramId: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { fullName: { contains: q, mode: 'insensitive' } },
        { bankName: { contains: q, mode: 'insensitive' } },
        { employee: { displayName: { contains: q, mode: 'insensitive' } } },
        { phones: { some: { phone: { contains: q, mode: 'insensitive' } } } },
        { phones: { some: { fullName: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const allowedSort = ['orderNumber', 'dailyNumber', 'updatedAt', 'rubAmount', 'createdAt'];
    const sortBy = allowedSort.includes(query.sortBy ?? '') ? (query.sortBy as string) : 'orderNumber';
    const sortDir = query.sortDir === 'desc' ? 'desc' : 'asc';

    const requestedPage = Number(query.page);
    const requestedPageSize = Number(query.pageSize);
    const paginated = Number.isInteger(requestedPage) && requestedPage > 0;
    const page = paginated ? requestedPage : 1;
    const pageSize = paginated && Number.isInteger(requestedPageSize) && requestedPageSize > 0
      ? Math.min(requestedPageSize, 100)
      : 50;
    const quick = query.onlyLost === 'true' ? 'lost' : query.quick;
    const visibleWhere = { ...where };
    if (quick === 'lost') {
      visibleWhere.payments = { some: { status: SheetPaymentStatus.LOST } };
    } else if (quick === 'handover') {
      visibleWhere.AND = [outgoingWhere];
    } else if (quick === 'working' || quick === 'released') {
      const released = { status: { workflowName: { equals: 'Релиз', mode: 'insensitive' } } };
      visibleWhere.AND = [
        { OR: [{ handoverState: null }, { handoverState: { notIn: outgoingStates } }] },
        quick === 'released' ? released : { OR: [
          { statusId: null },
          { status: { workflowName: { not: 'Релиз', mode: 'insensitive' },
            NOT: { workflowName: { contains: 'передача', mode: 'insensitive' } } } },
        ] },
      ];
    }

    const [rows, summaryRows, totalItems, merchantRows] = await Promise.all([
      this.prisma.sheetOrder.findMany({
        where: visibleWhere,
        include: ORDER_INCLUDE,
        orderBy: [{ [sortBy]: sortDir }, { id: 'asc' }],
        ...(paginated ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
      }),
      paginated || quick
        ? this.getSummaryRows(where)
        : Promise.resolve(null),
      paginated
        ? this.prisma.sheetOrder.count({ where: visibleWhere })
        : Promise.resolve(null),
      this.prisma.orderMerchantConfig.findMany({
        select: { id: true, name: true, groupName: true },
      }),
    ]);

    const empNameMap = await this.resolveHandoverEmployeeNames(rows);
    const items = rows.map((r) => mapOrder(r, empNameMap));

    const merchantGroupMap: Record<string, string> = {};
    for (const m of merchantRows) {
      const grp = m.groupName?.trim() || m.name;
      merchantGroupMap[m.id] = grp;
      merchantGroupMap[m.name] = grp;
    }

    const summaryItems = summaryRows
      ? summaryRows.map((row) => ({
          handoverState: row.handoverState,
          rubAmount: row.rubAmount.toString(),
          remainingRub: row.remainingRub.toString(),
          rate: row.rate.toString(),
          paidRub: row.paidRub.toString(),
          usdtAmount: row.usdtAmount.toString(),
          profitRub: row.profitRub.toString(),
          profitUsdt: row.profitUsdt.toString(),
          personalProfitUsdt: row.personalProfitUsdt?.toString() ?? '0.0000',
          statusName: row.status?.workflowName ?? row.status?.name ?? null,
          sourceName: row.source?.name ?? null,
          payments: row.payments.map((payment) => ({
            rubAmount: payment.rubAmount.toString(),
            effectiveUsdt: payment.effectiveUsdt?.toString() ?? '0.0000',
            status: payment.status,
            coefficient: payment.coefficient?.toString() ?? null,
            merchantId: payment.merchantId,
            merchantName: payment.merchantName ?? payment.merchant?.name ?? null,
          })),
        }))
      : items;

    return {
      items,
      totalItems: totalItems ?? items.length,
      page,
      pageSize,
      noActiveShift,
      quickCounts: orderQuickCounts(summaryItems),
      summary: aggregateVhodAnalytics(summaryItems, merchantGroupMap),
    };
  }

  async getById(auth: AuthenticatedContext, id: string): Promise<SheetOrderDto> {
    const row = await this.prisma.sheetOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
    if (!row || (auth.role === EmployeeRole.EMPLOYEE && row.employeeId !== auth.employeeId)) {
      throw new NotFoundException('Заявка не найдена');
    }
    const names = await this.resolveHandoverEmployeeNames([row]);
    return mapOrder(row, names);
  }

  private async resolveCategoryProfit(categoryId?: string | null): Promise<{
    profitPercent: string | null;
    warning: string | null;
  }> {
    if (!categoryId) return { profitPercent: null, warning: null };
    const cat = await this.prisma.orderCategory.findUnique({ where: { id: categoryId } });
    if (!cat) throw new BadRequestException('Указанная категория не найдена');
    if (cat.profitPercent === null) {
      return {
        profitPercent: null,
        warning: `Для категории «${cat.name}» не задан процент прибыли — расчёт прибыли пропущен.`,
      };
    }
    return { profitPercent: cat.profitPercent.toString(), warning: null };
  }

  // Не даём завершению смены и записи новой строки пройти одновременно.
  private async lockReceivingShift(tx: Prisma.TransactionClient, id: string, employeeId: string) {
    const [shift] = await tx.$queryRaw<Array<{ status: ShiftStatus }>>`
      SELECT status::text AS status FROM shifts
      WHERE id = ${id}::uuid AND employee_id = ${employeeId}::uuid FOR UPDATE
    `;
    if (!shift || (shift.status !== ShiftStatus.WORKING && shift.status !== ShiftStatus.ON_BREAK)) {
      throw new ConflictException('Смена уже завершена. Начните новую смену.');
    }
  }

  async create(auth: AuthenticatedContext, body: z.infer<typeof createSheetOrderSchema>) {
    if (auth.role === EmployeeRole.ADMIN) {
      throw new ForbiddenException('Администратор не может создавать заявки');
    }

    const employeeId =
      auth.role === EmployeeRole.EMPLOYEE ? auth.employeeId : (body.employeeId ?? auth.employeeId);

    let shiftId = body.shiftId ?? null;
    let shiftStartedAt: Date | null = null;
    let shiftRowPeriod: SheetShiftPeriod | null = null;
    if (!shiftId) {
      const activeShift = await this.prisma.shift.findFirst({
        where: { employeeId, status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] } },
        orderBy: { startedAt: 'desc' },
      });
      shiftId = activeShift?.id ?? null;
      shiftStartedAt = activeShift?.startedAt ?? null;
      shiftRowPeriod = activeShift?.shiftPeriod ?? null;
    } else {
      const shiftRow = await this.prisma.shift.findUnique({
        where: { id: shiftId },
        select: { id: true, employeeId: true, status: true, startedAt: true, shiftPeriod: true },
      });
      if (!shiftRow) {
        throw new BadRequestException('Указанная смена не найдена');
      }
      if (shiftRow.employeeId !== employeeId) {
        throw new ForbiddenException('Нельзя привязать заявку к чужой смене');
      }
      if (auth.role === EmployeeRole.EMPLOYEE && shiftRow.status === ShiftStatus.FINISHED) {
        throw new ForbiddenException('Смена уже завершена. Начните новую смену для создания заявок.');
      }
      shiftStartedAt = shiftRow.startedAt;
      shiftRowPeriod = shiftRow.shiftPeriod ?? null;
    }
    if ((auth.role === EmployeeRole.EMPLOYEE || auth.role === EmployeeRole.TEAM_LEAD) && !shiftId) {
      throw new ForbiddenException('Сначала начните рабочую смену.');
    }
    const shiftPeriod = (shiftRowPeriod ?? body.shiftPeriod ?? getShiftPeriodFromDate(shiftStartedAt ?? new Date())) as SheetShiftPeriod;

    const [{ profitPercent, warning }, acc, bank, dailyDate, statusObj, sourceObj] = await Promise.all([
      this.resolveCategoryProfit(body.categoryId),
      this.resolveAccount(body.accountId, body.accountName),
      this.resolveBank(body.bankId, body.bankName),
      this.getTodayDateStr(),
      body.statusId
        ? this.prisma.orderStatusConfig.findUnique({ where: { id: body.statusId } })
        : (this.prisma.orderStatusConfig?.findFirst?.({
            where: { isActive: true, workflowName: { equals: 'Нерелиз', mode: 'insensitive' } },
            orderBy: { sortOrder: 'asc' },
          }) ?? Promise.resolve(null)),
      body.sourceId
        ? this.prisma.orderSourceConfig.findUnique({ where: { id: body.sourceId } })
        : (this.prisma.orderSourceConfig?.findFirst?.({
            where: { isActive: true, name: { equals: 'Постоянник', mode: 'insensitive' } },
            orderBy: { sortOrder: 'asc' },
          }) ?? Promise.resolve(null)),
    ]);

    if ((statusObj?.workflowName ?? statusObj?.name)?.trim().toLowerCase() === 'релиз') {
      throw new BadRequestException('Сначала создайте заявку и внесите чек');
    }
    const rate = body.rate ?? '0.0000';
    const totals = calculateSheetOrderVhod({
      rubAmount: body.rubAmount,
      rate,
      paidRub: '0',
      paymentsEffectiveUsdt: '0',
      statusName: statusObj?.workflowName ?? statusObj?.name ?? null,
      personalProfitPercent: sourceObj?.personalProfitPercent?.toString() ?? '20',
    });

    const created = await this.prisma.$transaction(async (tx) => {
      if (shiftId) await this.lockReceivingShift(tx, shiftId, employeeId);
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          'SELECT pg_advisory_xact_lock(hashtext($1))',
          `${employeeId}:${shiftId ?? dailyDate}`,
        );
      }
      const maxRow = await tx.sheetOrder.aggregate({
        where: shiftId ? { shiftId } : { dailyDate, employeeId },
        _max: { dailyNumber: true },
      });
      const dailyNumber = (maxRow._max.dailyNumber ?? 0) + 1;

      return tx.sheetOrder.create({
        data: {
          dailyDate,
          dailyNumber,
          externalId: body.externalId ?? null,
          employeeId,
          shiftId,
          shiftPeriod,
          categoryId: body.categoryId ?? null,
          sourceId: sourceObj?.id ?? body.sourceId ?? null,
          statusId: statusObj?.id ?? body.statusId ?? null,
          accountId: acc.accountId,
          accountName: acc.accountName,
          telegram: body.telegram ?? null,
          telegramId: body.telegramId ?? null,
          phone: body.phone ?? null,
          fullName: body.fullName ?? null,
          bankId: bank.bankId,
          bankName: bank.bankName,
          rate,
          rubAmount: body.rubAmount,
          usdtAmount: totals.usdtAmount,
          paidRub: '0.00',
          remainingRub: totals.remainingRub,
          appliedProfitPercent: profitPercent,
          appliedPersonalProfitPercent: sourceObj?.personalProfitPercent?.toString() ?? null,
          profitRub: totals.profitRub,
          profitUsdt: totals.profitUsdt,
          personalProfitUsdt: totals.personalProfitUsdt,
          comment: body.comment ?? null,
          ...(body.phone
            ? {
                phones: {
                  create: [
                    {
                      phone: body.phone,
                      fullName: body.fullName ?? null,
                      bankId: bank.bankId,
                      bankName: bank.bankName,
                      sortOrder: 0,
                    },
                  ],
                },
              }
            : {}),
        },
        include: ORDER_INCLUDE,
      });
    });

    await this.audit.log(this.prisma, {
      employeeId: auth.employeeId,
      action: 'SHEET_ORDER_CREATED',
      entityType: 'SheetOrder',
      entityId: created.id,
      newData: { orderNumber: created.orderNumber, dailyNumber: created.dailyNumber, rubAmount: body.rubAmount },
    });

    this.emitChange(created.id, created.employeeId);
    return { order: mapOrder(created), warning };
  }

  private assertOrderEditable(auth: AuthenticatedContext, order: { employeeId: string; handoverState?: string | null; shift?: { status: ShiftStatus } | null }) {
    if (order.handoverState === 'TRANSFERRED') throw new ConflictException('Остаток уже передан другому сотруднику. Заявка доступна только для просмотра.');
    if (auth.role === EmployeeRole.EMPLOYEE) {
      if (order.employeeId !== auth.employeeId) {
        throw new ForbiddenException('Можно редактировать только свои заявки');
      }
      if (!order.shift || (order.shift.status !== ShiftStatus.WORKING && order.shift.status !== ShiftStatus.ON_BREAK)) {
        throw new ForbiddenException('Редактировать заявки можно только в активной смене. Начните новую смену.');
      }
    }
  }

  private async lockRecipients(tx: Prisma.TransactionClient, orderId: string, auth: AuthenticatedContext) {
    await tx.$queryRaw`SELECT id FROM sheet_orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = await tx.sheetOrder.findUnique({
      where: { id: orderId },
      include: { shift: { select: { status: true } }, phones: ORDER_INCLUDE.phones },
    });
    if (!order) throw new NotFoundException('Заявка не найдена');
    this.assertOrderEditable(auth, order);
    return order;
  }

  async update(auth: AuthenticatedContext, id: string, body: z.infer<typeof updateSheetOrderSchema>) {
    const existing = await this.prisma.sheetOrder.findUnique({
      where: { id },
      include: {
        shift: { select: { status: true } },
        payments: true,
      },
    });
    if (!existing) throw new NotFoundException('Заявка не найдена');
    this.assertOrderEditable(auth, existing);
    if (body.statusId === null) throw new BadRequestException('Выберите статус заявки');

    const isShiftChanging = body.shiftPeriod !== undefined && body.shiftPeriod !== existing.shiftPeriod;
    const merchantPayments = (existing.payments ?? []).filter((p: any) => p.merchantId);
    if (isShiftChanging && merchantPayments.length > 0 && body.recalculateShiftCoefficients === undefined) {
      throw new BadRequestException(
        'У заявки уже есть платежи с площадками. Укажите, сохранить исторические коэффициенты или пересчитать их по новой смене.',
      );
    }

    const nextCategoryId = body.categoryId !== undefined ? body.categoryId : existing.categoryId;
    const nextRate = body.rate ?? existing.rate.toString();
    const nextRub = body.rubAmount ?? existing.rubAmount.toString();
    const { profitPercent, warning } = await this.resolveCategoryProfit(nextCategoryId);

    // Обновляем снимок личной прибыли ТОЛЬКО если явно изменили источник заявки
    let nextAppliedPersonalPercent: string | null | undefined = undefined;
    if (body.sourceId !== undefined && body.sourceId !== existing.sourceId) {
      if (body.sourceId) {
        const src = await this.prisma.orderSourceConfig.findUnique({ where: { id: body.sourceId } });
        if (!src) throw new BadRequestException('Указанный источник не найден');
        nextAppliedPersonalPercent = src.personalProfitPercent.toString();
      } else {
        nextAppliedPersonalPercent = null;
      }
    }

    const accUpdate =
      body.accountId !== undefined
        ? await this.resolveAccount(body.accountId, body.accountName)
        : body.accountName !== undefined
          ? { accountId: existing.accountId, accountName: body.accountName }
          : null;

    const bankUpdate =
      body.bankId !== undefined
        ? await this.resolveBank(body.bankId, body.bankName)
        : body.bankName !== undefined
          ? { bankId: existing.bankId, bankName: body.bankName }
          : null;

    // Автоматически отправляем заявку в «Передачки», если статус переведён в «Передача заявки»
    let handoverPatch: Record<string, unknown> | null = null;
    let broadcastHandover = false;
    if (body.statusId !== undefined && body.statusId !== existing.statusId) {
      const nextStatusObj = body.statusId
        ? await this.prisma.orderStatusConfig.findUnique({ where: { id: body.statusId } })
        : null;
      const isHandoverStatus = (nextStatusObj?.workflowName ?? nextStatusObj?.name ?? '').toLowerCase().includes('передача');
      if (isHandoverStatus && existing.handoverState !== 'ASSIGNED') {
        handoverPatch = {
          handoverState: 'OPEN',
          handoverFromEmployeeId: existing.employeeId,
          handoverFromShiftId: existing.shiftId,
          handoverTargetEmployeeId: null,
          handoverAssignedById: null,
          handoverInitiatedAt: new Date(),
          handoverClaimedAt: null,
          handoverInitialRemainingRub: existing.remainingRub,
          handoverInitialPaidRub: existing.paidRub,
        };
        broadcastHandover = true;
      } else if (!isHandoverStatus && (existing.handoverState === 'OPEN' || existing.handoverState === 'ASSIGNED')) {
        handoverPatch = {
          handoverState: null,
          handoverTargetEmployeeId: null,
        };
        broadcastHandover = true;
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (auth.role === EmployeeRole.EMPLOYEE && existing.shiftId) await this.lockReceivingShift(tx, existing.shiftId, auth.employeeId);
      if (body.statusId !== undefined && body.statusId !== existing.statusId) {
        const [current] = await tx.$queryRaw<Array<{ state: string | null; status: string | null }>>`
          SELECT handover_state AS state, status_id AS status FROM sheet_orders WHERE id = ${id}::uuid FOR UPDATE
        `;
        if (!current || current.state !== existing.handoverState || current.status !== existing.statusId) {
          throw new ConflictException('Заявка уже изменилась. Обновите таблицу.');
        }
      }
      // Поля основной строки и первого номера описывают одного получателя.
      if (body.phone !== undefined || body.fullName !== undefined || bankUpdate !== null) {
        const current = await this.lockRecipients(tx, id, auth);
        const firstPhone = current.phones[0];
        if (firstPhone) {
          if (body.phone !== undefined && !body.phone) {
            await tx.sheetOrderPhone.delete({ where: { id: firstPhone.id } });
          } else {
            await tx.sheetOrderPhone.update({
              where: { id: firstPhone.id },
              data: {
                ...(body.phone !== undefined && body.phone ? { phone: body.phone } : {}),
                ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
                ...(bankUpdate ? { bankId: bankUpdate.bankId, bankName: bankUpdate.bankName } : {}),
              },
            });
          }
        } else if (body.phone) {
          await tx.sheetOrderPhone.create({
            data: {
              sheetOrderId: id,
              phone: body.phone,
              fullName: body.fullName !== undefined ? body.fullName : current.fullName,
              bankId: bankUpdate ? bankUpdate.bankId : current.bankId,
              bankName: bankUpdate ? bankUpdate.bankName : current.bankName,
              sortOrder: 0,
            },
          });
        }
      }

      if (isShiftChanging && body.recalculateShiftCoefficients === true && merchantPayments.length > 0) {
        const nextPeriod = body.shiftPeriod as SheetShiftPeriod;
        for (const p of merchantPayments) {
          if (!p.merchantId) continue;
          const m = await tx.orderMerchantConfig.findUnique({ where: { id: p.merchantId } });
          if (!m) continue;
          const newCoef = resolveMerchantCoefficientForShift(
            {
              coefficient: m.coefficient.toString(),
              nightCoefficient: m.nightCoefficient ? m.nightCoefficient.toString() : null,
              morningCoefficient: m.morningCoefficient ? m.morningCoefficient.toString() : null,
              eveningCoefficient: m.eveningCoefficient ? m.eveningCoefficient.toString() : null,
            },
            nextPeriod,
          );
          const newEff = calculateSheetPaymentEffectiveUsdt(p.usdtAmount.toString(), newCoef);
          await tx.sheetPayment.update({
            where: { id: p.id },
            data: { coefficient: newCoef, effectiveUsdt: newEff },
          });
        }
      }

      await tx.sheetOrder.update({
        where: { id },
        data: {
          ...(body.externalId !== undefined ? { externalId: body.externalId } : {}),
          ...(body.shiftPeriod !== undefined ? { shiftPeriod: body.shiftPeriod as SheetShiftPeriod } : {}),
          ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
          ...(body.sourceId !== undefined ? { sourceId: body.sourceId } : {}),
          ...(nextAppliedPersonalPercent !== undefined
            ? { appliedPersonalProfitPercent: nextAppliedPersonalPercent }
            : {}),
          ...(body.statusId !== undefined ? { statusId: body.statusId } : {}),
          ...(handoverPatch ?? {}),
          ...(accUpdate ? { accountId: accUpdate.accountId, accountName: accUpdate.accountName } : {}),
          ...(body.telegram !== undefined ? { telegram: body.telegram } : {}),
          ...(body.telegramId !== undefined ? { telegramId: body.telegramId } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
          ...(bankUpdate ? { bankId: bankUpdate.bankId, bankName: bankUpdate.bankName } : {}),
          ...(body.comment !== undefined ? { comment: body.comment } : {}),
          ...(body.rate !== undefined ? { rate: nextRate } : {}),
          ...(body.rubAmount !== undefined ? { rubAmount: nextRub } : {}),
          appliedProfitPercent: profitPercent,
        },
      });
      if (body.phone !== undefined && !body.phone) await this.syncPrimaryPhoneTx(tx, id);
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'SHEET_ORDER_UPDATED',
        entityType: 'SheetOrder',
        entityId: id,
        previousData: {
          rubAmount: existing.rubAmount.toString(),
          rate: existing.rate.toString(),
          shiftPeriod: existing.shiftPeriod,
          statusId: existing.statusId,
          sourceId: existing.sourceId,
        },
        newData: {
          rubAmount: nextRub,
          rate: nextRate,
          shiftPeriod: body.shiftPeriod ?? existing.shiftPeriod,
          recalculateShiftCoefficients: body.recalculateShiftCoefficients ?? null,
          confirmation: body.confirmation ?? null,
          statusId: body.statusId ?? existing.statusId,
          sourceId: body.sourceId ?? existing.sourceId,
        },
      });
      return this.recalculateOrderPaymentsTx(tx, id, { patch: body, statusChanged: body.statusId !== undefined && body.statusId !== existing.statusId });
    });

    this.emitChange(updated.id, updated.employeeId, undefined, broadcastHandover);
    return { order: mapOrder(updated), warning };
  }

  async remove(auth: AuthenticatedContext, id: string) {
    const owner = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM sheet_orders WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.sheetOrder.findUnique({
        where: { id }, include: { shift: { select: { status: true } }, phones: true, payments: true },
      });
      if (!row) throw new NotFoundException('Заявка не найдена');
      this.assertOrderEditable(auth, row);
      const { shift: _shift, ...payload } = row;
      await tx.deletedSheetItem.create({ data: {
        kind: 'ORDER', internalId: row.internalId, employeeId: row.employeeId, shiftId: row.shiftId, orderId: id,
        orderNumber: row.orderNumber, amount: row.rubAmount, payload: JSON.parse(JSON.stringify(payload)),
      } });
      await tx.sheetOrder.delete({ where: { id } });
      await this.audit.log(tx, {
        employeeId: auth.employeeId, action: 'SHEET_ORDER_DELETED', entityType: 'SheetOrder',
        entityId: id, previousData: { orderNumber: row.orderNumber, rubAmount: row.rubAmount.toString() },
      });
      return row.employeeId;
    });
    this.emitChange(id, owner, undefined, true);
    return { deleted: true };
  }

  private async syncPrimaryPhoneTx(tx: Prisma.TransactionClient, orderId: string, primaryChanged = true) {
    if (!primaryChanged) return tx.sheetOrder.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
    const first = await tx.sheetOrderPhone.findFirst({
      where: { sheetOrderId: orderId },
      include: { bank: { select: { name: true } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return tx.sheetOrder.update({
      where: { id: orderId },
      data: first
        ? {
            phone: first.phone,
            fullName: first.fullName ?? null,
            bankId: first.bankId ?? null,
            bankName: first.bankName ?? first.bank?.name ?? null,
          }
        : { phone: null, fullName: null, bankId: null, bankName: null },
      include: ORDER_INCLUDE,
    });
  }

  async addPhone(auth: AuthenticatedContext, orderId: string, body: z.infer<typeof phoneCreateSchema>) {
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const order = await this.lockRecipients(tx, orderId, auth);
      const first = !order.phones.length;
      const bank = first && body.bankId === undefined && body.bankName === undefined
        ? { bankId: order.bankId, bankName: order.bankName }
        : await this.resolveBank(body.bankId, body.bankName, tx);
      await tx.sheetOrderPhone.create({
        data: {
          sheetOrderId: orderId,
          phone: body.phone,
          fullName: body.fullName !== undefined ? body.fullName : first ? order.fullName : null,
          bankId: bank.bankId,
          bankName: bank.bankName,
          requisite: body.requisite ?? null,
          comment: body.comment ?? null,
          sortOrder: (order.phones.at(-1)?.sortOrder ?? -1) + 1,
        },
      });
      return this.syncPrimaryPhoneTx(tx, orderId, first);
    });

    this.emitChange(orderId, updatedOrder.employeeId);
    return { order: mapOrder(updatedOrder) };
  }

  async updatePhone(
    auth: AuthenticatedContext,
    orderId: string,
    phoneId: string,
    body: z.infer<typeof phoneUpdateSchema>,
  ) {
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const order = await this.lockRecipients(tx, orderId, auth);
      const existingPhone = order.phones.find(ph => ph.id === phoneId);
      if (!existingPhone) throw new NotFoundException('Номер не найден');
      const bankUpdate =
        body.bankId !== undefined
          ? await this.resolveBank(body.bankId, body.bankName, tx)
          : body.bankName !== undefined
            ? { bankId: existingPhone.bankId, bankName: body.bankName }
            : null;
      await tx.sheetOrderPhone.update({
        where: { id: phoneId },
        data: {
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          fullName: body.fullName !== undefined ? body.fullName : phoneFullName(order, existingPhone),
          ...(bankUpdate ? { bankId: bankUpdate.bankId, bankName: bankUpdate.bankName } : {}),
          ...(body.requisite !== undefined ? { requisite: body.requisite } : {}),
          ...(body.comment !== undefined ? { comment: body.comment } : {}),
        },
      });
      return this.syncPrimaryPhoneTx(tx, orderId, order.phones[0]?.id === phoneId);
    });

    this.emitChange(orderId, updatedOrder.employeeId);
    return { order: mapOrder(updatedOrder) };
  }

  async deletePhone(auth: AuthenticatedContext, orderId: string, phoneId: string) {
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const order = await this.lockRecipients(tx, orderId, auth);
      if (!order.phones.some(ph => ph.id === phoneId)) throw new NotFoundException('Номер не найден');
      const primary = order.phones[0]?.id === phoneId;
      await tx.sheetOrderPhone.delete({ where: { id: phoneId } });
      return this.syncPrimaryPhoneTx(tx, orderId, primary);
    });

    this.emitChange(orderId, updatedOrder.employeeId);
    return { order: mapOrder(updatedOrder) };
  }

  private calculateOrderPayments(
    order: Prisma.SheetOrderGetPayload<{ include: { source: true; payments: true } }>,
    statusName: string | null,
  ) {
    // Статус «Потеряшка» (LOST) — визуальная отметка, платёж участвует во всех расчётах так же, как PAID.
    // Сохранённые доллары платежа не зависят от последующих изменений курса заявки.
    // Если у платежа не задана площадка/коэффициент (coefficient === null), effectiveUsdt = 0 (без подстановки 1.0).
    const effectiveUsdtList: string[] = [];
    const paidRubList: string[] = [];
    for (const p of order.payments) {
      const hasCoef = p.coefficient !== null && p.coefficient !== undefined;
      effectiveUsdtList.push(hasCoef ? (p.effectiveUsdt?.toString() ?? '0.0000') : '0.0000');

      paidRubList.push(p.rubAmount.toString());
    }

    const totalPaidRub = sumScaled(paidRubList, 2);
    const totalEffectiveUsdt = sumScaled(effectiveUsdtList, 4);

    // Используем исторический снимок appliedPersonalProfitPercent, а не текущий справочник
    const personalPercent =
      order.appliedPersonalProfitPercent !== null && order.appliedPersonalProfitPercent !== undefined
        ? order.appliedPersonalProfitPercent.toString()
        : (order.source?.personalProfitPercent?.toString() ?? '20');

    const vhod = calculateSheetOrderVhod({
      rubAmount: order.rubAmount.toString(),
      rate: order.rate.toString(),
      paidRub: totalPaidRub,
      paymentsEffectiveUsdt: totalEffectiveUsdt,
      statusName,
      personalProfitPercent: personalPercent,
    });
    return { ...vhod, paidRub: totalPaidRub };
  }

  private async recalculateOrderPaymentsTx(tx: any, orderId: string, edit?: {
    patch: z.infer<typeof updateSheetOrderSchema>;
    statusChanged: boolean;
  }, financialChange = true) {
    const order = await tx.sheetOrder.findUnique({
      where: { id: orderId },
      include: { status: true, source: true, payments: true },
    });
    if (!order) throw new NotFoundException('Заявка не найдена');

    if (order.handoverState === 'TRANSFERRED') throw new ConflictException('Остаток уже передан другому сотруднику.');

    // У отправителя остаток не становится прибылью даже при последующей смене статуса.
    const outgoing = ['OPEN', 'ASSIGNED'].includes(order.handoverState);
    const statusName = order.status?.workflowName ?? order.status?.name ??
      (order.handoverState === 'CLAIMED' ? 'Нерелиз' : null);
    const totals = this.calculateOrderPayments(order, outgoing ? 'Передача заявки' : statusName);
    if (outgoing) requireTransferBalance(totals.remainingRub);
    if (edit?.patch.rate !== undefined) {
      for (const payment of order.payments) {
        checkReceipt(payment.rubAmount.toString(), payment.usdtAmount.toString(), order.rate.toString(), edit.patch.confirmation, true);
      }
    }
    if (!outgoing && statusName?.trim().toLowerCase() === 'релиз') {
      if (edit?.statusChanged) {
        if (Number(order.rubAmount) <= 0 || Number(order.rate) <= 0 || !order.payments.length) {
          throw new BadRequestException('Для релиза нужны сумма заявки, курс и хотя бы один чек.');
        }
        if (order.payments.some((p: any) => !p.merchantId || p.coefficient == null || Number(p.usdtAmount) <= 0 || Number(p.rubAmount) <= 0)) {
          throw new BadRequestException('Проверьте суммы и площадку каждого чека.');
        }
        checkRelease(totals.remainingRub, edit.patch.confirmation);
      } else if (edit ? edit.patch.rate !== undefined || edit.patch.rubAmount !== undefined || edit.patch.shiftPeriod !== undefined : financialChange) {
        throw new ConflictException('Перед изменением расчёта верните заявку в «Нерелиз».');
      }
    }
    return tx.sheetOrder.update({
      where: { id: orderId },
      data: totals,
      include: ORDER_INCLUDE,
    });
  }

  async addPayment(auth: AuthenticatedContext, orderId: string, body: z.infer<typeof paymentCreateSchema>) {
    const order = await this.prisma.sheetOrder.findUnique({
      where: { id: orderId },
      include: { shift: { select: { status: true } } },
    });
    if (!order) throw new NotFoundException('Заявка не найдена');
    this.assertOrderEditable(auth, order);

    checkReceipt(body.rubAmount, body.usdtAmount, order.rate.toString(), body.confirmation);
    let rate = body.rate ?? order.rate.toString();
    const merchantId = body.merchantId;
    if (!merchantId) throw new BadRequestException('Выберите площадку');
    const m = await this.prisma.orderMerchantConfig.findUnique({ where: { id: merchantId } });
    if (!m || m.isActive === false) throw new BadRequestException('Выберите действующую площадку');
    const merchantName = m.name;
    const coefficient = resolveMerchantCoefficientForShift({
      coefficient: m.coefficient.toString(),
      nightCoefficient: m.nightCoefficient?.toString(),
      morningCoefficient: m.morningCoefficient?.toString(),
      eveningCoefficient: m.eveningCoefficient?.toString(),
    }, order.shiftPeriod);
    if (!body.rate && m.defaultRate) rate = m.defaultRate.toString();
    const paymentUsdt = sumScaled([body.usdtAmount], 4);
    const effectiveUsdt = calculateSheetPaymentEffectiveUsdt(paymentUsdt, coefficient);

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      if (auth.role === EmployeeRole.EMPLOYEE && order.shiftId) await this.lockReceivingShift(tx, order.shiftId, auth.employeeId);
      const current = await this.lockRecipients(tx, orderId, auth);
      if (body.clientRequestId) {
        const previous = await tx.sheetPayment.findUnique({
          where: { sheetOrderId_clientRequestId: { sheetOrderId: orderId, clientRequestId: body.clientRequestId } },
        });
        if (previous) {
          if (!new Prisma.Decimal(previous.rubAmount).eq(body.rubAmount) ||
              !new Prisma.Decimal(previous.usdtAmount).eq(paymentUsdt) ||
              previous.merchantId !== merchantId || (body.phoneId && previous.phoneId !== body.phoneId) ||
              previous.status !== (body.status ?? SheetPaymentStatus.PAID) ||
              previous.platformOrderId !== (body.platformOrderId ?? null) || previous.comment !== (body.comment ?? null)) {
            throw new ConflictException('Этот запрос уже создал другой чек. Сверьте платежи заявки.');
          }
          return tx.sheetOrder.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
        }
      }
      if (!body.phoneId && current.phones.length > 1) {
        throw new BadRequestException('Выберите реквизит для чека');
      }
      const phone = body.phoneId ? current.phones.find(ph => ph.id === body.phoneId) : current.phones[0];
      if (body.phoneId && !phone) throw new BadRequestException('Реквизит не найден в этой заявке. Выберите его заново.');
      const bank = phone
        ? { bankId: phone.bankId, bankName: phone.bankName ?? phone.bank?.name ?? null }
        : body.bankId !== undefined
          ? await this.resolveBank(body.bankId, body.bankName, tx)
          : { bankId: current.bankId, bankName: body.bankName ?? current.bankName ?? null };
      const createdPay = await tx.sheetPayment.create({
        data: {
          sheetOrderId: orderId,
          clientRequestId: body.clientRequestId ?? null,
          phoneId: phone?.id ?? null,
          recipientPhone: phone ? phone.phone : current.phone ?? null,
          recipientFullName: phone ? phoneFullName(current, phone) : current.fullName ?? null,
          rubAmount: body.rubAmount,
          rate,
          usdtAmount: paymentUsdt,
          isAutoUsdt: false,
          lostAt: body.status === 'LOST' ? new Date() : null,
          status: (body.status as SheetPaymentStatus | undefined) ?? SheetPaymentStatus.PAID,
          coefficient,
          effectiveUsdt,
          merchantId,
          merchantName,
          bankId: bank.bankId,
          bankName: bank.bankName,
          requisite: phone ? phone.requisite || phone.phone : body.requisite ?? current.phone ?? null,
          platformOrderId: body.platformOrderId ?? null,
          comment: body.comment ?? null,
        },
      });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'SHEET_PAYMENT_ADDED',
        entityType: 'SheetPayment',
        entityId: createdPay.id,
        newData: {
          sheetOrderId: orderId,
          rubAmount: body.rubAmount,
          usdtAmount: paymentUsdt,
          merchantName,
          coefficient,
          status: (body.status as SheetPaymentStatus | undefined) ?? SheetPaymentStatus.PAID,
        },
      });
      return this.recalculateOrderPaymentsTx(tx, orderId);
    });

    this.emitChange(orderId, updatedOrder.employeeId, undefined, body.status === 'LOST');
    return { order: mapOrder(updatedOrder) };
  }

  async updatePayment(
    auth: AuthenticatedContext,
    orderId: string,
    paymentId: string,
    body: z.infer<typeof paymentUpdateSchema>,
  ) {
    const order = await this.prisma.sheetOrder.findUnique({
      where: { id: orderId },
      include: { shift: { select: { status: true } } },
    });
    if (!order) throw new NotFoundException('Заявка не найдена');
    this.assertOrderEditable(auth, order);

    const payment = await this.prisma.sheetPayment.findFirst({
      where: { id: paymentId, sheetOrderId: orderId },
    });
    if (!payment) throw new NotFoundException('Платёж не найден');


    const nextRub = body.rubAmount ?? payment.rubAmount.toString();
    const nextRate = body.rate ?? payment.rate.toString();
    let merchantId = payment.merchantId;
    let merchantName = payment.merchantName;
    let coefficient: string | null =
      payment.coefficient !== null && payment.coefficient !== undefined ? payment.coefficient.toString() : null;
    if (body.merchantId !== undefined) {
      const m = await this.prisma.orderMerchantConfig.findUnique({ where: { id: body.merchantId } });
      if (!m || m.isActive === false) throw new BadRequestException('Выберите действующую площадку');
      merchantId = m.id;
      merchantName = m.name;
      coefficient = resolveMerchantCoefficientForShift({
        coefficient: m.coefficient.toString(),
        nightCoefficient: m.nightCoefficient?.toString(),
        morningCoefficient: m.morningCoefficient?.toString(),
        eveningCoefficient: m.eveningCoefficient?.toString(),
      }, order.shiftPeriod);
    }
    const nextUsdt = body.usdtAmount ?? payment.usdtAmount.toString();
    const financialChange = body.rubAmount !== undefined || body.usdtAmount !== undefined || body.merchantId !== undefined || body.rate !== undefined;
    if (financialChange) {
      if (!merchantId || coefficient === null) throw new BadRequestException('Сначала выберите площадку');
      checkReceipt(nextRub, nextUsdt, order.rate.toString(), body.confirmation);
    }
    const effectiveUsdt =
      coefficient !== null ? calculateSheetPaymentEffectiveUsdt(nextUsdt, coefficient) : '0.0000';
    const bankUpdate =
      body.bankId !== undefined
        ? await this.resolveBank(body.bankId, body.bankName)
        : body.bankName !== undefined
          ? { bankId: payment.bankId, bankName: body.bankName }
          : null;

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      if (auth.role === EmployeeRole.EMPLOYEE && order.shiftId) await this.lockReceivingShift(tx, order.shiftId, auth.employeeId);
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe('SELECT id FROM sheet_orders WHERE id = $1::uuid FOR UPDATE', orderId);
      }
      if (body.status !== undefined) {
        const transition = await tx.sheetPayment.updateMany({
          where: { id: paymentId, status: payment.status },
          data: { status: body.status, ...(body.status === payment.status ? {} : { lostAt: body.status === 'LOST' ? new Date() : null }) },
        });
        if (transition.count !== 1) throw new ConflictException('Статус платежа уже изменился. Обновите заявку.');
      }
      if (payment.status === SheetPaymentStatus.LOST && body.status === SheetPaymentStatus.PAID) {
        const isAdmin = auth.role === EmployeeRole.ADMIN || auth.role === EmployeeRole.TECH_ADMIN;
        const shift = isAdmin ? null : await tx.shift.findFirst({ where: { employeeId: auth.employeeId, status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] } }, select: { id: true } });
        if (!isAdmin && !shift) throw new BadRequestException('Для закрытия потеряшки нужна активная смена');
        await tx.lostPaymentClosure.create({
          data: {
            paymentId,
            orderId,
            orderNumber: order.orderNumber,
            closedById: auth.employeeId,
            closedByName: auth.employeeName,
            shiftId: shift?.id ?? null,
            rubAmount: nextRub,
            usdtAmount: nextUsdt,
            platformOrderId:
              body.platformOrderId !== undefined ? body.platformOrderId : payment.platformOrderId,
          },
        });
      }
      await tx.sheetPayment.update({
        where: { id: paymentId },
        data: {
          rubAmount: nextRub,
          rate: nextRate,
          usdtAmount: nextUsdt,
          isAutoUsdt: false,

          coefficient,
          effectiveUsdt,
          merchantId,
          merchantName,
          ...(bankUpdate ? { bankId: bankUpdate.bankId, bankName: bankUpdate.bankName } : {}),
          ...(body.requisite !== undefined ? { requisite: body.requisite } : {}),
          ...(body.platformOrderId !== undefined
            ? { platformOrderId: body.platformOrderId }
            : {}),
          ...(body.comment !== undefined ? { comment: body.comment } : {}),
        },
      });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'SHEET_PAYMENT_UPDATED',
        entityType: 'SheetPayment',
        entityId: paymentId,
        previousData: {
          rubAmount: payment.rubAmount.toString(),
          usdtAmount: payment.usdtAmount.toString(),
          merchantName: payment.merchantName,
          coefficient: payment.coefficient?.toString() ?? null,
          status: payment.status,
        },
        newData: {
          rubAmount: nextRub,
          usdtAmount: nextUsdt,
          merchantName,
          coefficient,
          status: body.status ?? payment.status,
        },
      });
      return this.recalculateOrderPaymentsTx(tx, orderId, undefined, financialChange);
    });

    this.emitChange(orderId, updatedOrder.employeeId, paymentId, body.status !== undefined);
    return { order: mapOrder(updatedOrder) };
  }

  async deletePayment(auth: AuthenticatedContext, orderId: string, paymentId: string) {
    const order = await this.prisma.sheetOrder.findUnique({
      where: { id: orderId },
      include: { shift: { select: { status: true } } },
    });
    if (!order) throw new NotFoundException('Заявка не найдена');
    this.assertOrderEditable(auth, order);

    const payment = await this.prisma.sheetPayment.findFirst({
      where: { id: paymentId, sheetOrderId: orderId },
    });
    if (!payment) throw new NotFoundException('Платёж не найден');

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      if (auth.role === EmployeeRole.EMPLOYEE && order.shiftId) await this.lockReceivingShift(tx, order.shiftId, auth.employeeId);
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe('SELECT id FROM sheet_orders WHERE id = $1::uuid FOR UPDATE', orderId);
      }
      const deleted = await tx.sheetPayment.delete({ where: { id: paymentId } });
      await tx.deletedSheetItem.create({ data: {
        kind: 'PAYMENT', employeeId: order.employeeId, shiftId: order.shiftId, orderId,
        orderNumber: order.orderNumber, amount: deleted.rubAmount, payload: JSON.parse(JSON.stringify(deleted)),
      } });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'SHEET_PAYMENT_DELETED',
        entityType: 'SheetPayment',
        entityId: paymentId,
        previousData: {
          sheetOrderId: orderId,
          rubAmount: payment.rubAmount.toString(),
          usdtAmount: payment.usdtAmount.toString(),
          merchantName: payment.merchantName,
          status: payment.status,
        },
      });
      return this.recalculateOrderPaymentsTx(tx, orderId);
    });

    this.emitChange(orderId, updatedOrder.employeeId, paymentId, true);
    return { order: mapOrder(updatedOrder) };
  }

  private async resolveHandoverEmployeeNames(rows: any[]): Promise<Map<string, string>> {
    const ids = new Set<string>();
    for (const r of rows) {
      if (r.handoverFromEmployeeId) ids.add(r.handoverFromEmployeeId);
      if (r.handoverTargetEmployeeId) ids.add(r.handoverTargetEmployeeId);
    }
    if (ids.size === 0) return new Map();
    const emps = await this.prisma.employee.findMany({
      where: { id: { in: Array.from(ids) } },
      select: { id: true, displayName: true },
    });
    return new Map(emps.map((e) => [e.id, e.displayName]));
  }

  async trash(auth: AuthenticatedContext) {
    const personal = auth.role === EmployeeRole.EMPLOYEE;
    const shift = personal ? await this.prisma.shift.findFirst({
      where: { employeeId: auth.employeeId, status: { in: ['WORKING', 'ON_BREAK'] } },
    }) : null;
    if (personal && !shift) return [];
    const items = await this.prisma.deletedSheetItem.findMany({
      where: shift ? { employeeId: auth.employeeId, shiftId: shift.id } : {},
      select: { id: true, kind: true, amount: true, orderNumber: true, employeeId: true, deletedAt: true },
      orderBy: { deletedAt: 'desc' },
    });
    const owners = await this.prisma.employee.findMany({
      where: { id: { in: [...new Set(items.map(x => x.employeeId))] } }, select: { id: true, displayName: true },
    });
    const names = new Map(owners.map(e => [e.id, e.displayName]));
    return items.map(x => ({ ...x, employeeName: names.get(x.employeeId) }));
  }

  async restore(auth: AuthenticatedContext, id: string) {
    const item = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM deleted_sheet_items WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.deletedSheetItem.findUnique({ where: { id } });
      if (!row) throw new ConflictException('Эта запись уже восстановлена');
      if (auth.role === EmployeeRole.EMPLOYEE) {
        if (row.employeeId !== auth.employeeId || !row.shiftId) throw new ForbiddenException('Можно восстановить только свои записи в активной смене');
        await this.lockReceivingShift(tx, row.shiftId, auth.employeeId);
      }
      if (row.kind === 'ORDER') {
        const { phones, payments, ...order } = row.payload as unknown as Prisma.SheetOrderUncheckedCreateInput & {
          phones: Prisma.SheetOrderPhoneCreateManyInput[]; payments: Prisma.SheetPaymentCreateManyInput[];
        };
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${row.employeeId + ':' + (row.shiftId ?? order.dailyDate)}))`;
        const scope = row.shiftId ? { shiftId: row.shiftId } : { employeeId: row.employeeId, dailyDate: order.dailyDate };
        if (await tx.sheetOrder.findFirst({ where: { ...scope, dailyNumber: order.dailyNumber } })) {
          const max = await tx.sheetOrder.aggregate({ where: scope, _max: { dailyNumber: true } });
          order.dailyNumber = (max._max.dailyNumber ?? 0) + 1;
        }
        await tx.sheetOrder.create({ data: order });
        if (phones.length) await tx.sheetOrderPhone.createMany({ data: phones });
        if (payments.length) await tx.sheetPayment.createMany({ data: payments });
      } else {
        await tx.$queryRaw`SELECT id FROM sheet_orders WHERE id = ${row.orderId}::uuid FOR UPDATE`;
        const parent = await tx.sheetOrder.findUnique({ where: { id: row.orderId } });
        if (!parent) throw new ConflictException('Сначала восстановите саму заявку');
        if (parent.handoverState === 'TRANSFERRED') throw new ConflictException('Остаток уже передан. Сначала сверьте сумму с получателем.');
        await tx.sheetPayment.create({ data: row.payload as unknown as Prisma.SheetPaymentUncheckedCreateInput });
        await this.recalculateOrderPaymentsTx(tx, row.orderId);
      }
      await tx.deletedSheetItem.delete({ where: { id } });
      await this.audit.log(tx, {
        employeeId: auth.employeeId, action: row.kind === 'ORDER' ? 'SHEET_ORDER_RESTORED' : 'SHEET_PAYMENT_RESTORED',
        entityType: 'SheetOrder', entityId: row.orderId, newData: { orderNumber: row.orderNumber },
      });
      return row;
    });
    this.emitChange(item.orderId, item.employeeId, undefined, true);
    return { restored: true };
  }

  private async assertNewRecipient(
    tx: Prisma.TransactionClient,
    order: { employeeId: string; internalId: number },
    targetId: string,
  ) {
    if (order.employeeId === targetId) {
      throw new ConflictException('Нельзя забрать свою передачку. Чтобы отменить передачу, верните статус «Нерелиз».');
    }
    const where = { internalId: order.internalId, employeeId: targetId };
    const previous = await tx.sheetOrder.findFirst({ where, select: { id: true } })
      ?? await tx.deletedSheetItem.findFirst({ where: { ...where, kind: 'ORDER' }, select: { id: true } });
    if (previous) throw new ConflictException(`Заявка VH-${order.internalId} уже была у этого сотрудника. Выберите другого получателя.`);
  }

  async listHandovers(auth: AuthenticatedContext, includeClaimed = false) {
    const isManager = (auth.role === EmployeeRole.ADMIN || auth.role === EmployeeRole.TECH_ADMIN) || auth.role === EmployeeRole.TEAM_LEAD;
    const states = includeClaimed && isManager ? ['OPEN', 'ASSIGNED', 'CLAIMED'] : ['OPEN', 'ASSIGNED'];

    const baseOr = [
      { handoverState: { in: states } },
      {
        handoverState: null,
        status: { workflowName: { contains: 'передача', mode: 'insensitive' } },
      },
    ];

    const where: any = isManager
      ? { OR: baseOr }
      : {
          AND: [
            { OR: baseOr },
            {
              OR: [
                { handoverState: 'OPEN' },
                { handoverState: null, status: { workflowName: { contains: 'передача', mode: 'insensitive' } } },
                { handoverState: 'ASSIGNED', handoverTargetEmployeeId: auth.employeeId },
                { handoverFromEmployeeId: auth.employeeId },
              ],
            },
          ],
        };

    const rows = await this.prisma.sheetOrder.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: [{ handoverInitiatedAt: 'desc' }, { updatedAt: 'desc' }],
    });

    const internalIds = [...new Set(rows.map(r => r.internalId))];
    const owners = new Map<number, Set<string>>();
    const scope = { internalId: { in: internalIds }, ...(!isManager ? { employeeId: auth.employeeId } : {}) };
    const select = { internalId: true, employeeId: true } as const;
    const [empNameMap, live, deleted] = await Promise.all([
      this.resolveHandoverEmployeeNames(rows),
      rows.length ? this.prisma.sheetOrder.findMany({ where: scope, select }) : [],
      rows.length ? this.prisma.deletedSheetItem.findMany({ where: { ...scope, kind: 'ORDER' }, select }) : [],
    ]);
    for (const owner of [...live, ...deleted]) {
      if (owner.internalId === null) continue;
      if (!owners.has(owner.internalId)) owners.set(owner.internalId, new Set());
      owners.get(owner.internalId)!.add(owner.employeeId);
    }
    return {
      items: rows.map(r => ({
        ...mapOrder(r, empNameMap),
        alreadyHandled: owners.get(r.internalId)?.has(auth.employeeId) ?? false,
        ...(isManager ? { previousEmployeeIds: [...(owners.get(r.internalId) ?? [])] } : {}),
      })),
      totalCount: rows.length,
    };
  }

  async initiateHandover(
    auth: AuthenticatedContext,
    orderId: string,
    body: z.infer<typeof handoverInitiateSchema>,
  ) {
    if (body.targetEmployeeId) {
      const target = await this.prisma.employee.findUnique({ where: { id: body.targetEmployeeId } });
      if (!target || !target.isActive) throw new BadRequestException('Указанный сотрудник-получатель не найден');
      if (target.role === EmployeeRole.ADMIN || target.role === EmployeeRole.TECH_ADMIN)
        throw new BadRequestException('Администратору нельзя назначить передачку');
    }

    const handoverStatus = await this.prisma.orderStatusConfig.findFirst({
      where: { workflowName: { contains: 'передача', mode: 'insensitive' }, isActive: true },
    });

    const nextState = body.targetEmployeeId ? 'ASSIGNED' : 'OPEN';
    const updated = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe('SELECT id FROM sheet_orders WHERE id = $1::uuid FOR UPDATE', orderId);
      }
      const order = await tx.sheetOrder.findUnique({
        where: { id: orderId },
        include: { shift: { select: { status: true } }, source: true, payments: true },
      });
      if (!order) throw new NotFoundException('Заявка не найдена');
      this.assertOrderEditable(auth, order);
      if (body.targetEmployeeId) await this.assertNewRecipient(tx, order, body.targetEmployeeId);
      const totals = this.calculateOrderPayments(order, 'Передача заявки');
      requireTransferBalance(totals.remainingRub);
      const res = await tx.sheetOrder.update({
        where: { id: orderId },
        data: {
          ...totals,
          handoverState: nextState,
          handoverFromEmployeeId: order.employeeId,
          handoverFromShiftId: order.shiftId,
          handoverTargetEmployeeId: body.targetEmployeeId ?? null,
          handoverAssignedById: body.targetEmployeeId ? auth.employeeId : null,
          handoverInitiatedAt: new Date(),
          handoverClaimedAt: null,
          handoverComment: body.comment ?? null,
          handoverInitialRemainingRub: totals.remainingRub,
          handoverInitialPaidRub: totals.paidRub,
          ...(handoverStatus ? { statusId: handoverStatus.id } : {}),
        },
        include: ORDER_INCLUDE,
      });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'SHEET_ORDER_HANDOVER_INITIATED',
        entityType: 'SheetOrder',
        entityId: orderId,
        newData: {
          handoverState: nextState,
          fromEmployeeId: order.employeeId,
          fromShiftId: order.shiftId,
          targetEmployeeId: body.targetEmployeeId ?? null,
          comment: body.comment ?? null,
        },
      });
      return res;
    });

    const empNameMap = await this.resolveHandoverEmployeeNames([updated]);
    this.emitChange(orderId, updated.employeeId, undefined, true);
    return { order: mapOrder(updated, empNameMap) };
  }

  async assignHandover(
    auth: AuthenticatedContext,
    orderId: string,
    body: z.infer<typeof handoverAssignSchema>,
  ) {
    if ((auth.role !== EmployeeRole.ADMIN && auth.role !== EmployeeRole.TECH_ADMIN) && auth.role !== EmployeeRole.TEAM_LEAD) {
      throw new ForbiddenException('Назначать получателя передачи может только тимлид или администратор');
    }
    const target = await this.prisma.employee.findUnique({ where: { id: body.targetEmployeeId } });
    if (!target || !target.isActive) throw new BadRequestException('Указанный сотрудник-получатель не найден');
    if (target.role === EmployeeRole.ADMIN || target.role === EmployeeRole.TECH_ADMIN)
      throw new BadRequestException('Администратору нельзя назначить передачку');

    const handoverStatus = await this.prisma.orderStatusConfig.findFirst({
      where: { workflowName: { contains: 'передача', mode: 'insensitive' }, isActive: true },
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe('SELECT id FROM sheet_orders WHERE id = $1::uuid FOR UPDATE', orderId);
      }
      const order = await tx.sheetOrder.findUnique({
        where: { id: orderId },
        include: { source: true, payments: true },
      });
      if (!order) throw new NotFoundException('Заявка не найдена');

      if (order.handoverState === 'TRANSFERRED') throw new ConflictException('Остаток уже передан');
      await this.assertNewRecipient(tx, order, body.targetEmployeeId);
      const totals = this.calculateOrderPayments(order, 'Передача заявки');
      requireTransferBalance(totals.remainingRub);
      const res = await tx.sheetOrder.update({
        where: { id: orderId },
        data: {
          ...totals,
          handoverState: 'ASSIGNED',
          handoverFromEmployeeId: order.employeeId,
          handoverFromShiftId: order.shiftId,
          handoverTargetEmployeeId: body.targetEmployeeId,
          handoverAssignedById: auth.employeeId,
          handoverInitiatedAt: order.handoverInitiatedAt ?? new Date(),
          handoverClaimedAt: null,
          handoverInitialRemainingRub: order.handoverState === 'CLAIMED'
            ? totals.remainingRub : (order.handoverInitialRemainingRub ?? totals.remainingRub),
          handoverInitialPaidRub: order.handoverState === 'CLAIMED'
            ? totals.paidRub : (order.handoverInitialPaidRub ?? totals.paidRub),
          ...(body.comment !== undefined ? { handoverComment: body.comment } : {}),
          ...(handoverStatus ? { statusId: handoverStatus.id } : {}),
        },
        include: ORDER_INCLUDE,
      });
      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        action: 'SHEET_ORDER_HANDOVER_ASSIGNED',
        entityType: 'SheetOrder',
        entityId: orderId,
        newData: {
          targetEmployeeId: body.targetEmployeeId,
          fromEmployeeId: res.handoverFromEmployeeId,
          comment: res.handoverComment,
        },
      });
      return res;
    });

    const empNameMap = await this.resolveHandoverEmployeeNames([updated]);
    this.emitChange(orderId, updated.employeeId, undefined, true);
    return { order: mapOrder(updated, empNameMap) };
  }

  async claimHandover(auth: AuthenticatedContext, orderId: string) {
    if (auth.role === EmployeeRole.ADMIN || auth.role === EmployeeRole.TECH_ADMIN)
      throw new ForbiddenException('Администратор может только назначить получателя передачи');
    const activeShift = await this.prisma.shift.findFirst({
      where: {
        employeeId: auth.employeeId,
        status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] },
      },
      orderBy: { startedAt: 'desc' },
    });
    if (!activeShift) {
      throw new BadRequestException(
        'У вас нет активной смены. Сначала начните смену.',
      );
    }

    // Сразу после получения передачки ставим статус «Нерелиз»
    const [claimedStatus, dailyDate] = await Promise.all([
      this.prisma.orderStatusConfig.findFirst({
        where: { workflowName: { equals: 'Нерелиз', mode: 'insensitive' }, isActive: true },
      }),
      this.getTodayDateStr(),
    ]);

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockReceivingShift(tx, activeShift.id, auth.employeeId);
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe('SELECT id FROM sheet_orders WHERE id = $1::uuid FOR UPDATE', orderId);
      }
      const order = await tx.sheetOrder.findUnique({
        where: { id: orderId },
        include: {
          status: { select: { workflowName: true, name: true } },
          source: true,
          payments: true,
          phones: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        },
      });
      if (!order) throw new NotFoundException('Заявка не найдена');

      const isLegacyHandoverStatus =
        order.handoverState === null && (order.status?.workflowName ?? order.status?.name ?? '').toLowerCase().includes('передача');
      if (order.handoverState !== 'OPEN' && order.handoverState !== 'ASSIGNED' && !isLegacyHandoverStatus) {
        throw new ConflictException('Эту заявку уже забрал другой сотрудник или она не ожидает передачи');
      }
      if (
        order.handoverState === 'ASSIGNED' &&
        auth.role === EmployeeRole.EMPLOYEE &&
        order.handoverTargetEmployeeId !== auth.employeeId
      ) {
        throw new ForbiddenException('Эта заявка назначена другому сотруднику');
      }

      await this.assertNewRecipient(tx, order, auth.employeeId);

      // Оставляем исходную заявку и все её чеки у передавшего сотрудника,
      // а получателю создаём новую заявку на оставшуюся сумму (остаток).
      const senderTotals = this.calculateOrderPayments(order, 'Передача заявки');
      const transferRub = senderTotals.remainingRub;
      requireTransferBalance(transferRub);
      const rate = order.rate?.toString() ?? '0.0000';
      const totals = calculateSheetOrderVhod({
        rubAmount: transferRub,
        rate,
        paidRub: '0',
        paymentsEffectiveUsdt: '0',
        statusName: 'Нерелиз',
        personalProfitPercent: order.appliedPersonalProfitPercent?.toString() ?? '20',
      });

      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          'SELECT pg_advisory_xact_lock(hashtext($1))',
          `${auth.employeeId}:${activeShift.id}`,
        );
      }
      const maxRow = await tx.sheetOrder.aggregate({
        where: { shiftId: activeShift.id },
        _max: { dailyNumber: true },
      });
      const dailyNumber = (maxRow._max.dailyNumber ?? 0) + 1;
      const now = new Date();

      const sourceOrder = await tx.sheetOrder.update({
        where: { id: orderId },
        data: {
          ...senderTotals,
          handoverState: 'TRANSFERRED',
          handoverTargetEmployeeId: auth.employeeId,
          handoverClaimedAt: now,
        },
        select: { id: true, employeeId: true },
      });

      const created = await tx.sheetOrder.create({
        data: {
          dailyDate,
          dailyNumber,
          internalId: order.internalId,
          externalId: order.externalId,
          employeeId: auth.employeeId,
          shiftId: activeShift.id,
          shiftPeriod: activeShift.shiftPeriod ?? order.shiftPeriod,
          categoryId: order.categoryId,
          sourceId: order.sourceId,
          statusId: claimedStatus?.id ?? null,
          accountId: order.accountId,
          accountName: order.accountName,
          telegram: order.telegram,
          telegramId: order.telegramId,
          phone: order.phone,
          fullName: order.fullName,
          bankId: order.bankId,
          bankName: order.bankName,
          rate,
          rubAmount: transferRub,
          usdtAmount: totals.usdtAmount,
          paidRub: '0.00',
          remainingRub: totals.remainingRub,
          appliedProfitPercent: order.appliedProfitPercent,
          appliedPersonalProfitPercent: order.appliedPersonalProfitPercent,
          profitRub: totals.profitRub,
          profitUsdt: totals.profitUsdt,
          personalProfitUsdt: totals.personalProfitUsdt,
          comment: order.comment,
          handoverState: 'CLAIMED',
          handoverFromEmployeeId: order.employeeId,
          handoverFromShiftId: order.shiftId,
          handoverTargetEmployeeId: auth.employeeId,
          handoverAssignedById: order.handoverAssignedById,
          handoverInitiatedAt: order.handoverInitiatedAt ?? now,
          handoverClaimedAt: now,
          handoverComment: order.handoverComment,
          handoverInitialRemainingRub: transferRub,
          handoverInitialPaidRub: senderTotals.paidRub,
          ...(order.phones?.length
            ? {
                phones: {
                  create: order.phones.map((p) => ({
                    phone: p.phone,
                    fullName: p.fullName,
                    bankId: p.bankId,
                    bankName: p.bankName,
                    sortOrder: p.sortOrder,
                  })),
                },
              }
            : {}),
        },
        include: ORDER_INCLUDE,
      });

      await this.audit.log(tx, {
        employeeId: auth.employeeId,
        shiftId: activeShift.id,
        action: 'SHEET_ORDER_HANDOVER_CLAIMED',
        entityType: 'SheetOrder',
        entityId: created.id,
        previousData: {
          sourceOrderId: orderId,
          fromEmployeeId: order.employeeId,
          fromShiftId: order.shiftId,
          originalRubAmount: order.rubAmount.toString(),
          originalPaidRub: senderTotals.paidRub,
        },
        newData: {
          toEmployeeId: auth.employeeId,
          toShiftId: activeShift.id,
          transferredRemainingRub: transferRub,
        },
      });
      return { sourceOrder, created };
    });

    const empNameMap = await this.resolveHandoverEmployeeNames([result.created]);
    this.emitChange(result.sourceOrder.id, result.sourceOrder.employeeId, undefined, true);
    this.emitChange(result.created.id, result.created.employeeId, undefined, true);
    return { order: mapOrder(result.created, empNameMap) };
  }

  async getHandoversReport(query: {
    statusFilter?: 'all' | 'released' | 'unreleased';
    dateFrom?: string;
    dateTo?: string;
  }) {
    const sysSettings = await this.prisma.systemSettings.findFirst();
    const timezone = sysSettings?.timezone || 'Europe/Moscow';

    const where: any = {
      handoverState: 'CLAIMED',
    };

    if (query.dateFrom || query.dateTo) {
      where.handoverClaimedAt = {
        ...(query.dateFrom ? { gte: parseCalendarDateBoundary(query.dateFrom, false, timezone) } : {}),
        ...(query.dateTo ? { lte: parseCalendarDateBoundary(query.dateTo, true, timezone) } : {}),
      };
    }

    if (query.statusFilter === 'released') {
      where.status = { workflowName: { equals: 'Релиз', mode: 'insensitive' } };
    } else if (query.statusFilter === 'unreleased') {
      where.status = { workflowName: { contains: 'нерелиз', mode: 'insensitive' } };
    }

    const rows = await this.prisma.sheetOrder.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: [{ handoverClaimedAt: 'desc' }, { updatedAt: 'desc' }],
    });

    const empNameMap = await this.resolveHandoverEmployeeNames(rows);
    const items = rows.map((r) => mapOrder(r, empNameMap));

    const releasedCount = items.filter((o) => (o.statusWorkflowName ?? o.statusName)?.toLowerCase() === 'релиз').length;
    const unreleasedCount = items.filter((o) => (o.statusWorkflowName ?? o.statusName ?? '').trim().toLowerCase() === 'нерелиз').length;

    return {
      timezone,
      items,
      summary: {
        totalCount: items.length,
        releasedCount,
        unreleasedCount,
        totalInitialRemainingRub: sumScaled(
          items.map((o) => o.handoverInitialRemainingRub ?? o.remainingRub),
          2,
        ),
        totalCurrentRemainingRub: sumScaled(
          items.map((o) => o.remainingRub),
          2,
        ),
        totalProfitUsdt: sumScaled(
          items.map((o) => o.profitUsdt),
          4,
        ),
      },
    };
  }
}

@ApiTags('sheet-orders')
@Controller('sheet-orders')
@UseGuards(SessionGuard, RolesGuard)
export class SheetOrdersController {
  constructor(private readonly service: SheetOrdersService) {}

  @Sse('events')
  events(@CurrentEmployee() auth: AuthenticatedContext): Observable<MessageEvent> {
    return this.service.streamEvents(auth);
  }

  @Get('trash')
  trash(@CurrentEmployee() auth: AuthenticatedContext) { return this.service.trash(auth); }

  @Post('trash/:id/restore')
  restore(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!z.string().uuid().safeParse(id).success) throw new BadRequestException('Некорректный номер записи');
    return this.service.restore(auth, id);
  }

  @Get('handovers')
  listHandovers(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Query('includeClaimed') includeClaimed?: string,
  ) {
    return this.service.listHandovers(auth, includeClaimed === 'true');
  }

  @Roles(EmployeeRole.ADMIN)
  @Get('handovers/report')
  handoversReport(
    @Query('statusFilter') statusFilter?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const validStatus =
      statusFilter === 'released' || statusFilter === 'unreleased' ? statusFilter : 'all';
    return this.service.getHandoversReport({ statusFilter: validStatus, dateFrom, dateTo });
  }

  @Post(':id/handover')
  initiateHandover(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(handoverInitiateSchema)) body: z.infer<typeof handoverInitiateSchema>,
  ) {
    return this.service.initiateHandover(auth, id, body);
  }

  @Roles(EmployeeRole.ADMIN, EmployeeRole.TEAM_LEAD)
  @Post(':id/handover/assign')
  assignHandover(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(handoverAssignSchema)) body: z.infer<typeof handoverAssignSchema>,
  ) {
    return this.service.assignHandover(auth, id, body);
  }

  @Post(':id/handover/claim')
  claimHandover(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.claimHandover(auth, id);
  }

  @Get('lost-payments')
  listLostPayments(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Query('employeeId') employeeId?: string,
    @Query('merchantId') merchantId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
  ) {
    return this.service.listLostPayments(auth, {
      employeeId,
      merchantId,
      dateFrom,
      dateTo,
      search,
    });
  }

  @Get('lost-payments/history')
  lostHistory(@Query('page') page = '1', @Query('pageSize') pageSize = '50') {
    return this.service.listLostClosures(Math.max(1, Number(page) || 1), Math.min(100, Math.max(10, Number(pageSize) || 50)));
  }

  @Patch('lost-payments/:paymentId')
  updateLostCase(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('paymentId') paymentId: string,
    @Body(new ZodValidationPipe(lostCaseUpdateSchema)) body: z.infer<typeof lostCaseUpdateSchema>,
  ) {
    return this.service.updateLostCase(auth, paymentId, body);
  }

  @Post('lost-payments/:paymentId/success')
  closeLost(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('paymentId') paymentId: string,
    @Body(new ZodValidationPipe(lostCaseCloseSchema)) body: z.infer<typeof lostCaseCloseSchema>,
  ) {
    return this.service.closeLostPayment(auth, paymentId, body?.closingComment);
  }

  @Get()
  list(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Query('shiftId') shiftId?: string,
    @Query('employeeId') employeeId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('sourceId') sourceId?: string,
    @Query('statusId') statusId?: string,
    @Query('accountId') accountId?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('onlyLost') onlyLost?: string,
    @Query('quick') quick?: string,
    @Query('shiftPeriod') shiftPeriod?: string,
    @Query('dailyDate') dailyDate?: string,
    @Query('excludeSelf') excludeSelf?: string,
  ) {
    return this.service.list(auth, {
      shiftId,
      employeeId,
      categoryId,
      sourceId,
      statusId,
      accountId,
      search,
      sortBy,
      sortDir,
      page,
      pageSize,
      onlyLost,
      quick,
      shiftPeriod,
      dailyDate,
      excludeSelf,
    });
  }

  @Get(':id')
  getById(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.getById(auth, id);
  }

  @Post()
  create(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body(new ZodValidationPipe(createSheetOrderSchema)) body: z.infer<typeof createSheetOrderSchema>,
  ) {
    return this.service.create(auth, body);
  }

  @Patch(':id')
  update(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSheetOrderSchema)) body: z.infer<typeof updateSheetOrderSchema>,
  ) {
    return this.service.update(auth, id, body);
  }

  @Delete(':id')
  remove(@CurrentEmployee() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.service.remove(auth, id);
  }

  @Post(':id/phones')
  addPhone(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(phoneCreateSchema)) body: z.infer<typeof phoneCreateSchema>,
  ) {
    return this.service.addPhone(auth, id, body);
  }

  @Patch(':id/phones/:phoneId')
  updatePhone(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('phoneId') phoneId: string,
    @Body(new ZodValidationPipe(phoneUpdateSchema)) body: z.infer<typeof phoneUpdateSchema>,
  ) {
    return this.service.updatePhone(auth, id, phoneId, body);
  }

  @Delete(':id/phones/:phoneId')
  deletePhone(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('phoneId') phoneId: string,
  ) {
    return this.service.deletePhone(auth, id, phoneId);
  }

  @Post(':id/payments')
  addPayment(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(paymentCreateSchema)) body: z.infer<typeof paymentCreateSchema>,
  ) {
    return this.service.addPayment(auth, id, body);
  }

  @Patch(':id/payments/:paymentId')
  updatePayment(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body(new ZodValidationPipe(paymentUpdateSchema)) body: z.infer<typeof paymentUpdateSchema>,
  ) {
    return this.service.updatePayment(auth, id, paymentId, body);
  }

  @Delete(':id/payments/:paymentId')
  deletePayment(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
  ) {
    return this.service.deletePayment(auth, id, paymentId);
  }
}

@Module({
  imports: [EmployeesModule, ShiftsModule],
  controllers: [SheetOrdersController, WorkToolsController],
  providers: [SheetOrdersService],
  exports: [SheetOrdersService],
})
export class SheetOrdersModule {}
