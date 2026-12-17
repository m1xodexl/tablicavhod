import { Prisma } from '@prisma/client';
import { SHEET_SHIFT_PERIOD_LABELS } from '@processing/shared';
import { orderTimes } from './order-timing';
import { paymentRecipient, phoneFullName } from './payment-recipient';

const select = {
  id: true,
  createdAt: true,
  statusId: true,
  dailyNumber: true,
  shiftPeriod: true,
  handoverState: true,
  rate: true,
  rubAmount: true,
  remainingRub: true,
  profitUsdt: true,
  employee: { select: { displayName: true } },
  source: { select: { name: true } },
  shift: { select: { startedAt: true } },
  status: { select: { name: true, workflowName: true } },
  phone: true,
  fullName: true,
  bankId: true,
  bankName: true,
  phones: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      phone: true,
      fullName: true,
      bankId: true,
      bankName: true,
      requisite: true,
    },
  },
  payments: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      phoneId: true,
      recipientPhone: true,
      recipientFullName: true,
      clientRequestId: true,
      requisite: true,
      bankId: true,
      bankName: true,
      rubAmount: true,
      rate: true,
      merchantName: true,
      coefficient: true,
      status: true,
      usdtAmount: true,
      effectiveUsdt: true,
    },
  },
} satisfies Prisma.SheetOrderSelect;

type Order = Prisma.SheetOrderGetPayload<{ select: typeof select }>;
const zero = new Prisma.Decimal(0);

// Distribute the recognised proceeds by paid RUB, then deduct each check's own cost.
// Cumulative rounding avoids losing a ten-thousandth across multiple payments.
export function queryRows(order: Order, durationMs?: number) {
  const day = new Date((order.shift?.startedAt ?? order.createdAt).getTime() + 10800000)
    .toISOString()
    .slice(0, 10);
  const spent = order.payments.reduce((s, p) => s.plus(p.effectiveUsdt), zero);
  const paid = order.payments.reduce((s, p) => s.plus(p.rubAmount), zero);
  const proceeds = spent.plus(order.profitUsdt);
  const missing = order.payments.some((p) => p.coefficient == null);
  let cumulative = zero;
  let previous = zero;
  return (order.payments.length ? order.payments : [null]).map((p, index) => {
    const recipient = p && paymentRecipient(p, order);
    const first = order.phones[0];
    const phone = p ? recipient?.recipientPhone : (first?.phone ?? order.phone);
    const name = p
      ? recipient?.recipientFullName
      : first
        ? phoneFullName(order, first)
        : order.fullName;
    const bank = p ? p.bankName : (first?.bankName ?? order.bankName);
    let profit = order.profitUsdt.toNumber();
    if (p) {
      cumulative = cumulative.plus(p.rubAmount);
      const allocated =
        index === order.payments.length - 1
          ? proceeds
          : paid.isZero()
            ? zero
            : proceeds.mul(cumulative).div(paid).toDecimalPlaces(4);
      profit = allocated.minus(previous).minus(p.effectiveUsdt).toNumber();
      previous = allocated;
    }
    const cells = [
      day.split('-').reverse().join('.'),
      Number(day.slice(-2)) <= 15 ? 'Первый' : 'Второй',
      'Вход',
      SHEET_SHIFT_PERIOD_LABELS[order.shiftPeriod],
      2,
      order.employee.displayName,
      order.source?.name ?? '',
      phone ?? '',
      name ?? '',
      bank ?? '',
      order.rate.toNumber(),
      order.rubAmount.toNumber(),
      spent.toNumber(),
      order.remainingRub.toNumber(),
      profit,
      order.status?.name ?? '',
      durationMs == null ? null : Math.round(durationMs / 60000),
      order.rate.toNumber() || null,
      order.dailyNumber,
      ...(p
        ? [
            index + 1,
            p.rubAmount.toNumber(),
            p.rate.toNumber(),
            p.merchantName ?? '',
            p.coefficient?.toNumber() ?? null,
            p.status === 'LOST' ? 'Потеряшка' : 'Принято',
            p.usdtAmount.toNumber(),
            p.effectiveUsdt.toNumber(),
            profit,
          ]
        : Array<null>(9).fill(null)),
    ];
    return { orderId: order.id, missing, cells };
  });
}

export async function buildOrderQuery(
  db: Prisma.TransactionClient,
  window: { gte: Date; lt: Date },
) {
  const orders = await db.sheetOrder.findMany({
    where: { OR: [{ shift: { startedAt: window } }, { shiftId: null, createdAt: window }] },
    select,
    orderBy: [{ createdAt: 'asc' }, { orderNumber: 'asc' }],
  });
  const times = await orderTimes(db, orders);
  return orders.flatMap((o) => queryRows(o, times.get(o.id)));
}
