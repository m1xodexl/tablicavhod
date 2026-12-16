import * as XLSX from 'xlsx';
import {
  type AdminShiftReportDetailDto,
  SHEET_SHIFT_PERIOD_LABELS,
  type SheetOrderDto,
  type SheetShiftSummaryDto,
  type ShiftSummaryDto,
  formatDateTime,
  formatDurationHuman,
} from '@processing/shared';

/**
 * Защита от CSV-инъекции формул (=, +, -, @, \t, \r), не искажающая обычные числа.
 */
export function sanitizeCsvCell(v: unknown): string {
  const str = String(v ?? '');
  if (str === '') return '';
  const isPlainNumber = typeof v === 'number' || /^-?\d+([.,]\d+)?$/.test(str.trim());
  if (!isPlainNumber && /^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function exportToCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]!);
  const escape = (v: unknown) => {
    const str = sanitizeCsvCell(v);
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.join(';'),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(';')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToXlsx(filename: string, rows: Record<string, unknown>[]): void {
  if (rows.length === 0) return;
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Export');
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/**
 * Экспорт отчёта смены в формате листа «2 отдел вход» (со сводным блоком слева,
 * полным набором колонок и блоками Платёж 1, Платёж 2, ...).
 */
export function exportSheetReportXlsx(
  orders: SheetOrderDto[],
  summary: SheetShiftSummaryDto | undefined,
  employeeName: string,
  filterLabel?: string,
): void {
  const maxPayments = Math.max(1, ...orders.map((o) => o.payments.length));

  const unreleasedUsdt = orders
    .filter((o) => (o.statusWorkflowName ?? o.statusName ?? '').toLowerCase().includes('нерелиз'))
    .reduce((acc, o) => acc + Number(o.usdtAmount), 0);

  const today = new Date().toLocaleDateString('ru-RU');

  // Заголовок таблицы (строка 2, колонка B = индекс 1; колонка A = левый блок итогов)
  const baseHeaders = [
    'Сотрудник',
    'Номер',
    'ID Заявки',
    'Откуда заявка',
    'Аккаунт',
    'Телеграм',
    'Телеграм ID',
    'Номер телефона',
    'ФИО',
    'Банк',
    'Курс',
    'Заявка Руб',
    'USDT',
    'Остаток',
    'Прибыль ($)',
    'Статус',
    'Комментарий',
  ];

  const paymentHeaders: string[] = [];
  for (let i = 1; i <= maxPayments; i++) {
    paymentHeaders.push(`Платёж ${i} (Рубли)`, `Платёж ${i} (Доллары)`, `Платёж ${i} (Площадка)`, `Платёж ${i} (Коэф)`);
  }

  const sheetRows: Array<Array<string | number>> = [];
  sheetRows.push([
    `Смена (${today}, Europe/Moscow${filterLabel ? ` · ${filterLabel}` : ''})`,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
  ]);
  sheetRows.push([...baseHeaders, ...paymentHeaders]);

  // Левый вертикальный блок итогов (колонка A) по формулам листа «2 Отдел Вход»
  const leftSummaryColumn: Array<string | number> = [
    employeeName,
    'Прибыль ($)',
    Number(summary?.totalProfitUsdt ?? 0),
    'Оборот $',
    Number(summary?.totalTurnoverUsdt ?? 0),
    'Оборот ₽',
    Number(summary?.closedRub ?? summary?.totalPaidRub ?? 0),
    'Спред (%)',
    Number(summary?.spreadPercent ?? 0),
    'Заявок (Релиз)',
    summary?.releasedOrdersCount ?? 0,
    'Чеков',
    summary?.paymentsCount ?? 0,
    'Нерелиз ($)',
    Number(summary?.unreleasedUsdt ?? unreleasedUsdt.toFixed(2)),
    'Прибыль с постов ($)',
    Number(summary?.postsProfitUsdt ?? 0),
    'Личная прибыль ($)',
    Number(summary?.totalPersonalProfitUsdt ?? 0),
    'Потеряшки (чеков)',
    summary?.lostPaymentsCount ?? 0,
    'Потеряшки (₽)',
    Number(summary?.lostPaymentsRub ?? 0),
  ];

  const totalRows = Math.max(orders.length, leftSummaryColumn.length);
  for (let r = 0; r < totalRows; r++) {
    const o = orders[r];
    const leftVal = leftSummaryColumn[r] ?? '';
    if (!o) {
      sheetRows.push([leftVal]);
      continue;
    }

    const phonesDisplay =
      o.phones.length > 0
        ? o.phones.map((p) => p.phone).join(', ')
        : (o.phone ?? '');

    const row: Array<string | number> = [
      leftVal,
      o.dailyNumber,
      o.externalId ?? '',
      o.sourceName ?? '',
      o.accountName ?? '',
      o.telegram ?? '',
      o.telegramId ?? '',
      phonesDisplay,
      o.fullName ?? '',
      o.bankName ?? '',
      Number(o.rate),
      Number(o.rubAmount),
      Number(o.usdtAmount),
      Number(o.remainingRub),
      Number(o.profitUsdt),
      o.statusName ?? '',
      o.comment ?? '',
    ];

    for (let pIdx = 0; pIdx < maxPayments; pIdx++) {
      const p = o.payments[pIdx];
      if (p) {
        const merchLabel = p.merchantName ?? [p.bankName, p.requisite].filter(Boolean).join(' · ');
        const statusTag = p.status === 'LOST' ? ' [ПОТЕРЯШКА]' : '';
        row.push(
          Number(p.rubAmount),
          Number(p.usdtAmount),
          `${merchLabel || 'Без площадки'}${statusTag}`,
          p.coefficient !== null && p.coefficient !== undefined ? Number(p.coefficient) : '',
        );
      } else {
        row.push('', '', '', '');
      }
    }
    sheetRows.push(row);
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 18 }, // Сотрудник / блок итогов
    { wch: 8 },  // Номер
    { wch: 18 }, // ID Заявки
    { wch: 16 }, // Откуда заявка
    { wch: 14 }, // Аккаунт
    { wch: 18 }, // Телеграм
    { wch: 14 }, // Телеграм ID
    { wch: 18 }, // Номер телефона
    { wch: 24 }, // ФИО
    { wch: 14 }, // Банк
    { wch: 10 }, // Курс
    { wch: 14 }, // Заявка Руб
    { wch: 12 }, // USDT
    { wch: 14 }, // Остаток
    { wch: 14 }, // Статус
    { wch: 24 }, // Комментарий
    ...Array.from({ length: maxPayments * 4 }, () => ({ wch: 14 })),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '2 отдел вход');

  // Второй лист: аналитика по укрупнённым площадкам (мерчам) и источникам/постоянникам
  const analyticsRows: Array<Array<string | number>> = [
    ['Площадки / мерчи (укрупнённые группы СПР)', '', '', ''],
    ['Площадка', 'Чеков', 'Оборот $ (по коэф.)', 'Доля прибыли ($)'],
    ...(summary?.merchantStats ?? []).map((m) => [
      m.groupName,
      m.checksCount,
      Number(m.turnoverUsdt),
      Number(m.profitShareUsdt),
    ]),
    [],
    ['Источники и постоянники', '', '', '', '', '', '', '', ''],
    ['Источник', 'Ордеров', 'Оборот $', 'Прибыль $', 'Личная $', 'Спред %', '% оборота', '% прибыли', 'Прибыль/ордер'],
    ...(summary?.sourceStats ?? []).map((s) => [
      s.sourceName,
      s.ordersCount,
      Number(s.turnoverUsdt),
      Number(s.profitUsdt),
      Number(s.personalProfitUsdt),
      Number(s.spreadPercent),
      Number(s.turnoverSharePercent),
      Number(s.profitSharePercent),
      Number(s.profitPerOrderUsdt),
    ]),
  ];
  const wsAnalytics = XLSX.utils.aoa_to_sheet(analyticsRows);
  XLSX.utils.book_append_sheet(wb, wsAnalytics, 'Аналитика');


  XLSX.writeFile(wb, `otchet-vhod-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * Экспорт отчёта завершённой смены (сотрудник, период, начало, завершение, длительность, часовой пояс).
 */
export function exportShiftSummaryXlsx(report: ShiftSummaryDto): void {
  const tz = report.timezone || 'Europe/Moscow';
  const periodLabel = report.shiftPeriod
    ? SHEET_SHIFT_PERIOD_LABELS[report.shiftPeriod]
    : 'Требует проверки';

  const rows = [
    { Показатель: 'Сотрудник', Значение: report.employeeName },
    { Показатель: 'Выбранный период смены', Значение: periodLabel },
    { Показатель: 'Часовой пояс', Значение: tz },
    {
      Показатель: `Дата и время начала (${tz})`,
      Значение: formatDateTime(report.startedAt, tz, 'datetime'),
    },
    {
      Показатель: `Дата и время завершения (${tz})`,
      Значение: report.endedAt ? formatDateTime(report.endedAt, tz, 'datetime') : 'Не завершена',
    },
    { Показатель: 'Общая длительность смены', Значение: formatDurationHuman(report.durationSeconds) },
    { Показатель: 'Заявок (Вход)', Значение: report.sheetOrdersCount ?? 0 },
    { Показатель: 'Оборот заявок (RUB)', Значение: report.sheetOrdersRub ?? '0.00' },
    { Показатель: 'Объём заявок (USDT)', Значение: report.sheetOrdersUsdt ?? '0.0000' },
    { Показатель: 'Прибыль по заявкам (USDT)', Значение: report.sheetOrdersProfitUsdt ?? '0.0000' },
    ...(report.underfillRub == null ? [] : [
      { Показатель: 'Недоливы (RUB)', Значение: report.underfillRub },
      { Показатель: 'Переливы (RUB)', Значение: report.overfillRub ?? '0.00' },
    ]),
  ];

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 42 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Отчёт смены');
  const datePart = report.startedAt.slice(0, 10);
  const safeName = report.employeeName.replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Отчёт_смены_${safeName}_${datePart}.xlsx`);
}

/**
 * Экспорт детального отчёта смены для администратора (совпадает с предпросмотром).
 */
export function exportAdminShiftReportXlsx(detail: AdminShiftReportDetailDto): void {
  const { shift, summary, orders } = detail;
  const tz = shift.timezone || 'Europe/Moscow';
  const periodLabel = shift.shiftPeriod
    ? SHEET_SHIFT_PERIOD_LABELS[shift.shiftPeriod]
    : 'Требует проверки';

  const summaryRows = [
    { Показатель: 'Сотрудник', Значение: shift.employeeName },
    { Показатель: 'Период смены', Значение: periodLabel },
    { Показатель: 'Часовой пояс', Значение: tz },
    { Показатель: `Начало (${tz})`, Значение: formatDateTime(shift.startedAt, tz, 'datetime') },
    {
      Показатель: `Завершение (${tz})`,
      Значение: shift.endedAt ? formatDateTime(shift.endedAt, tz, 'datetime') : '—',
    },
    { Показатель: 'Общая длительность', Значение: formatDurationHuman(shift.durationSeconds) },
    { Показатель: 'Заявок', Значение: summary.ordersCount },
    { Показатель: 'Релизов', Значение: summary.releasedOrdersCount },
    { Показатель: 'Платежей (чеков)', Значение: summary.paymentsCount },
    { Показатель: 'Потеряшек (чеков)', Значение: summary.lostPaymentsCount },
    { Показатель: 'Потеряшек (RUB)', Значение: summary.lostPaymentsRub },
    { Показатель: 'Закрыто потеряшек за смену', Значение: detail.lostClosures.length },
    { Показатель: 'Закрыто потеряшек RUB', Значение: detail.lostClosures.reduce((a, c) => a + Number(c.rubAmount), 0).toFixed(2) },
    { Показатель: 'Закрыто потеряшек USDT', Значение: detail.lostClosures.reduce((a, c) => a + Number(c.usdtAmount), 0).toFixed(4) },
    { Показатель: 'Оборот RUB (закрыто)', Значение: summary.closedRub },
    { Показатель: 'Оборот USDT', Значение: summary.totalTurnoverUsdt },
    { Показатель: 'Остаток RUB', Значение: summary.totalRemainingRub },
    ...(summary.underfillRub == null ? [] : [
      { Показатель: 'Недоливы (RUB)', Значение: summary.underfillRub },
      { Показатель: 'Переливы (RUB)', Значение: summary.overfillRub ?? '0.00' },
    ]),
    {
      Показатель: summary.incompleteOrdersCount > 0 ? 'Прибыль USDT (НЕПОЛНЫЙ РАСЧЁТ)' : 'Прибыль USDT',
      Значение: summary.totalProfitUsdt,
    },
    { Показатель: 'Спред %', Значение: summary.spreadPercent },
    {
      Показатель: 'Заявок с неполным расчётом',
      Значение: summary.incompleteOrdersCount,
    },
  ];

  const orderRows: Array<Record<string, string | number>> = [];
  for (const o of orders) {
    if (o.payments.length === 0) {
      orderRows.push({
        '№ заявки': o.dailyNumber,
        'ID заявки': o.externalId ?? `#${o.orderNumber}`,
        'Статус заявки': o.statusName ?? '—',
        'Курс': Number(o.rate),
        'Сумма RUB': Number(o.rubAmount),
        'Оплачено RUB': Number(o.paidRub),
        'Остаток RUB': Number(o.remainingRub),
        'Прибыль USDT': Number(o.profitUsdt),
        'Расчёт': o.hasIncompleteCalculation ? 'Неполный расчёт' : 'Полный',
        'Платёж RUB': '',
        'Платёж USDT': '',
        'Площадка': '',
        'Коэф.': '',
        'Статус платежа': '',
      });
    } else {
      o.payments.forEach((p, idx) => {
        orderRows.push({
          '№ заявки': o.dailyNumber,
          'ID заявки': o.externalId ?? `#${o.orderNumber}`,
          'Статус заявки': o.statusName ?? '—',
          'Курс': Number(o.rate),
          'Сумма RUB': idx === 0 ? Number(o.rubAmount) : '',
          'Оплачено RUB': idx === 0 ? Number(o.paidRub) : '',
          'Остаток RUB': idx === 0 ? Number(o.remainingRub) : '',
          'Прибыль USDT': idx === 0 ? Number(o.profitUsdt) : '',
          'Расчёт': o.hasIncompleteCalculation ? 'Неполный расчёт' : 'Полный',
          'Платёж RUB': Number(p.rubAmount),
          'Платёж USDT': Number(p.usdtAmount),
          'Площадка': p.merchantName ?? 'Не задана',
          'Коэф.': p.coefficient !== null ? Number(p.coefficient) : 'Нет',
          'Статус платежа': p.status === 'LOST' ? 'Потеряшка' : 'Проведён',
        });
      });
    }
  }

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 36 }, { wch: 28 }];

  const wsOrders = XLSX.utils.json_to_sheet(
    orderRows.length > 0 ? orderRows : [{ Сообщение: 'Заявок в этой смене нет' }],
  );

  const analyticsRows: Array<Array<string | number>> = [
    ['Площадки / мерчи', 'Чеков', 'Оборот USDT', 'Доля прибыли USDT'],
    ...summary.merchantStats.map((m) => [
      m.groupName,
      m.checksCount,
      Number(m.turnoverUsdt),
      Number(m.profitShareUsdt),
    ]),
    [],
    ['Источники', 'Релизов (всего)', 'Оборот USDT', 'Прибыль USDT', 'Личная USDT', 'Спред %'],
    ...summary.sourceStats.map((s) => [
      s.sourceName,
      `${s.ordersCount} (${s.totalOrdersCount})`,
      Number(s.turnoverUsdt),
      Number(s.profitUsdt),
      Number(s.personalProfitUsdt),
      Number(s.spreadPercent),
    ]),
  ];
  const wsAnalytics = XLSX.utils.aoa_to_sheet(analyticsRows);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Сводка смены');
  XLSX.utils.book_append_sheet(wb, wsOrders, 'Заявки и платежи');
  XLSX.utils.book_append_sheet(wb, wsAnalytics, 'Аналитика');
  const closures = detail.lostClosures.map((c) => ({ 'Заявка': c.orderNumber, 'Закрыл': c.closedByName, 'Время': formatDateTime(c.closedAt, tz, 'datetime'), 'RUB': c.rubAmount, 'USDT': c.usdtAmount }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(closures.length ? closures : [{ 'Заявка': 'Закрытий нет' }]), 'Закрытые потеряшки');

  const datePart = shift.startedAt.slice(0, 10);
  const safeName = shift.employeeName.replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Отчёт_смены_${safeName}_${datePart}.xlsx`);
}

/**
 * Экспорт отчёта по передачкам для администратора: кто передал, кто забрал,
 * изначальный остаток при передаче, текущий остаток, статус («Релиз» / «Нерелиз»), комментарий и прибыль.
 */
export function exportHandoversReportXlsx(items: SheetOrderDto[], timezone = 'Europe/Moscow'): void {
  const rows = items.map((o) => ({
    '№ заявки': o.dailyNumber,
    'ID заявки': o.externalId ?? `#${o.orderNumber}`,
    'Статус сейчас': o.statusName ?? '—',
    'От кого передана': o.handoverFromEmployeeName ?? '—',
    'Передана': o.handoverInitiatedAt ? formatDateTime(o.handoverInitiatedAt, timezone, 'datetime') : '—',
    'Комментарий / причина': o.handoverComment ?? '',
    'Кто забрал': o.employeeName,
    'Забрана': o.handoverClaimedAt ? formatDateTime(o.handoverClaimedAt, timezone, 'datetime') : '—',
    'Смена получателя': SHEET_SHIFT_PERIOD_LABELS[o.shiftPeriod],
    'Сумма заявки (RUB)': Number(o.rubAmount),
    'Оплачено (RUB)': Number(o.paidRub),
    'Изначальный остаток при передаче (RUB)':
      o.handoverInitialRemainingRub !== null && o.handoverInitialRemainingRub !== undefined
        ? Number(o.handoverInitialRemainingRub)
        : Number(o.remainingRub),
    'Текущий остаток (RUB)': Number(o.remainingRub),
    'Прибыль (USDT)': Number(o.profitUsdt),
  }));

  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0 ? rows : [{ Сообщение: 'Забранных передачек за период нет' }],
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Отчёт по передачкам');
  XLSX.writeFile(wb, `Отчёт_по_передачкам_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export { formatSheetOrdersForClipboard } from './clipboard';
