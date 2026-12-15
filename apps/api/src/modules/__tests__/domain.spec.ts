import { describe, expect, it, vi } from 'vitest';
import { EmployeeRole } from '@processing/shared';
import { SheetOrdersService } from '../sheet-orders/sheet-orders.module';
import { ShiftsService } from '../shifts/shifts.module';
import { EmployeesService, hashEmployeePassword } from '../employees/employees.module';

describe('Manual Accounting Domain Rules', () => {
  it('rejects new orders from administrators before accessing the database', async () => {
    const service = new SheetOrdersService({} as any, {} as any);
    const auth = { sessionId: 's1', employeeId: 'admin', employeeName: 'Админ', role: EmployeeRole.ADMIN };

    await expect(service.create(auth, { rubAmount: '1000.00' })).rejects.toThrow('Администратор не может создавать заявки');
  });

  it('blocks employee edits to an order without an active shift', async () => {
    const prismaMock = { $transaction: (fn: any) => fn(prismaMock), $queryRaw: vi.fn(), sheetOrder: { findUnique: vi.fn().mockResolvedValue({ id: 'order-1', employeeId: 'e1', shift: null }) } };
    const service = new SheetOrdersService(prismaMock as any, { log: vi.fn() } as any);
    await expect(service.remove({ sessionId: 's1', employeeId: 'e1', employeeName: 'Test', role: EmployeeRole.EMPLOYEE }, 'order-1')).rejects.toThrow('только в активной смене');
  });
  it('preserves entered USDT when rubles or payment status change', async () => {
    const paymentUpdateCalls: any[] = [];
    const orderUpdateCalls: any[] = [];
    let currentPayment = {
      id: 'pay1',
      sheetOrderId: 'ord1',
      rubAmount: { toString: () => '10000.00' },
      rate: { toString: () => '90.0000' },
      usdtAmount: { toString: () => '115.0000' }, // введено вручную с чека
      isAutoUsdt: false,
      status: 'PAID',
      coefficient: { toString: () => '0.9250' },
      effectiveUsdt: { toString: () => '106.3750' },
      merchantId: 'm1',
      merchantName: 'Ikra_0925',
      bankId: null,
      bankName: null,
      requisite: null,
      comment: null,
      createdAt: new Date(),
    };
    const baseOrder = {
      id: 'ord1',
      orderNumber: 1,
      dailyDate: '2026-11-30',
      dailyNumber: 1,
      employeeId: 'e1',
      shift: { status: 'WORKING' },
      shiftPeriod: 'MORNING',
      rate: { toString: () => '90.0000' },
      rubAmount: { toString: () => '18000.00' },
      usdtAmount: { toString: () => '200.0000' },
      paidRub: { toString: () => '10000.00' },
      remainingRub: { toString: () => '8000.00' },
      profitRub: { toString: () => '0.00' },
      profitUsdt: { toString: () => '0.0000' },
      personalProfitUsdt: { toString: () => '0.0000' },
      category: null,
      status: { name: 'В работе', workflowName: 'Нерелиз', color: 'yellow' },
      source: { name: 'Постоянник', personalProfitPercent: { toString: () => '5' } },
      account: null,
      bank: null,
      phones: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const txMock = {
      shift: { findFirst: vi.fn().mockResolvedValue({ id: 'shift1' }) },
      lostPaymentClosure: { create: vi.fn() },
      sheetPayment: {
        updateMany: vi.fn(async ({ where, data }: any) => {
          if (currentPayment.status !== where.status) return { count: 0 };
          currentPayment = { ...currentPayment, ...data };
          return { count: 1 };
        }),
        update: vi.fn(async ({ data }: any) => {
          paymentUpdateCalls.push(data);
          const prev = currentPayment;
          currentPayment = {
            ...prev,
            rubAmount: { toString: () => String(data.rubAmount ?? prev.rubAmount.toString()) },
            usdtAmount: { toString: () => String(data.usdtAmount ?? prev.usdtAmount.toString()) },
            isAutoUsdt: data.isAutoUsdt ?? prev.isAutoUsdt,
            status: data.status ?? prev.status,
            effectiveUsdt: { toString: () => String(data.effectiveUsdt ?? prev.effectiveUsdt.toString()) },
          };
          return currentPayment;
        }),
      },
      sheetOrder: {
        findUnique: vi.fn(async () => ({ ...baseOrder, payments: [currentPayment] })),
        update: vi.fn(async ({ data }: any) => {
          orderUpdateCalls.push(data);
          return { ...baseOrder, ...data, payments: [currentPayment] };
        }),
      },
    };

    const prismaMock = {
      sheetOrder: { findUnique: vi.fn(async () => baseOrder) },
      sheetPayment: { findFirst: vi.fn(async () => currentPayment) },
      $transaction: vi.fn(async (cb: any) => cb(txMock)),
    } as any;

    const service = new SheetOrdersService(prismaMock, { log: vi.fn() } as any);
    const auth = { sessionId: 's1', employeeId: 'e1', employeeName: 'Test', role: EmployeeRole.EMPLOYEE };

    // 1. Меняем только rubAmount у ручного платежа -> ручной USDT 115.0000 НЕ перезаписывается!
    await service.updatePayment(auth, 'ord1', 'pay1', { rubAmount: '12000.00' });
    expect(paymentUpdateCalls[0].usdtAmount).toBe('115.0000');
    expect(paymentUpdateCalls[0].isAutoUsdt).toBe(false);
    const paidBeforeLost = orderUpdateCalls[0].paidRub;
    const remBeforeLost = orderUpdateCalls[0].remainingRub;
    const profitBeforeLost = orderUpdateCalls[0].profitUsdt;
    // 200 USDT заявки − 106.375 USDT платежа − 6000 / 90 резерва.
    expect(profitBeforeLost).toBe('26.9583');

    // 2. Переводим платёж в статус LOST (Потеряшка) -> все денежные итоги (paidRub, remainingRub, profitUsdt) сохраняются!
    await service.updatePayment(auth, 'ord1', 'pay1', { status: 'LOST' });
    expect(orderUpdateCalls[1].paidRub).toBe(paidBeforeLost);
    expect(orderUpdateCalls[1].remainingRub).toBe(remBeforeLost);
    expect(orderUpdateCalls[1].profitUsdt).toBe(profitBeforeLost);

    // 3. Возвращаем статус PAID: сохранённые доллары не пересчитываются из рублей и курса заявки.
    await service.updatePayment(auth, 'ord1', 'pay1', { status: 'PAID' });
    expect(paymentUpdateCalls[2].isAutoUsdt).toBe(false);
    expect(paymentUpdateCalls[2].usdtAmount).toBe('115.0000');
    expect(orderUpdateCalls[2].paidRub).toBe('12000.00');
    expect(orderUpdateCalls[2].remainingRub).toBe('6000.00');
  });

  it('enforces server-side role permissions, filters, and currency totals in listLostPayments', async () => {
    const findManyMock = vi.fn().mockResolvedValue([
      {
        id: 'lp1',
        sheetOrderId: 'ord1',
        rubAmount: { toString: () => '15000.50' },
        usdtAmount: { toString: () => '166.6722' },
        rate: { toString: () => '90.0000' },
        merchantId: 'm1',
        merchantName: '7X_0865',
        merchant: { name: '7X_0865' },
        bankId: 'b1',
        bankName: 'Т-Банк',
        bank: { name: 'Т-Банк' },
        requisite: '+79990001122',
        comment: 'Не пришёл чек',
        status: 'LOST',
        createdAt: new Date('2026-11-30T08:30:00.000Z'),
        sheetOrder: {
          id: 'ord1',
          orderNumber: 10,
          dailyNumber: 2,
          externalId: 'EXT-10',
          dailyDate: '2026-11-30',
          employeeId: 'emp1',
          shiftId: 'sh1',
          shiftPeriod: 'MORNING',
          employee: { displayName: 'Иван Петров' },
        },
      },
      {
        id: 'lp2',
        sheetOrderId: 'ord2',
        rubAmount: { toString: () => '25000.25' },
        usdtAmount: { toString: () => '277.7805' },
        rate: { toString: () => '90.0000' },
        merchantId: 'm2',
        merchantName: 'Ikra_0925',
        merchant: { name: 'Ikra_0925' },
        bankId: null,
        bankName: null,
        bank: null,
        requisite: null,
        comment: null,
        status: 'LOST',
        createdAt: new Date('2026-11-30T10:00:00.000Z'),
        sheetOrder: {
          id: 'ord2',
          orderNumber: 11,
          dailyNumber: 1,
          externalId: null,
          dailyDate: '2026-11-30',
          employeeId: 'emp2',
          shiftId: 'sh2',
          shiftPeriod: 'EVENING',
          employee: { displayName: 'Анна Новикова' },
        },
      },
    ]);

    const service = new SheetOrdersService(
      {
        sheetPayment: { findMany: findManyMock },
        systemSettings: { findFirst: vi.fn().mockResolvedValue({ timezone: 'Europe/Moscow' }) },
      } as any,
      {} as any,
    );

    // 1. ADMIN видит все потеряшки и точные суммы по обеим валютам
    const adminRes = await service.listLostPayments(
      { sessionId: 's-adm', employeeId: 'adm1', employeeName: 'Admin', role: EmployeeRole.ADMIN },
      {},
    );
    expect(findManyMock.mock.calls[0]?.[0]?.where.sheetOrder).toEqual({});
    expect(adminRes.summary).toEqual({
      totalCount: 2,
      totalRub: '40000.75',
      totalUsdt: '444.4527',
    });
    expect(adminRes.items[0]?.employeeName).toBe('Иван Петров');
    expect(adminRes.items[1]?.employeeName).toBe('Анна Новикова');

    // 2. TEAM_LEAD может фильтровать по сотруднику, площадке, дате и поиску
    await service.listLostPayments(
      { sessionId: 's-tl', employeeId: 'tl1', employeeName: 'Lead', role: EmployeeRole.TEAM_LEAD },
      {
        employeeId: 'emp2',
        merchantId: 'm2',
        dateFrom: '2026-11-29',
        dateTo: '2026-11-30',
        search: 'Анна',
      },
    );
    const tlWhere = findManyMock.mock.calls[1]?.[0]?.where;
    expect(tlWhere.sheetOrder).toEqual({ employeeId: 'emp2' });
    expect(tlWhere.merchantId).toBe('m2');
    expect(tlWhere.AND[0].OR[0].lostAt.gte).toBeInstanceOf(Date);
    expect(tlWhere.AND[0].OR[0].lostAt.lte).toBeInstanceOf(Date);
    expect(tlWhere.OR).toBeDefined();

    // 3. Общий список разрешает сотруднику отфильтровать потеряшки любого коллеги
    await service.listLostPayments(
      { sessionId: 's-emp', employeeId: 'emp1', employeeName: 'Иван', role: EmployeeRole.EMPLOYEE },
      { employeeId: 'emp2' },
    );
    expect(findManyMock.mock.calls[2]?.[0]?.where.sheetOrder).toEqual({ employeeId: 'emp2' });
  });

  it('filters SSE sheet-orders-changed events per role', () => {
    const service = new SheetOrdersService({} as any, {} as any);
    const adminEvents: any[] = [];
    const leadEvents: any[] = [];
    const emp1Events: any[] = [];
    const emp2Events: any[] = [];

    const subAdm = service
      .streamEvents({ sessionId: '1', employeeId: 'adm', employeeName: 'Admin', role: EmployeeRole.ADMIN })
      .subscribe((ev) => adminEvents.push(ev.data));
    const subLead = service
      .streamEvents({ sessionId: '2', employeeId: 'tl', employeeName: 'Lead', role: EmployeeRole.TEAM_LEAD })
      .subscribe((ev) => leadEvents.push(ev.data));
    const subEmp1 = service
      .streamEvents({ sessionId: '3', employeeId: 'emp1', employeeName: 'Emp1', role: EmployeeRole.EMPLOYEE })
      .subscribe((ev) => emp1Events.push(ev.data));
    const subEmp2 = service
      .streamEvents({ sessionId: '4', employeeId: 'emp2', employeeName: 'Emp2', role: EmployeeRole.EMPLOYEE })
      .subscribe((ev) => emp2Events.push(ev.data));

    (service as any).emitChange('ord-1', 'emp1', 'pay-1');

    expect(adminEvents).toHaveLength(1);
    expect(leadEvents).toHaveLength(1);
    expect(emp1Events).toHaveLength(1);
    expect(emp2Events).toHaveLength(0);

    subAdm.unsubscribe();
    subLead.unsubscribe();
    subEmp1.unsubscribe();
    subEmp2.unsubscribe();
  });

  it('определяет период по МСК и возобновляет смену только в том же интервале', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const create = vi.fn().mockImplementation(({ data }) => ({ ...data, id: 'sh1', breaks: [] }));
    const db = {
      shift: { findFirst, create },
      $executeRaw: vi.fn(),
      $transaction: (fn: any) => fn(db),
    };
    const service = new ShiftsService(db as any, { log: vi.fn() } as any);
    vi.useFakeTimers();
    try {
      for (const [hour, expected] of [['00', 'NIGHT'], ['08', 'MORNING'], ['16', 'EVENING']]) {
        vi.setSystemTime(new Date(`2026-12-11T${hour}:00:00+03:00`));
        const result = await service.startShift('emp1');
        expect(result).toMatchObject({ resumed: false, shift: { shiftPeriod: expected, periodEnded: false } });
      }
      const open = {
        id: 'sh1', employeeId: 'emp1', status: 'WORKING', shiftPeriod: 'EVENING',
        startedAt: new Date('2026-12-11T16:00:00+03:00'), breaks: [],
      };
      findFirst.mockResolvedValue(open);
      vi.setSystemTime(new Date('2026-12-11T23:59:59+03:00'));
      expect((await service.startShift('emp1')).resumed).toBe(true);
      vi.setSystemTime(new Date('2026-12-12T00:00:00+03:00'));
      await expect(service.startShift('emp1')).rejects.toThrow('Завершите предыдущую смену');
      expect(await service.getCurrentShift('emp1')).toMatchObject({ id: 'sh1', periodEnded: true });
      findFirst.mockResolvedValue({ ...open, shiftPeriod: null, status: 'ON_BREAK' });
      vi.setSystemTime(new Date('2026-12-12T16:00:00+03:00'));
      expect(await service.getCurrentShift('emp1')).toMatchObject({ periodEnded: true, shiftPeriodNeedsReview: true });
      await expect(service.startShift('emp1')).rejects.toThrow('Завершите предыдущую смену');
      expect(create).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('блокирует новые заявки и получение передачек в прошлом периоде', async () => {
    const previous = {
      id: 'old', employeeId: 'emp1', status: 'WORKING', shiftPeriod: 'NIGHT',
      startedAt: new Date(Date.now() - 86_400_000),
    };
    const db = {
      shift: { findFirst: async () => previous, findUnique: async () => previous },
      systemSettings: { findFirst: async () => null },
      orderStatusConfig: { findFirst: async () => null },
      sheetOrder: { create: vi.fn() },
      $queryRaw: vi.fn().mockResolvedValue([previous]),
      $transaction: (fn: any) => fn(db),
    };
    const service = new SheetOrdersService(db as any, { log: vi.fn() } as any);
    for (const role of [EmployeeRole.EMPLOYEE, EmployeeRole.TEAM_LEAD]) {
      const auth = { employeeId: 'emp1', employeeName: 'Иван', role, sessionId: 's1' };
      await expect(service.create(auth, { rubAmount: '100' })).rejects.toThrow('Период закончился');
      await expect(service.create(auth, { rubAmount: '100', shiftId: 'old' })).rejects.toThrow('Период закончился');
      await expect(service.claimHandover(auth, 'order')).rejects.toThrow('Период закончился');
    }
    expect(db.sheetOrder.create).not.toHaveBeenCalled();
  });

  it('assigns active shift period to new orders and applies matching shift merchant coefficient', async () => {
    for (const [period, expectedCoeff] of [
      ['NIGHT', '0.8800'],
      ['MORNING', '0.9100'],
      ['EVENING', '0.9300'],
    ] as const) {
      let createdOrder: any = null;
      const paymentCreateCalls: any[] = [];
      const prismaMock: any = {
        $queryRaw: async () => [{ status: 'WORKING', startedAt: new Date() }],
        shift: {
          findFirst: vi.fn().mockResolvedValue({
            id: `sh-${period}`,
            employeeId: 'emp1',
            status: 'WORKING',
            shiftPeriod: period,
            startedAt: new Date('2026-11-30T12:00:00.000Z'),
          }),
        },
        systemSettings: { findFirst: vi.fn().mockResolvedValue({ timezone: 'Europe/Moscow', defaultSellRate: { toString: () => '95.0000' } }) },
        orderMerchantConfig: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'm1',
            name: 'TestMerch',
            coefficient: { toString: () => '0.9000' },
            nightCoefficient: { toString: () => '0.8800' },
            morningCoefficient: { toString: () => '0.9100' },
            eveningCoefficient: { toString: () => '0.9300' },
          }),
        },
        sheetOrder: {
          aggregate: vi.fn().mockResolvedValue({ _max: { dailyNumber: 0 } }),
          create: vi.fn().mockImplementation(async ({ data }: any) => {
            createdOrder = {
              ...data,
              id: `ord-${period}`,
              shift: { status: 'WORKING', shiftPeriod: period },
              orderNumber: 1,
              rate: { toString: () => String(data.rate) },
              rubAmount: { toString: () => String(data.rubAmount) },
              usdtAmount: { toString: () => String(data.usdtAmount) },
              paidRub: { toString: () => String(data.paidRub) },
              remainingRub: { toString: () => String(data.remainingRub) },
              profitRub: { toString: () => String(data.profitRub) },
              profitUsdt: { toString: () => String(data.profitUsdt) },
              personalProfitUsdt: { toString: () => String(data.personalProfitUsdt) },
              appliedProfitPercent: null,
              employee: { displayName: 'Иван' },
              category: null,
              source: null,
              status: null,
              account: null,
              bank: null,
              phones: [],
              payments: [],
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            return createdOrder;
          }),
          findUnique: vi.fn().mockImplementation(async () => createdOrder),
          update: vi.fn().mockImplementation(async ({ data }: any) => {
            createdOrder = {
              ...createdOrder,
              ...data,
              paidRub: { toString: () => String(data.paidRub) },
              remainingRub: { toString: () => String(data.remainingRub) },
              profitRub: { toString: () => String(data.profitRub) },
              profitUsdt: { toString: () => String(data.profitUsdt) },
              personalProfitUsdt: { toString: () => String(data.personalProfitUsdt) },
            };
            return createdOrder;
          }),
        },
        sheetPayment: {
          create: vi.fn().mockImplementation(async ({ data }: any) => {
            paymentCreateCalls.push(data);
            const p = {
              ...data,
              id: 'pay-1',
              rubAmount: { toString: () => String(data.rubAmount) },
              rate: { toString: () => String(data.rate) },
              usdtAmount: { toString: () => String(data.usdtAmount) },
              coefficient: { toString: () => String(data.coefficient) },
              effectiveUsdt: { toString: () => String(data.effectiveUsdt) },
              bank: null,
              merchant: { name: 'TestMerch', groupName: 'TestMerch', coefficient: { toString: () => expectedCoeff } },
              createdAt: new Date(),
            };
            createdOrder.payments = [p];
            return p;
          }),
          findMany: vi.fn().mockImplementation(async () => createdOrder.payments),
          update: vi.fn().mockImplementation(async ({ where, data }: any) => {
            const p = createdOrder.payments.find((x: any) => x.id === where.id);
            if (p) Object.assign(p, data);
            return p;
          }),
        },
        $transaction: async (cb: any) => cb(prismaMock),
      };

      const ordersService = new SheetOrdersService(prismaMock, { log: vi.fn() } as any);
      const auth = {
        sessionId: 's1',
        employeeId: 'emp1',
        employeeName: 'Иван',
        role: EmployeeRole.EMPLOYEE,
      };

      const createdRes = await ordersService.create(auth, {
        rubAmount: '9000.00',
      });
      expect(createdRes.order.shiftPeriod).toBe(period);
      expect(createdRes.order.rate).toBe('0.0000');

      await ordersService.addPayment(auth, createdRes.order.id, {
        rubAmount: '9000.00',
        usdtAmount: '100.0000',
        rate: '90.0000',
        merchantId: 'm1',
        status: 'PAID',
      });
      expect(paymentCreateCalls[0].coefficient).toBe(expectedCoeff);
    }
  });

  it('exits on the seventh request without closing the active shift', async () => {
    const shift = { findFirst: vi.fn().mockResolvedValue({ id: 'shift-1' }), update: vi.fn() };
    const session = { updateMany: vi.fn().mockResolvedValue({ count: 1 }) };
    const service = new EmployeesService({ shift, session } as any, { log: vi.fn() } as any);
    const auth = { sessionId: 'session-1', employeeId: 'employee-1', employeeName: 'Сотрудник', role: EmployeeRole.EMPLOYEE };

    for (let attempt = 0; attempt < 6; attempt++) {
      await expect(service.logout(auth)).rejects.toThrow('Выход невозможен');
    }
    expect(session.updateMany).not.toHaveBeenCalled();
    await expect(service.logout(auth)).resolves.toEqual({ loggedOut: true });
    expect(session.updateMany).toHaveBeenCalledTimes(1);
    expect(shift.update).not.toHaveBeenCalled();
  });

  it('enforces password auth, logout revocation, and IDOR protections across shifts', async () => {
    // 1. Password auth + logout revocation
    const updateManyMock = vi.fn().mockResolvedValue({ count: 1 });
    const empService = new EmployeesService(
      {
        employee: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'emp1',
            displayName: 'Admin',
            role: EmployeeRole.ADMIN,
            isActive: true,
            passwordHash: hashEmployeePassword('secret123'),
            shifts: [],
          }),
        },
        session: {
          create: vi.fn().mockResolvedValue({ id: 'sess1' }),
          updateMany: updateManyMock,
        },
      } as any,
      { log: vi.fn() } as any,
    );

    await expect(empService.selectEmployee('emp1', { password: 'wrong' })).rejects.toThrow(
      'Неверный пароль сотрудника',
    );
    const loginRes = await empService.selectEmployee('emp1', { password: 'secret123' });
    expect(loginRes.sessionToken).toBeTruthy();

    const revoked: string[] = [];
    const sub = empService.revokedSessions$.subscribe((sid) => revoked.push(sid));
    await empService.logout({
      sessionId: 'sess1',
      employeeId: 'emp1',
      employeeName: 'Admin',
      role: EmployeeRole.ADMIN,
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect(updateManyMock).toHaveBeenCalled();
    expect(revoked).toEqual(['sess1']);
    sub.unsubscribe();

    // 2. Shift statistics IDOR protection
    const shiftsService = new ShiftsService(
      {
        shift: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'sh-other',
            employeeId: 'emp2',
            status: 'FINISHED',
            shiftPeriod: 'MORNING',
            startedAt: new Date(),
            endedAt: new Date(),
            employee: { id: 'emp2', displayName: 'Other' },
            breaks: [],
          }),
        },
        systemSettings: { findFirst: vi.fn().mockResolvedValue({ timezone: 'Europe/Moscow' }) },
        sheetOrder: { findMany: vi.fn().mockResolvedValue([]) },
      } as any,
      {} as any,
    );
    await expect(
      shiftsService.getShiftSummary('sh-other', {
        sessionId: 's1',
        employeeId: 'emp1',
        employeeName: 'Emp1',
        role: EmployeeRole.EMPLOYEE,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow('Нет доступа к статистике чужой смены');

  });

  it('returns empty list when manager filters by current shift for employee without active shift', async () => {
    const findManyOrders = vi.fn().mockResolvedValue([]);
    const service = new SheetOrdersService(
      {
        shift: { findFirst: vi.fn().mockResolvedValue(null) },
        sheetOrder: { findMany: findManyOrders },
        orderMerchantConfig: { findMany: vi.fn().mockResolvedValue([]) },
      } as any,
      {} as any,
    );
    const res = await service.list(
      {
        sessionId: 's1',
        employeeId: 'adm1',
        employeeName: 'Admin',
        role: EmployeeRole.ADMIN,
        expiresAt: new Date(Date.now() + 60_000),
      },
      { shiftId: 'current', employeeId: 'emp-idle' },
    );
    expect(res.noActiveShift).toBe(true);
    expect(res.items).toEqual([]);
    expect(findManyOrders.mock.calls[0]?.[0]?.where?.id).toBe('00000000-0000-0000-0000-000000000000');
  });
});
