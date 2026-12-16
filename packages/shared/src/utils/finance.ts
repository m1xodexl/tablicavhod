import { FeeType } from '../constants/enums';

/**
 * Exact BigInt financial calculator for IN operations (buying USDT for RUB).
 *
 * Scale conventions:
 * - Scale 100 (2 decimals): RUB amounts
 * - Scale 10000 (4 decimals): USDT amounts, exchange rates, percentages
 *
 * Formulas:
 * - usdtAmount = rubAmount / buyRate
 * - spreadRub = sellRate - buyRate
 * - spreadPercent = (sellRate - buyRate) / buyRate * 100
 * - grossProfitRub = usdtAmount * spreadRub
 * - netProfitRub = grossProfitRub - platformFeeRub - merchantFeeRub - additionalExpensesRub
 * - netProfitUsdt = netProfitRub / conversionRate (conversionRate = sellRate || buyRate)
 */

const SCALE_2 = 100n;
const SCALE_4 = 10000n;

export function toScaledInt(value: string | number, decimals: 2 | 4): bigint {
  const str = typeof value === 'number' ? value.toFixed(decimals) : value.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new Error(`Некорректное числовое значение: ${value}`);
  }
  const negative = str.startsWith('-');
  const clean = negative ? str.slice(1) : str;
  const [intPart = '0', decPart = ''] = clean.split('.');
  const scale = decimals === 2 ? SCALE_2 : SCALE_4;
  const kept = decPart.slice(0, decimals).padEnd(decimals, '0');
  const nextDigit = decPart.length > decimals ? decPart.charAt(decimals) : '0';
  let res = BigInt(intPart) * scale + BigInt(kept);
  // Округление half-up при наличии лишних знаков вместо тихого усечения
  if (nextDigit >= '5') {
    res += 1n;
  }
  return negative && res > 0n ? -res : res;
}

export function sumScaled(values: Array<string | number>, decimals: 2 | 4): string {
  let total = 0n;
  for (const v of values) {
    total += toScaledInt(v, decimals);
  }
  return fromScaledInt(total, decimals);
}

/**
 * Преобразует календарную дату YYYY-MM-DD в начало (00:00:00.000) или конец (23:59:59.999)
 * суток в заданном часовом поясе (по умолчанию Europe/Moscow).
 */
