import type { SheetOrderDto } from '@processing/shared';
import { newReceiptRecipient } from './receiptInput';

export function reportRecipients(order: SheetOrderDto) {
  const recipients = order.phones.length ? order.phones : [order];
  const phones = recipients.map((r) => (r.phone ?? '').replace(/\D/g, ''));
  const names = order.phones.length
    ? order.phones.map((r) => newReceiptRecipient(order, r.id).fullName?.trim())
    : [order.fullName?.trim()];
  // Сохраняем позиции, чтобы ФИО второго получателя не попало к первому номеру.
  const join = (values: (string | undefined)[]) =>
    values.some(Boolean) ? values.map((v) => v || 'не указано').join(' - ') : '';
  return { phones: join(phones), names: join(names) };
}

/**
 * Преобразует 0-based индекс столбца (0 = A, 18 = S, 25 = Z, ...) в букву столбца Excel/Google Sheets.
 */
function colIndexToLetter(idx: number): string {
  let n = idx;
  let res = '';
  while (n >= 0) {
    res = String.fromCharCode((n % 26) + 65) + res;
    n = Math.floor(n / 26) - 1;
  }
  return res;
}

const RUB_PAYMENT_COLS = [
  'S', 'Z', 'AG', 'AN', 'AU', 'BB', 'BI', 'BP', 'BW', 'CD',
  'CK', 'CR', 'CY', 'DF', 'DM', 'DT', 'EA', 'EH', 'EO', 'EV',
];
const EFF_PAYMENT_COLS = [
  'X', 'AE', 'AL', 'AS', 'AZ', 'BG', 'BN', 'BU', 'CB', 'CI',
  'CP', 'CW', 'DD', 'DK', 'DR', 'DY', 'EF', 'EM', 'ET', 'FA',
];

const cellRef = (col: string) => `INDIRECT("${col}"&ROW())`;

/**
 * Формирует TSV-строки только с заявками (без левого столбца итогов, без шапки и без колонки «Номер»)
 * для прямой вставки (Ctrl+V) в существующую Google Таблицу начиная со столбца «ID Заявки» (D).
 * В формульные колонки (USDT, Остаток, Прибыль, Коэф и эффективные $) подставляются живые формулы Google Sheets.
 */
export function formatSheetOrdersForClipboard(orders: SheetOrderDto[]): string {
  const cleanCell = (v: unknown): string =>
    String(v ?? '')
      .replace(/[\t\r\n]+/g, ' ')
      .trim();

  const fmtNum = (v: string | number | null | undefined): string => {
    if (v === null || v === undefined || v === '') return '';
    const num = Number(v);
    if (!Number.isFinite(num)) return '';
    return String(num).replace('.', ',');
  };

  const usdtFormula = `=IFERROR(${cellRef('M')}/${cellRef('L')};"")`;
  const remainingFormula = `=${cellRef('M')}-SUM(${RUB_PAYMENT_COLS.map(cellRef).join(';')})`;
  const gross = `=${cellRef('N')}-SUM(${EFF_PAYMENT_COLS.map(cellRef).join(';')})`;
  const reserve = `IF(${cellRef('O')}>0;${cellRef('O')}/${cellRef('L')};0)`;
  const profitFormula = `${gross}-IF(OR(${cellRef('Q')}="Нерелиз";${cellRef('Q')}="Передача Заявки";${cellRef('Q')}="Принятая заявка");${reserve};0)`;

  return orders
    .map((o) => {
      const { phones, names } = reportRecipients(o);

      // Excel formulas use the original status names in column Q.
      const workflowName = o.statusWorkflowName ?? o.statusName ?? '';
      const statusLabel =
        workflowName.trim().toLowerCase() === 'передача заявки'
          ? 'Передача Заявки'
          : workflowName;

      const baseCols: Array<string | number> = [
        o.externalId ?? '',
        o.sourceName ?? '',
        o.accountName ?? '',
        o.telegram ?? '',
        o.telegramId ?? '',
        phones,
        names.replace(/^[=+@-]/, "'$&"),
        o.bankName ?? '',
        Number(o.rate) > 0 ? fmtNum(o.rate) : '',
        fmtNum(o.rubAmount),
        usdtFormula,
        remainingFormula,
        o.handoverState === 'TRANSFERRED' || o.handoverState === 'OPEN' || o.handoverState === 'ASSIGNED'
          ? `${gross}-${reserve}`
          : profitFormula,
        statusLabel,
        '', // «Время мин» — пусто, без комментариев
      ];

      const payCols: Array<string | number> = [];
      for (let i = 0; i < o.payments.length; i++) {
        const p = o.payments[i]!;
        const startIdx = 18 + i * 7; // S = 18 (0-based)
        const dollarCol = colIndexToLetter(startIdx + 1); // T, AA, AH...
        const coefCol = colIndexToLetter(startIdx + 4); // W, AD, AK... (видимая колонка Коэф!)

        const coefVal =
          p.coefficient !== null && p.coefficient !== undefined ? fmtNum(p.coefficient) : '';
        const effFormula = `=IFERROR(${cellRef(dollarCol)}*${cellRef(coefCol)};0)`;

        payCols.push(
          fmtNum(p.rubAmount),
          fmtNum(p.usdtAmount),
          p.merchantName ?? '',
          '', // скрытая колонка V / AC / AJ...
          coefVal, // видимая колонка Коэф: W / AD / AK...
          effFormula, // скрытая колонка X / AE / AL... (для расчёта прибыли)
          '', // скрытая колонка Y / AF / AM...
        );
      }

      return [...baseCols, ...payCols].map(cleanCell).join('\t');
    })
    .join('\n');
}
