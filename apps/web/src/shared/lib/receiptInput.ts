import type { SheetOrderDto, SheetOrderPhoneDto, SheetPaymentDto } from '@processing/shared';

function receiptAmount(value: string, precision: RegExp) {
  const input = value.trim().replace(',', '.');
  // Accept grouped thousands from Sheets without joining two pasted cells.
  if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:\.\d+)?$/.test(input)) return null;
  const clean = input.replace(/[ \u00a0\u202f]/g, '');
  return precision.test(clean) && Number.isFinite(Number(clean)) && Number(clean) > 0 ? clean : null;
}

export const receiptRub = (input: string) => receiptAmount(input, /^\d+(?:\.\d{1,2})?$/);

export function receiptUsdt(input: string) {
  const clean = receiptAmount(input, /^\d+(?:\.\d{1,12})?$/);
  // The server rounds USDT to four places before checking for zero.
  return clean && Number(clean) >= 0.00005 ? clean : null;
}

export interface ReceiptAttempt {
  signature: string;
  clientRequestId: string;
}

export function withReceiptId<T extends object>(ref: { current: ReceiptAttempt | null }, payload: T) {
  const signature = JSON.stringify(payload);
  if (ref.current?.signature !== signature) {
    ref.current = { signature, clientRequestId: crypto.randomUUID() };
  }
  return { ...payload, clientRequestId: ref.current.clientRequestId };
}

type Phone = Pick<SheetOrderPhoneDto, 'id' | 'phone' | 'fullName' | 'bankId' | 'bankName' | 'requisite'>;
type RecipientOrder = Pick<SheetOrderDto, 'phone' | 'fullName' | 'bankId' | 'bankName'> & {
  phones: readonly Phone[];
};

// undefined omits phoneId. null requires an explicit choice, including after a deletion.
export function receiptPhoneId(phones: readonly { id: string }[], selectedId: string | null) {
  if (!phones.length) return undefined;
  if (selectedId === null && phones.length === 1) return phones[0]!.id;
  return phones.find((phone) => phone.id === selectedId)?.id ?? null;
}

export function receiptPhoneLabel(phone: Pick<Phone, 'phone' | 'bankName' | 'fullName'>) {
  return [phone.phone, phone.bankName, phone.fullName].filter(Boolean).join(' · ');
}

export function newReceiptRecipient(order: RecipientOrder, phoneId?: string | null) {
  const phone = order.phones.find((item) => item.id === phoneId);
  const primary = !phoneId && !order.phones.length;
  const matchesPrimary = phone && phone.id === order.phones[0]?.id && phone.phone === order.phone &&
    phone.bankId === order.bankId && phone.bankName === order.bankName;
  return {
    fullName: phone?.fullName ?? (primary || matchesPrimary ? order.fullName : null),
    requisite: phone?.requisite || phone?.phone || (primary ? order.phone : null),
    bankName: phone?.bankName ?? (primary ? order.bankName : null),
  };
}

// A row selection changes the view only. New payments still require their own explicit choice.
export function rowRecipient(order: RecipientOrder, selectedId?: string) {
  const phone = order.phones.find(item => item.id === selectedId) ?? order.phones[0];
  if (!phone) {
    return { phoneId: undefined, phone: order.phone, bankId: order.bankId, bankName: order.bankName, fullName: order.fullName };
  }
  return {
    phoneId: phone.id, phone: phone.phone, bankId: phone.bankId, bankName: phone.bankName,
    fullName: newReceiptRecipient(order, phone.id).fullName,
  };
}

export function existingReceiptRecipient(
  order: RecipientOrder,
  payment: Pick<SheetPaymentDto, 'phoneId' | 'recipientFullName' | 'recipientPhone' | 'requisite' | 'bankName'>,
) {
  const phone = order.phones.find((item) => item.id === payment.phoneId);
  // An explicit null in a saved snapshot must not borrow a later recipient's name.
  return {
    fullName: payment.recipientFullName === undefined ? phone?.fullName ?? null : payment.recipientFullName,
    requisite: payment.requisite || (payment.recipientPhone === undefined ? phone?.phone ?? null : payment.recipientPhone),
    bankName: payment.bankName ?? (payment.recipientPhone === undefined ? phone?.bankName ?? null : null),
  };
}
