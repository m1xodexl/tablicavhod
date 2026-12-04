import { EmployeeRole, PrismaClient, ShiftStatus } from '@prisma/client';
import { calculateSheetOrderTotals } from '@processing/shared';
import { createHash } from 'node:crypto';

const prisma = new PrismaClient();

function uuid(prefix: string, index: number): string {
  const hex = createHash('sha256').update(`refactor:${prefix}:${index}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function main() {
  await prisma.systemSettings.upsert({
    where: { id: uuid('sysset', 1) },
    update: {},
    create: { id: uuid('sysset', 1), timezone: 'Europe/Moscow', rubPrecision: 2, usdtPrecision: 4, ratePrecision: 4 },
  });
  const empDefs: Array<{ name: string; role: EmployeeRole }> = [
    { name: 'Алексей Соколов', role: EmployeeRole.ADMIN },
    { name: 'Мария Кузнецова', role: EmployeeRole.TEAM_LEAD },
    { name: 'Дмитрий Волков', role: EmployeeRole.EMPLOYEE },
    { name: 'Илья Морозов', role: EmployeeRole.EMPLOYEE },
    { name: 'Анна Новикова', role: EmployeeRole.EMPLOYEE },
    { name: 'Екатерина Смирнова', role: EmployeeRole.EMPLOYEE },
  ];
  for (let i = 0; i < empDefs.length; i++) {
    const def = empDefs[i]!;
    const existing = await prisma.employee.findFirst({ where: { displayName: def.name } });
    if (existing) continue;
    await prisma.employee.create({
      data: { id: uuid('emp', i + 1), displayName: def.name, role: def.role, isActive: true },
    });
  }
  await seedDictionariesAndSheetOrders();
}
async function seedDictionariesAndSheetOrders() {
  const categoryDefs = [
    { name: 'Мерч', profitPercent: '2.0000', color: 'blue', sortOrder: 1 },
    { name: 'Мейкер', profitPercent: '1.5000', color: 'indigo', sortOrder: 2 },
    { name: 'Постоянник', profitPercent: '1.0000', color: 'emerald', sortOrder: 3 },
    { name: 'Паблик', profitPercent: '2.5000', color: 'amber', sortOrder: 4 },
    { name: 'Реферал', profitPercent: '1.2000', color: 'purple', sortOrder: 5 },
  ];

  const categories = [];
  for (let i = 0; i < categoryDefs.length; i++) {
    const c = categoryDefs[i]!;
    categories.push(
      await prisma.orderCategory.upsert({
        where: { name: c.name },
        update: {},
        create: { id: uuid('cat', i + 1), ...c, isActive: true },
      }),
    );
  }

  const statusDefs = [
    { name: 'Релиз', color: 'green', sortOrder: 1 },
    { name: 'Нерелиз', color: 'yellow', sortOrder: 2 },
    { name: 'Передача заявки', color: 'purple', sortOrder: 3 },
  ];

  const statuses = [];
  for (let i = 0; i < statusDefs.length; i++) {
    const s = statusDefs[i]!;
    statuses.push(
      await prisma.orderStatusConfig.upsert({
        where: { workflowName: s.name },
        update: {},
        create: { workflowName: s.name, id: uuid('status', i + 1), ...s, isActive: true },
      }),
    );
  }

  const sourceDefs = [
    { name: 'Bybit Мерч', personalProfitPercent: '20.0000', color: 'amber', sortOrder: 1 },
    { name: 'Bybit Мейкер', personalProfitPercent: '20.0000', color: 'blue', sortOrder: 2 },
    { name: 'Новый Bybit', personalProfitPercent: '20.0000', color: 'cyan', sortOrder: 3 },
    { name: 'HTX Мерч', personalProfitPercent: '20.0000', color: 'emerald', sortOrder: 4 },
    { name: 'HTX Мейкер', personalProfitPercent: '20.0000', color: 'teal', sortOrder: 5 },
    { name: 'TT', personalProfitPercent: '20.0000', color: 'indigo', sortOrder: 6 },
    { name: 'Постоянник', personalProfitPercent: '5.0000', color: 'green', sortOrder: 7 },
    { name: 'Другая', personalProfitPercent: '20.0000', color: 'slate', sortOrder: 8 },
    { name: 'Паблик', personalProfitPercent: '20.0000', color: 'purple', sortOrder: 9 },
    { name: 'Реферал', personalProfitPercent: '20.0000', color: 'pink', sortOrder: 10 },
  ];

  const sources = [];
  for (let i = 0; i < sourceDefs.length; i++) {
    const src = sourceDefs[i]!;
    sources.push(
      await prisma.orderSourceConfig.upsert({
        where: { name: src.name },
        update:
          process.env.FORCE_RESET_SEED_RATES === 'true'
            ? { personalProfitPercent: src.personalProfitPercent }
            : {},
        create: { id: uuid('source', i + 1), ...src, isActive: true },
      }),
    );
  }

  const accountDefs = [
    { name: 'Bybit Arzy', color: 'amber', sortOrder: 1 },
    { name: 'BB Black and', color: 'blue', sortOrder: 2 },
    { name: 'BB Taba_Taba', color: 'indigo', sortOrder: 3 },
    { name: 'Bybit Levashi', color: 'cyan', sortOrder: 4 },
    { name: 'HTX MagicAlex (Дарина)', color: 'emerald', sortOrder: 5 },
    { name: 'Bybit Mag1cpie', color: 'amber', sortOrder: 6 },
    { name: 'Bybit Mag1cpie_', color: 'amber', sortOrder: 7 },
    { name: 'Bybit ALEX_EXCHANGE', color: 'blue', sortOrder: 8 },
    { name: 'Bybit Mr.Mag1c (бб4)', color: 'indigo', sortOrder: 9 },
    { name: 'Bybit Magic_change', color: 'purple', sortOrder: 10 },
    { name: 'Bybit Mrs_Mag1c (10)', color: 'purple', sortOrder: 11 },
    { name: 'Bybit fedos48', color: 'amber', sortOrder: 12 },
    { name: 'Bybit MikiSN', color: 'blue', sortOrder: 13 },
    { name: 'Bybit Honeycard', color: 'amber', sortOrder: 14 },
    { name: 'Bybit Vavegate', color: 'cyan', sortOrder: 15 },
    { name: 'Bybit MsMagic (Рыжий)', color: 'amber', sortOrder: 16 },
    { name: 'HTX (Семен 2)', color: 'emerald', sortOrder: 17 },
    { name: 'HTX Fedos48', color: 'teal', sortOrder: 18 },
    { name: 'HTX Alex_Team', color: 'emerald', sortOrder: 19 },
    { name: 'HTX Рыжий', color: 'teal', sortOrder: 20 },
    { name: 'HTX ALEX_ONLINE', color: 'emerald', sortOrder: 21 },
    { name: 'BB Монетный Двор', color: 'indigo', sortOrder: 22 },
    { name: 'BB CorsairMonkey', color: 'blue', sortOrder: 23 },
    { name: 'BB Mcorn', color: 'blue', sortOrder: 24 },
    { name: 'HTX Ярослав', color: 'teal', sortOrder: 25 },
    { name: 'BB 6 Mrs.Mag1c', color: 'purple', sortOrder: 26 },
  ];

  const accounts = [];
  for (let i = 0; i < accountDefs.length; i++) {
    const acc = accountDefs[i]!;
    accounts.push(
      await prisma.orderAccountConfig.upsert({
        where: { name: acc.name },
        update: { sortOrder: acc.sortOrder, isActive: true },
        create: { id: uuid('account_vhod', i + 1), ...acc, isActive: true },
      }),
    );
  }

  // Переносим старые тестовые ссылки с сокращённых имён на точные из таблицы и убираем лишние
  const legacyAccMap: Record<string, string> = {
    Bybit: 'Bybit Arzy',
    'Bybit 2': 'Bybit Levashi',
    HTX: 'HTX MagicAlex (Дарина)',
    'HTX 2': 'HTX (Семен 2)',
    'BB Black': 'BB Black and',
    'BB Taba': 'BB Taba_Taba',
    'HTX Mag': 'HTX MagicAlex (Дарина)',
    'Другой аккаунт': 'Bybit Arzy',
  };
  for (const [oldName, newName] of Object.entries(legacyAccMap)) {
    const oldAcc = await prisma.orderAccountConfig.findUnique({ where: { name: oldName } });
    const newAcc = accounts.find((a) => a.name === newName);
    if (oldAcc && newAcc) {
      await prisma.sheetOrder.updateMany({
        where: { accountId: oldAcc.id },
        data: { accountId: newAcc.id, accountName: newAcc.name },
      });
      await prisma.orderAccountConfig.delete({ where: { id: oldAcc.id } }).catch(() => {});
    }
  }

  const bankDefs = [
    { name: 'Т-Банк', color: 'yellow', sortOrder: 1 },
    { name: 'СберБанк', color: 'green', sortOrder: 2 },
    { name: 'Альфа-Банк', color: 'red', sortOrder: 3 },
    { name: 'ВТБ', color: 'blue', sortOrder: 4 },
    { name: 'Ozon банк', color: 'cyan', sortOrder: 5 },
    { name: 'Другой', color: 'slate', sortOrder: 6 },
  ];

  const banks = [];
  for (let i = 0; i < bankDefs.length; i++) {
    const bank = bankDefs[i]!;
    banks.push(
      await prisma.orderBankConfig.upsert({
        where: { name: bank.name },
        update: { sortOrder: bank.sortOrder, color: bank.color, isActive: true },
        create: { id: uuid('bank_vhod', i + 1), ...bank, isActive: true },
      }),
    );
  }

  // Объединяем Сбер -> СберБанк, Ozon Банк -> Ozon банк, Другое -> Другой
  const legacyBankMap: Record<string, string> = {
    Сбер: 'СберБанк',
    'Ozon Банк': 'Ozon банк',
    Другое: 'Другой',
  };
  for (const [oldName, newName] of Object.entries(legacyBankMap)) {
    const oldB = await prisma.orderBankConfig.findUnique({ where: { name: oldName } });
    const newB = banks.find((b) => b.name === newName);
    if (oldB && newB) {
      await prisma.sheetOrder.updateMany({ where: { bankId: oldB.id }, data: { bankId: newB.id, bankName: newB.name } });
      await prisma.sheetOrderPhone.updateMany({ where: { bankId: oldB.id }, data: { bankId: newB.id, bankName: newB.name } });
      await prisma.sheetPayment.updateMany({ where: { bankId: oldB.id }, data: { bankId: newB.id, bankName: newB.name } });
      await prisma.orderBankConfig.delete({ where: { id: oldB.id } }).catch(() => {});
    }
  }

  const orderMerchantDefs = [
    { name: '7X_0865', groupName: '7X', coefficient: '0.8650', color: 'blue' },
    { name: '7X_098', groupName: '7X', coefficient: '0.9800', color: 'blue' },
    { name: 'Своя', groupName: 'Треугол', coefficient: '1.0000', color: 'emerald' },
    { name: 'Треугол', groupName: 'Треугол', coefficient: '1.0000', color: 'amber' },
    { name: 'Ikra_0868', groupName: 'Ikra', coefficient: '0.8680', color: 'indigo' },
    { name: 'Ikra_0925', groupName: 'Ikra', coefficient: '0.9250', color: 'indigo' },
    { name: 'Paylord Stellar', groupName: 'Paylord', coefficient: '0.9450', color: 'purple' },
    { name: 'Paylord Eon', groupName: 'Paylord', coefficient: '0.9400', color: 'purple' },
    { name: 'Paylord Mesa', groupName: 'Paylord', coefficient: '0.9200', color: 'purple' },
    { name: 'Paylord Bloom', groupName: 'Paylord', coefficient: '0.9400', color: 'purple' },
    { name: 'PayLord Apex', groupName: 'Paylord', coefficient: '0.9400', color: 'purple' },
    { name: 'PayLord Zenith', groupName: 'Paylord', coefficient: '0.9200', color: 'purple' },
    { name: 'PayLord Check 7,5%', groupName: 'Paylord', coefficient: '0.9250', color: 'cyan' },
    { name: 'PayLord Check 8,5%', groupName: 'Paylord', coefficient: '0.9150', color: 'cyan' },
    { name: 'Montera', groupName: 'Montera', coefficient: '1.0000', color: 'teal' },
    { name: 'Flowdex', groupName: 'Flowdex', coefficient: '1.0000', color: 'teal' },
    { name: '911', groupName: '911', coefficient: '1.0000', color: 'red' },
    { name: 'Black Lemon 8%', groupName: 'Black Lemon', coefficient: '0.9200', color: 'slate' },
    { name: 'Black Lemon 8,5%', groupName: 'Black Lemon', coefficient: '0.9150', color: 'slate' },
    { name: 'PayFast +8% Rapira', groupName: 'PayFast', coefficient: '1.0000', color: 'amber' },
    { name: 'mob.com rapira +3%', groupName: 'mob.com', coefficient: '1.0300', color: 'green' },
    { name: 'Serena +8% Rapira', groupName: 'PayIn MT', coefficient: '0.9250', color: 'blue' },
    { name: 'Syndicate +8%', groupName: 'Syndicate', coefficient: '0.9200', color: 'indigo' },
    { name: 'de Luca', groupName: 'de Luca', coefficient: '0.8800', color: 'pink' },
    { name: 'Caruso', groupName: 'Caruso', coefficient: '0.8800', color: 'purple' },
    { name: 'Creta', groupName: 'Creta', coefficient: '0.8650', color: 'cyan' },
  ];

  for (let i = 0; i < orderMerchantDefs.length; i++) {
    const m = orderMerchantDefs[i]!;
    const isApex = m.name === 'PayLord Apex';
    const nightCoef = isApex ? '0.9400' : m.coefficient;
    const morningCoef = isApex ? '0.9450' : m.coefficient;
    const eveningCoef = isApex ? '0.9450' : m.coefficient;
    await prisma.orderMerchantConfig.upsert({
      where: { name: m.name },
      update:
        process.env.FORCE_RESET_SEED_RATES === 'true'
          ? {
              groupName: m.groupName,
              coefficient: m.coefficient,
              nightCoefficient: nightCoef,
              morningCoefficient: morningCoef,
              eveningCoefficient: eveningCoef,
            }
          : {},
      create: {
        id: uuid('omerch', i + 200),
        name: m.name,
        groupName: m.groupName,
        coefficient: m.coefficient,
        nightCoefficient: nightCoef,
        morningCoefficient: morningCoef,
        eveningCoefficient: eveningCoef,
        defaultRate: '90.0000',
        color: m.color,
        sortOrder: i + 1,
        isActive: true,
      },
    });
  }

  const existingOrders = await prisma.sheetOrder.findMany({
    include: { phones: true },
    orderBy: [{ createdAt: 'asc' }, { orderNumber: 'asc' }],
  });
  if (existingOrders.length > 0) {
    // Backfill dailyDate/dailyNumber, accountId, bankId & initial phone rows if needed
    const dayCounters = new Map<string, number>();
    for (const o of existingOrders) {
      const dateStr = o.createdAt.toISOString().slice(0, 10);
      const nextNum = (dayCounters.get(dateStr) ?? 0) + 1;
      dayCounters.set(dateStr, nextNum);

      const matchedAccount = o.accountId
        ? accounts.find((a) => a.id === o.accountId)
        : accounts[o.orderNumber % accounts.length];
      const matchedBank = o.bankId
        ? banks.find((b) => b.id === o.bankId)
        : banks.find((b) => b.name === o.bankName) ?? banks.find((b) => b.name === 'Другое');

      await prisma.sheetOrder.update({
        where: { id: o.id },
        data: {
          dailyDate: dateStr,
          dailyNumber: nextNum,
          ...(o.accountId ? {} : matchedAccount ? { accountId: matchedAccount.id, accountName: matchedAccount.name } : {}),
          ...(o.bankId ? {} : matchedBank ? { bankId: matchedBank.id } : {}),
        },
      });

      if (o.phones.length === 0 && o.phone) {
        await prisma.sheetOrderPhone.create({
          data: {
            sheetOrderId: o.id,
            phone: o.phone,
            bankId: matchedBank?.id ?? null,
            bankName: o.bankName ?? matchedBank?.name ?? null,
            sortOrder: 0,
          },
        });
      }
    }
    return;
  }

  const employees = await prisma.employee.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
  const volkov = employees.find((e) => e.displayName === 'Дмитрий Волков') ?? employees[0];
  if (!volkov) return;

  let activeShift = await prisma.shift.findFirst({
    where: { employeeId: volkov.id, status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] } },
  });
  if (!activeShift) {
    activeShift = await prisma.shift.create({
      data: {
        id: uuid('shift_sheet', 1),
        employeeId: volkov.id,
        status: ShiftStatus.WORKING,
        startedAt: new Date(Date.now() - 2 * 3600_000),
      },
    });
  }

  const sampleRows = [
    {
      externalId: 'BYB-984120',
      accountName: 'Main_Merch_01',
      telegram: '@ivanov_pay',
      phone: '+7 916 540-12-88',
      fullName: 'Иванов Сергей Петрович',
      bankName: 'Т-Банк',
      rate: '91.5000',
      rubAmount: '150000.00',
      catIdx: 0,
      srcIdx: 0,
      stIdx: 0,
      payments: [
        { rubAmount: '100000.00', rate: '91.5000', bankName: 'Т-Банк', requisite: '5536 91** **** 8841', comment: 'Первый транш' },
        { rubAmount: '50000.00', rate: '91.5000', bankName: 'Т-Банк', requisite: '5536 91** **** 8841', comment: 'Доплата' },
      ],
    },
    {
      externalId: 'BYB-984155',
      accountName: 'Maker_Desk_02',
      telegram: '@petrov_k',
      phone: '+7 903 211-44-09',
      fullName: 'Петров Кирилл Андреевич',
      bankName: 'Сбербанк',
      rate: '91.2000',
      rubAmount: '85000.00',
      catIdx: 1,
      srcIdx: 1,
      stIdx: 1,
      payments: [
        { rubAmount: '50000.00', rate: '91.2000', bankName: 'Сбербанк', requisite: '+7 (900) ***-**-18', comment: 'Частичный перевод' },
      ],
    },
    {
      externalId: 'HTX-551029',
      accountName: 'HTX_Pro_01',
      telegram: '@alex_client',
      phone: '+7 926 778-90-11',
      fullName: 'Смирнов Алексей Викторович',
      bankName: 'Альфа-Банк',
      rate: '92.0000',
      rubAmount: '220000.00',
      catIdx: 0,
      srcIdx: 3,
      stIdx: 0,
      payments: [
        { rubAmount: '220000.00', rate: '92.0000', bankName: 'Альфа-Банк', requisite: '4154 28** **** 4012', comment: 'Полная оплата СБП' },
      ],
    },
    {
      externalId: 'REG-11042',
      accountName: 'Direct_VIP',
      telegram: '@vip_dmitry',
      phone: '+7 985 301-77-55',
      fullName: 'Козлов Дмитрий Олегович',
      bankName: 'ВТБ',
      rate: '90.8000',
      rubAmount: '300000.00',
      catIdx: 2,
      srcIdx: 6,
      stIdx: 2,
      payments: [
        { rubAmount: '150000.00', rate: '90.8000', bankName: 'ВТБ', requisite: '4081 7810 **** **** 3309', comment: 'Первая часть' },
      ],
    },
    {
      externalId: 'PUB-77301',
      accountName: 'Public_Desk',
      telegram: '@marina_s',
      phone: '+7 915 889-12-34',
      fullName: 'Соколова Марина Игоревна',
      bankName: 'Т-Банк',
      rate: '91.7500',
      rubAmount: '45000.00',
      catIdx: 3,
      srcIdx: 8,
      stIdx: 1,
      payments: [],
    },
    {
      externalId: 'REF-22019',
      accountName: 'Ref_Partner_03',
      telegram: '@nikita_ref',
      phone: '+7 999 441-00-22',
      fullName: 'Морозов Никита Сергеевич',
      bankName: 'Сбербанк',
      rate: '91.4000',
      rubAmount: '120000.00',
      catIdx: 4,
      srcIdx: 9,
      stIdx: 0,
      payments: [
        { rubAmount: '120000.00', rate: '91.4000', bankName: 'Сбербанк', requisite: '2202 20** **** 9910', comment: 'Закрыто одним чеком' },
      ],
    },
    {
      externalId: 'BYB-984210',
      accountName: 'New_Bybit_01',
      telegram: '@elena_v',
      phone: '+7 910 662-15-90',
      fullName: 'Васильева Елена Николаевна',
      bankName: 'Альфа-Банк',
      rate: '91.9000',
      rubAmount: '95000.00',
      catIdx: 1,
      srcIdx: 2,
      stIdx: 1,
      payments: [],
    },
    {
      externalId: 'TT-40918',
      accountName: 'TT_Desk_01',
      telegram: '@artem_tt',
      phone: '+7 977 123-45-67',
      fullName: 'Новиков Артём Павлович',
      bankName: 'Т-Банк',
      rate: '91.6000',
      rubAmount: '180000.00',
      catIdx: 0,
      srcIdx: 5,
      stIdx: 0,
      payments: [
        { rubAmount: '90000.00', rate: '91.6000', bankName: 'Т-Банк', requisite: '+7 (985) ***-**-73', comment: 'Чек 1' },
        { rubAmount: '90000.00', rate: '91.6000', bankName: 'Т-Банк', requisite: '+7 (985) ***-**-73', comment: 'Чек 2' },
      ],
    },
  ];

  for (let i = 0; i < sampleRows.length; i++) {
    const row = sampleRows[i]!;
    const cat = categories[row.catIdx]!;
    const src = sources[row.srcIdx]!;
    const st = statuses[row.stIdx]!;
    const paidSum = row.payments.reduce((acc, p) => acc + Number(p.rubAmount), 0).toFixed(2);
    const totals = calculateSheetOrderTotals({
      rubAmount: row.rubAmount,
      rate: row.rate,
      paidRub: paidSum,
      profitPercent: cat.profitPercent?.toString() ?? null,
    });

    const orderId = uuid('sheet_order', i + 1);
    await prisma.sheetOrder.create({
      data: {
        id: orderId,
        externalId: row.externalId,
        employeeId: volkov.id,
        shiftId: activeShift.id,
        categoryId: cat.id,
        sourceId: src.id,
        statusId: st.id,
        accountName: row.accountName,
        telegram: row.telegram,
        phone: row.phone,
        fullName: row.fullName,
        bankName: row.bankName,
        rate: row.rate,
        rubAmount: row.rubAmount,
        usdtAmount: totals.usdtAmount,
        paidRub: paidSum,
        remainingRub: totals.remainingRub,
        appliedProfitPercent: cat.profitPercent,
        profitRub: totals.profitRub,
        profitUsdt: totals.profitUsdt,
        payments: {
          create: row.payments.map((p, idx) => {
            const pTotals = calculateSheetOrderTotals({
              rubAmount: p.rubAmount,
              rate: p.rate,
              paidRub: '0',
              profitPercent: null,
            });
            return {
              id: uuid(`sheet_pay_${i}`, idx + 1),
              rubAmount: p.rubAmount,
              rate: p.rate,
              usdtAmount: pTotals.usdtAmount,
              bankName: p.bankName,
              requisite: p.requisite,
              comment: p.comment,
            };
          }),
        },
      },
    });
  }

  console.log('Seed: справочники (5 категорий, 3 статуса, 10 источников) и 8 заявок таблицы созданы.');
}

main()
  .catch((err) => {
    console.error('Ошибка seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
