import { EmployeeRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { SheetOrdersService } from '../sheet-orders/sheet-orders.module';

const auth = { employeeId: 'owner', employeeName: 'Иван', role: EmployeeRole.ADMIN, sessionId: 's' };
const receipt = { merchantId: 'merchant', rubAmount: '1000', usdtAmount: '10' };
const clientRequestId = 'c3adcfc5-eb1a-4c33-9d8b-301ce0d848ca';

function setup() {
  const now = new Date();
  const primary = { phone: '+70000000001', fullName: 'Анна', bankId: 'a', bankName: 'Банк А' };
  const order: any = {
    ...primary, id: 'order', employeeId: auth.employeeId, rate: '100', rubAmount: '5000', usdtAmount: '50',
    paidRub: '0', remainingRub: '5000', profitRub: '0', profitUsdt: '0', shiftPeriod: 'MORNING',
    createdAt: now, updatedAt: now, payments: [],
    phones: [
      { ...primary, id: 'first', sortOrder: 0, createdAt: now },
      { ...primary, id: 'second', sortOrder: 1, fullName: 'Борис', bankId: 'b', bankName: 'Банк Б', createdAt: now },
    ],
  };
  const db = {
    $queryRaw: vi.fn(),
    $transaction: (fn: any) => fn(db),
    orderMerchantConfig: { findUnique: async () => ({ name: 'Площадка', coefficient: '1' }) },
    sheetOrder: {
      findUnique: async () => order,
      findUniqueOrThrow: async () => order,
      update: vi.fn(async ({ data }) => Object.assign(order, data)),
    },
    sheetOrderPhone: {
      create: async ({ data }: any) => order.phones.push({ ...data, id: 'added-' + data.sortOrder, createdAt: now }),
      findFirst: async () => order.phones[0],
      delete: async ({ where }: any) => { order.phones = order.phones.filter((p: any) => p.id !== where.id); },
      update: async ({ where, data }: any) => Object.assign(order.phones.find((p: any) => p.id === where.id), data),
    },
    sheetPayment: {
      create: vi.fn(async ({ data }) => {
        const payment = { ...data, id: String(order.payments.length), createdAt: now };
        order.payments.push(payment);
        return payment;
      }),
      findUnique: async ({ where }: any) => order.payments.find((p: any) =>
        p.clientRequestId === where.sheetOrderId_clientRequestId.clientRequestId),
      findMany: async () => order.payments.map((p: any) => ({ ...p, sheetOrder: order })),
    },
  };
  const audit = { log: vi.fn() };
  return { order, db, audit, service: new SheetOrdersService(db as any, audit as any) };
}

describe('Получатель чека', () => {
  it('сохраняет имя старой заявки при добавлении, правке и удалении второго реквизита', async () => {
    const { order, service } = setup();
    order.phones.pop();
    order.phones[0].fullName = null;
    const added = await service.addPhone(auth, order.id, { phone: '+70000000002' });
    expect(added.order.fullName).toBe('Анна');
    expect(added.order.phones.map(p => p.fullName)).toEqual(['Анна', null]);
    const edited = await service.updatePhone(auth, order.id, 'added-1', { fullName: 'Вера' });
    expect(edited.order.phones.map(p => p.fullName)).toEqual(['Анна', 'Вера']);
    const removed = await service.deletePhone(auth, order.id, 'added-1');
    expect(removed.order.fullName).toBe('Анна');
    expect(removed.order.phones[0]?.fullName).toBe('Анна');
  });

  it('требует выбор при нескольких реквизитах и отклоняет чужой или удалённый ID', async () => {
    const { service, db, order } = setup();
    await expect(service.addPayment(auth, order.id, receipt)).rejects.toThrow('Выберите реквизит');
    order.phones.pop();
    await expect(service.addPayment(auth, order.id, { ...receipt, phoneId: 'second' })).rejects.toThrow('Реквизит не найден');
    expect(db.sheetPayment.create).not.toHaveBeenCalled();
  });

  it('сохраняет выбранный банк, ФИО и телефон отдельно от реквизита даже после его удаления', async () => {
    const { order, service } = setup();
    order.phones[1].requisite = 'счёт 02';
    const { order: saved } = await service.addPayment(auth, order.id, {
      ...receipt, phoneId: 'second', bankId: 'a', bankName: 'Банк А', requisite: 'чужой', status: 'LOST',
    });
    const expected = {
      phoneId: 'second', recipientPhone: '+70000000001', recipientFullName: 'Борис',
      requisite: 'счёт 02', bankId: 'b', bankName: 'Банк Б',
    };
    expect(saved.payments[0]).toMatchObject(expected);
    await service.deletePhone(auth, order.id, 'second');
    const result = await service.listLostPayments(auth, {});
    expect(result.items[0]).toMatchObject({ ...expected, phone: '+70000000001', fullName: 'Борис' });
  });

  it('не подменяет пустые поля второго реквизита данными первого', async () => {
    const { order, service } = setup();
    Object.assign(order.phones[1], { bankId: null, bankName: null, fullName: null, phone: '+70000000002' });
    await service.addPayment(auth, order.id, { ...receipt, phoneId: 'second', status: 'LOST' });
    const lost = await service.listLostPayments(auth, {});
    expect(lost.items[0]).toMatchObject({ phone: '+70000000002', fullName: null, bankId: null, bankName: null });
  });

  it('находит ФИО старого чека только при однозначном совпадении и не меняет его данные', async () => {
    const { order, service } = setup();
    const old = { ...receipt, rate: '100', createdAt: new Date(), status: 'LOST', requisite: order.phone };
    order.payments.push(old, { ...old, bankId: 'b', bankName: 'Банк Б' });
    const lost = await service.listLostPayments(auth, {});
    expect(lost.items.map(p => p.fullName)).toEqual([null, 'Борис']);
    expect(old).not.toHaveProperty('phoneId');
  });

  it('выбирает единственный реквизит, учитывает сохранённое на заявке ФИО и не дублирует повторный запрос', async () => {
    const { order, service, db, audit } = setup();
    order.phones.pop();
    order.phones[0].fullName = null;
    const body = { ...receipt, clientRequestId };
    await service.addPayment(auth, order.id, body);
    const { order: saved } = await service.addPayment(auth, order.id, body);
    expect(saved.payments[0]).toMatchObject({ phoneId: 'first', recipientFullName: 'Анна' });
    expect(saved.phones[0]?.fullName).toBe('Анна');
    expect(saved.paidRub).toBe('1000.00');
    await expect(service.addPayment(auth, order.id, { ...body, rubAmount: '1100' })).rejects.toThrow('другой чек');
    expect(db.sheetPayment.create).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  it('синхронизирует первый реквизит, следующий после удаления и очищает строку после последнего', async () => {
    const { order, service } = setup();
    order.phones = [];
    order.phone = null;
    const first = await service.addPhone(auth, order.id, { phone: '+70000000003' });
    expect(first.order.phones[0]).toMatchObject({ fullName: 'Анна', bankId: 'a', bankName: 'Банк А' });
    const edited = await service.updatePhone(auth, order.id, 'added-0', { fullName: 'Алиса', bankId: null });
    expect(edited.order).toMatchObject({ fullName: 'Алиса', bankId: null, bankName: null });
    await service.addPhone(auth, order.id, { phone: '+70000000004', fullName: 'Вера' });
    const next = await service.deletePhone(auth, order.id, 'added-0');
    expect(next.order).toMatchObject({ phone: '+70000000004', fullName: 'Вера', bankId: null });
    const empty = await service.deletePhone(auth, order.id, 'added-1');
    expect(empty.order).toMatchObject({ phone: null, fullName: null, bankId: null, bankName: null });
  });
});
