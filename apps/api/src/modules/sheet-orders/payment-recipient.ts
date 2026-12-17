import type { SheetPayment } from '@prisma/client';

type Recipient = {
  phone: string | null;
  fullName: string | null;
  bankId: string | null;
  bankName: string | null;
};
type OrderRecipient = Recipient & {
  phones: Array<Recipient & { id: string; requisite: string | null }>;
};

// Some older rows have a name only on the order. Never share it with a second recipient.
export function phoneFullName(order: OrderRecipient, phone: OrderRecipient['phones'][number]) {
  if (phone.fullName) return phone.fullName;
  return phone.id === order.phones[0]?.id &&
    phone.phone === order.phone &&
    phone.bankId === order.bankId &&
    phone.bankName === order.bankName
    ? (order.fullName ?? null)
    : null;
}

export function paymentRecipient(
  p: Pick<
    SheetPayment,
    | 'phoneId'
    | 'recipientFullName'
    | 'recipientPhone'
    | 'clientRequestId'
    | 'requisite'
    | 'bankId'
    | 'bankName'
  >,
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
  const matches = phones.filter(
    (ph) =>
      (ph.phone === p.requisite || (!!ph.requisite && ph.requisite === p.requisite)) &&
      (!p.bankId || ph.bankId === p.bankId) &&
      (!p.bankName || ph.bankName === p.bankName),
  );
  const match = matches.length === 1 ? matches[0] : undefined;
  const primary =
    !phones.length &&
    (!p.requisite || p.requisite === order.phone) &&
    (!p.bankId || p.bankId === order.bankId) &&
    (!p.bankName || p.bankName === order.bankName);
  return {
    phoneId: null,
    recipientPhone: match?.phone ?? p.requisite ?? (primary ? order.phone : null) ?? null,
    recipientFullName: match
      ? phoneFullName(order, match)
      : primary
        ? (order.fullName ?? null)
        : null,
  };
}
