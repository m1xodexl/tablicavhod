import { describe, expect, it } from 'vitest';
import {
  existingReceiptRecipient, newReceiptRecipient, receiptPhoneId, receiptPhoneLabel,
  receiptRub, receiptUsdt, rowRecipient, withReceiptId, type ReceiptAttempt,
} from '../receiptInput';

const first = { id: 'a', phone: '111', fullName: 'Анна', bankId: 'a', bankName: 'Банк А', requisite: null };
const second = { id: 'b', phone: '222', fullName: 'Борис', bankId: 'b', bankName: 'Банк Б', requisite: '2222' };
const order = { ...first, phones: [first, second] };

describe('Суммы чека', () => {
  it('принимает корректную группировку тысяч, запятые и точные суммы', () => {
    expect(receiptRub(' 1 200 000,01 ')).toBe('1200000.01');
    expect(receiptRub('1\u00a0234.56')).toBe('1234.56');
    expect(receiptUsdt('2\u202f000,012345678901')).toBe('2000.012345678901');
    expect(receiptUsdt('0,00005')).toBe('0.00005');
  });
  it('отклоняет нули, избыточную точность и несколько ячеек', () => {
    for (const bad of ['', '0', '-1', '1e3', '1,,1', '2 50', '1\t200', '1\n200', '9'.repeat(400)]) {
      expect(receiptRub(bad)).toBeNull();
      expect(receiptUsdt(bad)).toBeNull();
    }
    expect(receiptRub('1.001')).toBeNull();
    expect(receiptUsdt('1.0000000000001')).toBeNull();
    expect(receiptUsdt('0.00004999')).toBeNull();
  });
});

describe('Реквизиты чека', () => {
  it('переключает весь комплект по ID, не меняя основной номер и выбор в новом чеке', () => {
    const sameNumber = { ...order, phones: [first, { ...second, phone: first.phone }] };
    expect(rowRecipient(sameNumber, 'b')).toEqual({
      phoneId: 'b', phone: '111', bankId: 'b', bankName: 'Банк Б', fullName: 'Борис',
    });
    expect(rowRecipient(sameNumber, 'deleted').fullName).toBe('Анна');
    expect(receiptPhoneId(sameNumber.phones, null)).toBeNull();
    expect(sameNumber.fullName).toBe('Анна');
  });
  it('использует имя старой заявки только у совпадающего первого реквизита', () => {
    const legacy = { ...order, phones: [{ ...first, fullName: null }, { ...second, fullName: null }] };
    expect(rowRecipient(legacy).fullName).toBe('Анна');
    expect(rowRecipient(legacy, 'b').fullName).toBeNull();
    expect(rowRecipient({ ...legacy, phone: '999' }).fullName).toBeNull();
    expect(rowRecipient({ ...legacy, phones: [] }).fullName).toBe('Анна');
  });
  it('различает отсутствие, автоматический и обязательный выбор', () => {
    expect(receiptPhoneId([], null)).toBeUndefined();
    expect(receiptPhoneId([first], null)).toBe('a');
    expect(receiptPhoneId(order.phones, null)).toBeNull();
    expect(receiptPhoneId(order.phones, 'b')).toBe('b');
    expect(receiptPhoneId([first], 'b')).toBeNull();
    expect(receiptPhoneId([first], '')).toBeNull();
    expect(receiptPhoneLabel(second)).toBe('222 · Банк Б · Борис');
  });
  it('подставляет в потеряшки только выбранный комплект', () => {
    expect(newReceiptRecipient(order, 'b')).toEqual({ fullName: 'Борис', requisite: '2222', bankName: 'Банк Б' });
    expect(newReceiptRecipient({ ...order, phones: [first, { ...second, fullName: null }] }, 'b').fullName).toBeNull();
    expect(newReceiptRecipient(order, 'deleted')).toEqual({ fullName: null, requisite: null, bankName: null });
    expect(newReceiptRecipient({ ...order, phones: [] })).toEqual({ fullName: 'Анна', requisite: '111', bankName: 'Банк А' });
  });
  it('сохраняет исторический снимок после правки и удаления получателя', () => {
    const saved = { phoneId: 'b', recipientPhone: '333', recipientFullName: 'Вера', requisite: null, bankName: 'Банк В' };
    const expected = { fullName: 'Вера', requisite: '333', bankName: 'Банк В' };
    expect(existingReceiptRecipient(order, saved)).toEqual(expected);
    expect(existingReceiptRecipient({ ...order, phones: [first] }, saved)).toEqual(expected);
    expect(existingReceiptRecipient(order, { ...saved, recipientFullName: null }).fullName).toBeNull();
    expect(existingReceiptRecipient(order, { phoneId: 'b', requisite: null, bankName: null }).fullName).toBe('Борис');
    expect(existingReceiptRecipient(order, { requisite: '999', bankName: null }).fullName).toBeNull();
  });
});

it('повтор запроса использует тот же UUID, новый чек получает новый', () => {
  const ref = { current: null as ReceiptAttempt | null };
  const fields = { rubAmount: '100', usdtAmount: '1', phoneId: 'a' };
  const firstTry = withReceiptId(ref, fields);
  expect(firstTry.clientRequestId).toMatch(/^[a-f0-9-]{36}$/);
  expect(withReceiptId(ref, { ...fields })).toEqual(firstTry);
  expect(withReceiptId(ref, { ...fields, phoneId: 'b' }).clientRequestId).not.toBe(firstTry.clientRequestId);
  ref.current = null;
  expect(withReceiptId(ref, fields).clientRequestId).not.toBe(firstTry.clientRequestId);
});
