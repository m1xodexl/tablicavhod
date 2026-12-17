export type QueryRow = { orderId: string; missing: boolean; cells: (string | number | null)[] };
export const headers = [
  'Дата',
  'Период',
  'Направление',
  'Смена',
  'Отдел',
  'Сотрудник',
  'Откуда заявка',
  'Реквизиты',
  'ФИО',
  'Банк',
  'Курс',
  'Заявка Руб',
  'Оплачено, USDT',
  'Остаток',
  'Прибыль',
  'Статус',
  'Время мин',
  'Эффективный курс',
  'Номер заявки',
  'Номер чека',
  'Чек, рубли',
  'Чек, курс',
  'Чек, площадка',
  'Чек, коэффициент площадки',
  'Чек, статус',
  'Чек, USDT',
  'Чек, USDT с учетом коэффициента площадки',
  'Чек, прибыль с учетом переплаты',
];
export function queryText(rows: QueryRow[], withHeaders: boolean) {
  function cell(x: string | number | null) {
    if (typeof x === 'number') return String(x).replace('.', ',');
    return (x ?? '')
      .replace(/[\t\r\n]+/g, ' ')
      .trim()
      .replace(/^([=+@-]|0\d|\d{16})/, "'$1");
  }
  return [...(withHeaders ? [headers] : []), ...rows.map((r) => r.cells)]
    .map((row) => row.map(cell).join('\t'))
    .join('\n');
}
export async function downloadQuery(rows: QueryRow[], label: string) {
  const x = await import('xlsx');
  const sheet = x.utils.aoa_to_sheet([headers, ...rows.map((r) => r.cells)]);
  sheet['!autofilter'] = { ref: 'A1:AB' + (rows.length + 1) };
  sheet['!cols'] = headers.map((h, i) => ({
    wch: Math.max([5, 6, 7, 8, 22].includes(i) ? 21 : 12, Math.min(28, h.length + 4)),
  }));
  const book = x.utils.book_new();
  x.utils.book_append_sheet(book, sheet, 'Query Вход');
  x.writeFile(book, 'Query Вход ' + label + '.xlsx');
}