export function parseCalendarDateBoundary(
  dateInput: string,
  endOfDay: boolean,
  timeZone = 'Europe/Moscow',
): Date {
  const trimmed = dateInput.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number) as [number, number, number];
    const targetUtcGuess = Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(targetUtcGuess));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const tzYear = get('year');
    const tzMonth = get('month');
    const tzDay = get('day');
    const tzHour = get('hour') === 24 ? 0 : get('hour');
    const tzMin = get('minute');
    const tzSec = get('second');
    const tzAsUtc = Date.UTC(tzYear, tzMonth - 1, tzDay, tzHour, tzMin, tzSec, endOfDay ? 999 : 0);
    const offsetMs = tzAsUtc - targetUtcGuess;
    return new Date(targetUtcGuess - offsetMs);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Некорректная дата: ${dateInput}`);
  }
  return parsed;
}

export function fromScaledInt(val: bigint, decimals: 2 | 4): string {
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const scale = decimals === 2 ? SCALE_2 : SCALE_4;
  const intPart = abs / scale;
  const decPart = (abs % scale).toString().padStart(decimals, '0');
  return `${negative ? '-' : ''}${intPart.toString()}.${decPart}`;
}

function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new Error('Деление на ноль в финансовом расчёте');
  const negative = (numerator < 0n) !== (denominator < 0n);
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const rounded = (absNum + absDen / 2n) / absDen;
  return negative && rounded > 0n ? -rounded : rounded;
}

export function calculateFeeInRub(params: {
  feeType: FeeType;
  feeValue: string | number;
  rubAmount: string | number;
  conversionRate: string | number;
}): string {
  const val4 = toScaledInt(params.feeValue || '0', 4);
  if (val4 < 0n) throw new Error('Комиссия не может быть отрицательной');
  if (params.feeType === FeeType.NONE || val4 === 0n) return '0.00';

  if (params.feeType === FeeType.FIXED_RUB) {
    return fromScaledInt(divRoundHalfUp(val4, 100n), 2);
  }

  if (params.feeType === FeeType.FIXED_USDT) {
    const rate4 = toScaledInt(params.conversionRate, 4);
    if (rate4 <= 0n) throw new Error('Курс конвертации для комиссии USDT должен быть больше нуля');
    // val4 (10^4) * rate4 (10^4) -> 10^8, divide by 10^6 to get scale 10^2 (RUB)
    const rub2 = divRoundHalfUp(val4 * rate4, 1_000_000n);
    return fromScaledInt(rub2, 2);
  }

  // PERCENT_RUB: base is rubAmount
  const rub2 = toScaledInt(params.rubAmount, 2);
  // rub2 (10^2) * val4 (10^4, where 1% = 10000) / (100 * 10^4) = rub2 * val4 / 1_000_000
  const fee2 = divRoundHalfUp(rub2 * val4, 1_000_000n);
  return fromScaledInt(fee2, 2);
}

export interface OperationCalculationInput {
  rubAmount: string | number;
  buyRate: string | number;
  sellRate?: string | number | null;
  platformFeeType: FeeType;
  platformFeeValue: string | number;
  merchantFeeType: FeeType;
  merchantFeeValue: string | number;
  additionalExpensesRub: string | number;
}

export interface OperationCalculationResult {
  usdtAmount: string;
  platformFeeRub: string;
  merchantFeeRub: string;
  additionalExpensesRub: string;
  spreadRub: string;
  spreadPercent: string;
  grossProfitRub: string;
  netProfitRub: string;
  netProfitUsdt: string;
  isPreliminary: boolean;
}

export function calculateOperationFinancials(
  input: OperationCalculationInput,
): OperationCalculationResult {
  const rub2 = toScaledInt(input.rubAmount, 2);
  const buyRate4 = toScaledInt(input.buyRate, 4);
  const expenses2 = toScaledInt(input.additionalExpensesRub || '0', 2);

  if (rub2 <= 0n) throw new Error('Сумма операции RUB должна быть больше нуля');
  if (buyRate4 <= 0n) throw new Error('Курс закупки должен быть больше нуля');
  if (expenses2 < 0n) throw new Error('Дополнительные расходы не могут быть отрицательными');

  // usdtAmount (scale 10^4) = (rub2 * 10^6) / buyRate4
  const usdt4 = divRoundHalfUp(rub2 * 1_000_000n, buyRate4);

  const hasSellRate =
    input.sellRate !== undefined &&
    input.sellRate !== null &&
    String(input.sellRate).trim() !== '' &&
    toScaledInt(input.sellRate, 4) > 0n;

  const sellRate4 = hasSellRate ? toScaledInt(input.sellRate!, 4) : buyRate4;
  const conversionRate = hasSellRate ? input.sellRate! : input.buyRate;

  const platformFeeRub = calculateFeeInRub({
    feeType: input.platformFeeType,
    feeValue: input.platformFeeValue || '0',
    rubAmount: input.rubAmount,
    conversionRate,
  });

  const merchantFeeRub = calculateFeeInRub({
    feeType: input.merchantFeeType,
    feeValue: input.merchantFeeValue || '0',
    rubAmount: input.rubAmount,
    conversionRate,
  });

  const platformFee2 = toScaledInt(platformFeeRub, 2);
  const merchantFee2 = toScaledInt(merchantFeeRub, 2);

  if (!hasSellRate) {
    const totalCosts2 = platformFee2 + merchantFee2 + expenses2;
    const net2 = -totalCosts2;
    const netUsdt4 = divRoundHalfUp(net2 * 1_000_000n, buyRate4);
    return {
      usdtAmount: fromScaledInt(usdt4, 4),
      platformFeeRub,
      merchantFeeRub,
      additionalExpensesRub: fromScaledInt(expenses2, 2),
      spreadRub: '0.0000',
      spreadPercent: '0.0000',
      grossProfitRub: '0.00',
      netProfitRub: fromScaledInt(net2, 2),
      netProfitUsdt: fromScaledInt(netUsdt4, 4),
      isPreliminary: true,
    };
  }

  const spread4 = sellRate4 - buyRate4;
  // spreadPercent (scale 10^4) = (spread4 * 100 * 10^4) / buyRate4
  const spreadPct4 = divRoundHalfUp(spread4 * 1_000_000n, buyRate4);

  // grossProfitRub (scale 10^2) = (usdt4 * spread4) / 10^6
  const gross2 = divRoundHalfUp(usdt4 * spread4, 1_000_000n);
  const net2 = gross2 - platformFee2 - merchantFee2 - expenses2;
  const netUsdt4 = divRoundHalfUp(net2 * 1_000_000n, sellRate4);

  return {
    usdtAmount: fromScaledInt(usdt4, 4),
    platformFeeRub,
    merchantFeeRub,
    additionalExpensesRub: fromScaledInt(expenses2, 2),
    spreadRub: fromScaledInt(spread4, 4),
    spreadPercent: fromScaledInt(spreadPct4, 4),
    grossProfitRub: fromScaledInt(gross2, 2),
    netProfitRub: fromScaledInt(net2, 2),
    netProfitUsdt: fromScaledInt(netUsdt4, 4),
    isPreliminary: false,
  };
}

export interface AggregatedFinancialSummary {
  operationsCount: number;
  totalRub: string;
  totalUsdt: string;
  totalGrossProfitRub: string;
  totalFeesRub: string;
  totalExpensesRub: string;
  totalNetProfitRub: string;
  totalNetProfitUsdt: string;
  weightedBuyRate: string;
  weightedSellRate: string;
  weightedSpreadRub: string;
  weightedSpreadPercent: string;
  netMarginPercent: string;
  avgOperationRub: string;
  avgNetProfitRub: string;
}

export function aggregateOperations(
  items: Array<{
    rubAmount: string;
    usdtAmount: string;
    sellRate: string | null;
    grossProfitRub: string;
    platformFeeRub: string;
    merchantFeeRub: string;
    additionalExpensesRub: string;
    netProfitRub: string;
    netProfitUsdt: string;
  }>,
): AggregatedFinancialSummary {
  if (items.length === 0) {
    return {
      operationsCount: 0,
      totalRub: '0.00',
      totalUsdt: '0.0000',
      totalGrossProfitRub: '0.00',
      totalFeesRub: '0.00',
      totalExpensesRub: '0.00',
      totalNetProfitRub: '0.00',
      totalNetProfitUsdt: '0.0000',
      weightedBuyRate: '0.0000',
      weightedSellRate: '0.0000',
      weightedSpreadRub: '0.0000',
      weightedSpreadPercent: '0.0000',
      netMarginPercent: '0.0000',
      avgOperationRub: '0.00',
      avgNetProfitRub: '0.00',
    };
  }

  let rub2 = 0n;
  let usdt4 = 0n;
  let gross2 = 0n;
  let fees2 = 0n;
  let exp2 = 0n;
  let net2 = 0n;
  let netUsdt4 = 0n;
  let sellWeightedNum = 0n;
  let sellUsdtDen = 0n;

  for (const op of items) {
    const r = toScaledInt(op.rubAmount, 2);
    const u = toScaledInt(op.usdtAmount, 4);
    rub2 += r;
    usdt4 += u;
    gross2 += toScaledInt(op.grossProfitRub, 2);
    fees2 += toScaledInt(op.platformFeeRub, 2) + toScaledInt(op.merchantFeeRub, 2);
    exp2 += toScaledInt(op.additionalExpensesRub, 2);
    net2 += toScaledInt(op.netProfitRub, 2);
    netUsdt4 += toScaledInt(op.netProfitUsdt, 4);
    if (op.sellRate) {
      sellWeightedNum += u * toScaledInt(op.sellRate, 4);
      sellUsdtDen += u;
    }
  }

  const count = BigInt(items.length);
  const wBuyRate4 = usdt4 > 0n ? divRoundHalfUp(rub2 * 1_000_000n, usdt4) : 0n;
  const wSellRate4 = sellUsdtDen > 0n ? divRoundHalfUp(sellWeightedNum, sellUsdtDen) : 0n;
  const wSpreadRub4 = usdt4 > 0n ? divRoundHalfUp(gross2 * 1_000_000n, usdt4) : 0n;
  const wSpreadPct4 = rub2 > 0n ? divRoundHalfUp(gross2 * 1_000_000n, rub2) : 0n;
  const netMarginPct4 = rub2 > 0n ? divRoundHalfUp(net2 * 1_000_000n, rub2) : 0n;

  return {
    operationsCount: items.length,
    totalRub: fromScaledInt(rub2, 2),
    totalUsdt: fromScaledInt(usdt4, 4),
    totalGrossProfitRub: fromScaledInt(gross2, 2),
    totalFeesRub: fromScaledInt(fees2, 2),
    totalExpensesRub: fromScaledInt(exp2, 2),
    totalNetProfitRub: fromScaledInt(net2, 2),
    totalNetProfitUsdt: fromScaledInt(netUsdt4, 4),
    weightedBuyRate: fromScaledInt(wBuyRate4, 4),
    weightedSellRate: fromScaledInt(wSellRate4, 4),
    weightedSpreadRub: fromScaledInt(wSpreadRub4, 4),
    weightedSpreadPercent: fromScaledInt(wSpreadPct4, 4),
    netMarginPercent: fromScaledInt(netMarginPct4, 4),
    avgOperationRub: fromScaledInt(divRoundHalfUp(rub2, count), 2),
    avgNetProfitRub: fromScaledInt(divRoundHalfUp(net2, count), 2),
  };
}

/**
 * Exact BigInt calculation for category-based SheetOrder:
 * - usdtAmount = rubAmount / rate
 * - profitRub = rubAmount * profitPercent / 100
 * - profitUsdt = profitRub / rate
 * - remainingRub = rubAmount - paidRub
 */
export function calculateSheetOrderTotals(params: {
  rubAmount: string | number;
  rate: string | number;
  profitPercent: string | number | null | undefined;
  paidRub: string | number;
}): {
  usdtAmount: string;
  profitRub: string;
  profitUsdt: string;
  remainingRub: string;
} {
  const rub2 = toScaledInt(params.rubAmount || '0', 2);
  const rate4 = toScaledInt(params.rate || '0', 4);
  const paid2 = toScaledInt(params.paidRub || '0', 2);

  if (rub2 < 0n) throw new Error('Сумма заявки не может быть отрицательной');
  if (rate4 <= 0n) throw new Error('Курс должен быть больше нуля');

  const usdt4 = rub2 > 0n ? divRoundHalfUp(rub2 * 1_000_000n, rate4) : 0n;
  const remaining2 = rub2 - paid2;

  if (
    params.profitPercent === null ||
    params.profitPercent === undefined ||
    String(params.profitPercent).trim() === ''
  ) {
    return {
      usdtAmount: fromScaledInt(usdt4, 4),
      profitRub: '0.00',
      profitUsdt: '0.0000',
      remainingRub: fromScaledInt(remaining2, 2),
    };
  }

  const pct4 = toScaledInt(params.profitPercent, 4);
  const profitRub2 = divRoundHalfUp(rub2 * pct4, 1_000_000n);
  const profitUsdt4 = divRoundHalfUp(profitRub2 * 1_000_000n, rate4);

  return {
    usdtAmount: fromScaledInt(usdt4, 4),
    profitRub: fromScaledInt(profitRub2, 2),
    profitUsdt: fromScaledInt(profitUsdt4, 4),
    remainingRub: fromScaledInt(remaining2, 2),
  };
}

/**
 * Рассчитывает приведённые доллары платежа (с учётом коэффициента площадки из СПР):
 * effectiveUsdt = usdtAmount * coefficient
 */
export function calculateSheetPaymentEffectiveUsdt(
  usdtAmount: string | number,
  coefficient: string | number,
): string {
  const usdt4 = toScaledInt(usdtAmount || '0', 4);
  const coef4 = toScaledInt(coefficient || '1', 4);
  const eff4 = divRoundHalfUp(usdt4 * coef4, 10_000n);
  return fromScaledInt(eff4, 4);
}

/**
 * Точная формула расчёта заявки по листу «2 Отдел Вход» + «СПР» + «Информация Вход»:
 * - usdtAmount (N) = rubAmount / rate
 * - remainingRub (O) = rubAmount - paidRub
 * - reserveUsdt = (remainingRub > 0 && статус в ['нерелиз', 'передача заявки', 'принятая заявка']) ? remainingRub / rate : 0
 * - profitUsdt (P) = usdtAmount - SUM(effectiveUsdt платежей) - reserveUsdt
 * - profitRub = profitUsdt * rate
 * - personalProfitUsdt = profitUsdt * personalProfitPercent / 100
 */
export function calculateSheetOrderVhod(params: {
  rubAmount: string | number;
  rate: string | number;
  paidRub: string | number;
  paymentsEffectiveUsdt: string | number;
  statusName?: string | null;
  personalProfitPercent?: string | number | null;
}): {
  usdtAmount: string;
  remainingRub: string;
  profitUsdt: string;
  profitRub: string;
  personalProfitUsdt: string;
} {
  const rub2 = toScaledInt(params.rubAmount || '0', 2);
  const rate4 = toScaledInt(params.rate || '0', 4);
  const paid2 = toScaledInt(params.paidRub || '0', 2);
  const effUsdt4 = toScaledInt(params.paymentsEffectiveUsdt || '0', 4);
  const personalPct4 = toScaledInt(params.personalProfitPercent ?? '20', 4);

  if (rub2 < 0n) throw new Error('Сумма заявки не может быть отрицательной');
  if (rate4 < 0n) throw new Error('Курс не может быть отрицательным');

  const usdt4 = rub2 > 0n && rate4 > 0n ? divRoundHalfUp(rub2 * 1_000_000n, rate4) : 0n;
  const remaining2 = rub2 - paid2;

  const stLower = (params.statusName ?? '').trim().toLowerCase();
  const isUnclosedStatus =
    stLower === 'нерелиз' ||
    stLower === 'передача заявки' ||
    stLower === 'принятая заявка';

  const reserveUsdt4 =
    isUnclosedStatus && remaining2 > 0n && rate4 > 0n
      ? divRoundHalfUp(remaining2 * 1_000_000n, rate4)
      : 0n;

  const profitUsdt4 = usdt4 - effUsdt4 - reserveUsdt4;
  const profitRub2 = divRoundHalfUp(profitUsdt4 * rate4, 1_000_000n);
  const personalProfitUsdt4 = divRoundHalfUp(profitUsdt4 * personalPct4, 1_000_000n);

  return {
    usdtAmount: fromScaledInt(usdt4, 4),
    remainingRub: fromScaledInt(remaining2, 2),
    profitUsdt: fromScaledInt(profitUsdt4, 4),
    profitRub: fromScaledInt(profitRub2, 2),
    personalProfitUsdt: fromScaledInt(personalProfitUsdt4, 4),
  };
}

// Рабочие периоды начинаются в 00:00, 08:00 и 16:00 по Москве (UTC+3).
const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const SHIFT_PERIOD_MS = 8 * 60 * 60 * 1000;
const SHIFT_PERIODS = ['NIGHT', 'MORNING', 'EVENING'] as const;

function shiftWindow(timeMs: number) {
  return Math.floor((timeMs + MSK_OFFSET_MS) / SHIFT_PERIOD_MS);
}

export function getShiftPeriodFromDate(date: Date = new Date()): 'NIGHT' | 'MORNING' | 'EVENING' {
  return SHIFT_PERIODS[shiftWindow(date.getTime()) % SHIFT_PERIODS.length]!;
}

/** Абсолютная граница учитывает и дату, в том числе при входе в тот же период через сутки. */
export function getShiftPeriodEnd(startedAt: Date | string): number {
  return (shiftWindow(new Date(startedAt).getTime()) + 1) * SHIFT_PERIOD_MS - MSK_OFFSET_MS;
}

export function isShiftPeriodOver(startedAt: Date | string, nowMs = Date.now()): boolean {
  return nowMs >= getShiftPeriodEnd(startedAt);
}

/**
 * Возвращает коэффициент площадки для указанной смены согласно листу «СПР».
 */
export function resolveMerchantCoefficientForShift(
  merchant: {
    coefficient: string;
    nightCoefficient?: string | null;
    morningCoefficient?: string | null;
    eveningCoefficient?: string | null;
  },
  shiftPeriod: 'NIGHT' | 'MORNING' | 'EVENING',
): string {
  if (shiftPeriod === 'NIGHT') return merchant.nightCoefficient ?? merchant.coefficient;
  if (shiftPeriod === 'MORNING') return merchant.morningCoefficient ?? merchant.coefficient;
  return merchant.eveningCoefficient ?? merchant.coefficient;
}

export function calculatePaidTurnoverUsdt(paidRub: number, orderRate: number): number {
  return orderRate > 0 ? paidRub / orderRate : 0;
}

/**
 * Полная аналитика смены по формулам «2 Отдел Вход» + «Информация Вход»:
 * - Потеряшка (status === 'LOST') — визуальная отметка обычного платежа: участвует во всех денежных расчётах так же, как PAID, и считается дополнительно в отдельных счётчиках потеряшек
 * - Доля прибыли каждого платежа Y = P * (effectiveUsdt_платежа / SUM(effectiveUsdt_заявки))
 * - Группировка чеков и оборота по укрупнённым площадкам (СПР)
 * - Разбивка по источникам: Оборот = SUM(usdtAmount заявок = N), Ордеров = COUNTIFS(Релиз)
 * - Прибыль с постов (Постоянник + ТГ)
 */
export function releaseDifferences(rows: Array<{
  remainingRub: string;
  statusName?: string | null;
  statusWorkflowName?: string | null;
  handoverState?: string | null;
}>) {
  let under = 0n;
  let over = 0n;
  for (const row of rows) {
    if ((row.statusWorkflowName ?? row.statusName)?.trim().toLowerCase() !== 'релиз' ||
        ['OPEN', 'ASSIGNED', 'TRANSFERRED'].includes(row.handoverState ?? '')) continue;
    const value = toScaledInt(row.remainingRub, 2);
    if (value > 0n) under += value;
    else over -= value;
  }
  return { underfillRub: fromScaledInt(under, 2), overfillRub: fromScaledInt(over, 2) };
}

export function aggregateVhodAnalytics(
  items: Array<{
    rubAmount: string;
    remainingRub: string;
    rate: string;
    paidRub: string;
    usdtAmount: string;
    profitRub: string;
    profitUsdt: string;
    personalProfitUsdt: string;
    statusName: string | null;
    statusWorkflowName?: string | null;
    handoverState?: string | null;
    sourceName: string | null;
    hasIncompleteCalculation?: boolean;
    payments: Array<{
      rubAmount?: string;
      effectiveUsdt: string;
      status?: string;
      coefficient?: string | null;
      merchantId: string | null;
      merchantName: string | null;
    }>;
  }>,
  merchantGroupByIdOrName: Record<string, string>,
) {
  let ordersCount = 0;
  let releasedOrdersCount = 0;
  let paymentsCount = 0;
  let lostPaymentsCount = 0;
  let lostPaymentsRub = 0;
  let incompleteOrdersCount = 0;
  let totalRub = 0;
  let closedRub = 0;
  let totalUsdt = 0;
  let totalTurnoverUsdt = 0;
  let totalSourcesTurnoverUsdt = 0;
  let totalPaidRub = 0;
  let totalRemainingRub = 0;
  let totalProfitRub = 0;
  let totalProfitUsdt = 0;
  let totalPersonalProfitUsdt = 0;
  let postsProfitUsdt = 0;
  let unreleasedUsdt = 0;

  const merchMap = new Map<string, { checksCount: number; turnoverUsdt: number; profitShareUsdt: number }>();
  const srcMap = new Map<
    string,
    { ordersCount: number; totalOrdersCount: number; turnoverUsdt: number; profitUsdt: number; personalProfitUsdt: number }
  >();

  for (const item of items) {
    ordersCount += 1;

    const lostPayments = item.payments.filter((p) => p.status === 'LOST');

    paymentsCount += item.payments.length;
    lostPaymentsCount += lostPayments.length;
    for (const lp of lostPayments) {
      lostPaymentsRub += Number(lp.rubAmount ?? 0);
    }

    const rowHasIncomplete =
      item.hasIncompleteCalculation ??
      item.payments.some((p) => !p.merchantId || p.coefficient === null || p.coefficient === undefined);
    if (rowHasIncomplete) {
      incompleteOrdersCount += 1;
    }

    const rub = Number(item.rubAmount);
    const rem = Number(item.remainingRub);
    const rate = Number(item.rate);
    const paid = Number(item.paidRub);
    const orderUsdt = Number(item.usdtAmount);
    const pUsdt = Number(item.profitUsdt);
    const persUsdt = Number(item.personalProfitUsdt);

    const closedForRow = rub - rem;
    const turnoverUsdtForRow = calculatePaidTurnoverUsdt(closedForRow, rate);

    totalRub += rub;
    closedRub += closedForRow;
    totalUsdt += orderUsdt;
    totalTurnoverUsdt += turnoverUsdtForRow;
    totalSourcesTurnoverUsdt += orderUsdt;
    totalPaidRub += paid;

    totalProfitRub += Number(item.profitRub);
    totalProfitUsdt += pUsdt;
    totalPersonalProfitUsdt += persUsdt;

    const stLower = (item.statusWorkflowName ?? item.statusName ?? '').trim().toLowerCase();
    const isReleased = stLower === 'релиз';
    if (!isReleased && item.handoverState !== 'TRANSFERRED' && rem > 0) totalRemainingRub += rem;
    if (isReleased) {
      releasedOrdersCount += 1;
    } else if (stLower.includes('нерелиз') || stLower.includes('передача')) {
      unreleasedUsdt += turnoverUsdtForRow;
    }

    const srcKey = (item.sourceName ?? 'Без источника').trim() || 'Без источника';
    const srcLower = srcKey.toLowerCase();
    if (srcLower === 'постоянник' || srcLower === 'тг' || srcLower === 'tg') {
      postsProfitUsdt += pUsdt;
    }

    const prevSrc = srcMap.get(srcKey) ?? {
      ordersCount: 0,
      totalOrdersCount: 0,
      turnoverUsdt: 0,
      profitUsdt: 0,
      personalProfitUsdt: 0,
    };
    prevSrc.totalOrdersCount += 1;
    if (isReleased) {
      prevSrc.ordersCount += 1;
    }
    prevSrc.turnoverUsdt += orderUsdt;
    prevSrc.profitUsdt += pUsdt;
    prevSrc.personalProfitUsdt += persUsdt;
    srcMap.set(srcKey, prevSrc);

    // Распределение прибыли P по всем платежам с заданной площадкой (включая Потеряшки): Y = P * (X / SUM(X))
    const pricedPayments = item.payments.filter(
      (p) => p.merchantId && p.coefficient !== null && p.coefficient !== undefined,
    );
    const totalEffForOrder = pricedPayments.reduce((acc, p) => acc + Number(p.effectiveUsdt), 0);
    for (const p of pricedPayments) {
      const eff = Number(p.effectiveUsdt);
      const share = totalEffForOrder > 0 ? pUsdt * (eff / totalEffForOrder) : 0;
      const groupName =
        (p.merchantId && merchantGroupByIdOrName[p.merchantId]) ||
        (p.merchantName && merchantGroupByIdOrName[p.merchantName]) ||
        p.merchantName ||
        'Без площадки';
      const prevM = merchMap.get(groupName) ?? { checksCount: 0, turnoverUsdt: 0, profitShareUsdt: 0 };
      prevM.checksCount += 1;
      prevM.turnoverUsdt += eff;
      prevM.profitShareUsdt += share;
      merchMap.set(groupName, prevM);
    }
  }

  const spreadPercent = totalTurnoverUsdt > 0 ? (totalProfitUsdt / totalTurnoverUsdt) * 100 : 0;

  const merchantStats = Array.from(merchMap.entries())
    .map(([groupName, m]) => ({
      groupName,
      checksCount: m.checksCount,
      turnoverUsdt: m.turnoverUsdt.toFixed(2),
      profitShareUsdt: m.profitShareUsdt.toFixed(2),
    }))
    .sort((a, b) => Number(b.turnoverUsdt) - Number(a.turnoverUsdt));

  const sourceStats = Array.from(srcMap.entries())
    .map(([sourceName, s]) => ({
      sourceName,
      ordersCount: s.ordersCount,
      totalOrdersCount: s.totalOrdersCount,
      turnoverUsdt: s.turnoverUsdt.toFixed(2),
      profitUsdt: s.profitUsdt.toFixed(2),
      personalProfitUsdt: s.personalProfitUsdt.toFixed(2),
      spreadPercent: s.turnoverUsdt > 0 ? ((s.profitUsdt / s.turnoverUsdt) * 100).toFixed(2) : '0.00',
      turnoverSharePercent:
        totalSourcesTurnoverUsdt > 0 ? ((s.turnoverUsdt / totalSourcesTurnoverUsdt) * 100).toFixed(1) : '0.0',
      profitSharePercent: totalProfitUsdt !== 0 ? ((s.profitUsdt / totalProfitUsdt) * 100).toFixed(1) : '0.0',
      profitPerOrderUsdt: s.ordersCount > 0 ? (s.profitUsdt / s.ordersCount).toFixed(2) : '0.00',
    }))
    .sort((a, b) => Number(b.turnoverUsdt) - Number(a.turnoverUsdt));

  return {
    ordersCount,
    releasedOrdersCount,
    paymentsCount,
    lostPaymentsCount,
    lostPaymentsRub: lostPaymentsRub.toFixed(2),
    incompleteOrdersCount,
    totalRub: totalRub.toFixed(2),
    closedRub: closedRub.toFixed(2),
    totalUsdt: totalUsdt.toFixed(4),
    totalTurnoverUsdt: totalTurnoverUsdt.toFixed(2),
    totalPaidRub: totalPaidRub.toFixed(2),
    totalRemainingRub: totalRemainingRub.toFixed(2),
    ...releaseDifferences(items),
    totalProfitRub: totalProfitRub.toFixed(2),
    totalProfitUsdt: totalProfitUsdt.toFixed(2),
    totalPersonalProfitUsdt: totalPersonalProfitUsdt.toFixed(2),
    postsProfitUsdt: postsProfitUsdt.toFixed(2),
    spreadPercent: spreadPercent.toFixed(2),
    unreleasedUsdt: unreleasedUsdt.toFixed(2),
    merchantStats,
    sourceStats,
  };
}
