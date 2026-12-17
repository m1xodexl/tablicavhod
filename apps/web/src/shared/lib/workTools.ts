import type { SheetOrderDto } from '@processing/shared';

export function averageTimeLabel(seconds?: number | null) {
  if (seconds == null) return '—';
  if (seconds < 60) return seconds ? seconds + ' с' : '< 1 с';
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? minutes + ' мин ' + (seconds % 60) + ' с'
    : Math.floor(minutes / 60) + ' ч ' + (minutes % 60) + ' мин';
}

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function movementCell(value: string, field: 'amount' | 'employee' | 'comment') {
  const numeric = field === 'amount';
  const sheetsValue = numeric
    ? { 1: 3, 3: Number(value.replace(',', '.')) }
    : { 1: 2, 2: value };
  // В каждом блоке «Информация Вход» комментарий объединён на пять столбцов.
  const span = field === 'comment' ? ' colspan="5" style="text-align:left"' : '';
  return `<td${span} data-sheets-value="${escapeHtml(JSON.stringify(sheetsValue))}">${escapeHtml(value)}</td>`;
}

export function movementClipboard(
  rows: Array<{ amount: string; employeeName: string; comment: string }>,
) {
  const clean = (text: string) =>
    text
      .replace(/[\t\r\n]+/g, ' ')
      .trim()
      .replace(/^([=+@-])/, "'$1");
  const cells = rows.map((row) =>
    [row.amount.replace('.', ','), clean(row.employeeName), clean(row.comment)] as const,
  );
  const body = cells.map(([amount, employee, comment]) =>
    `<tr>${movementCell(amount, 'amount')}${movementCell(employee, 'employee')}${movementCell(comment, 'comment')}</tr>`,
  ).join('');
  return {
    text: cells.map((row) => row.join('\t')).join('\n'),
    html: `<table><tbody>${body}</tbody></table>`,
  };
}

export function runningOrder(
  order: Pick<SheetOrderDto, 'statusWorkflowName' | 'statusName' | 'handoverState'>,
) {
  const status = (order.statusWorkflowName ?? order.statusName ?? '').toLowerCase().trim();
  return (
    !['OPEN', 'ASSIGNED', 'TRANSFERRED'].includes(order.handoverState ?? '') &&
    !['релиз', 'передача заявки', 'отмена', 'отменена'].includes(status)
  );
}

export function elapsedLabel(start: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(start)) / 60000));
  if (!Number.isFinite(minutes)) return '—';
  if (!minutes) return '< 1 мин';
  if (minutes < 60) return minutes + ' мин';
  if (minutes >= 1440)
    return Math.floor(minutes / 1440) + ' д ' + Math.floor((minutes % 1440) / 60) + ' ч';
  return Math.floor(minutes / 60) + ' ч ' + (minutes % 60) + ' мин';
}

export function orderDuration(start: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
  if (!Number.isFinite(seconds)) return '—';
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export function orderTimerTone(duration: string) {
  const hours = Number(duration.split(':', 1)[0]);
  if (!Number.isFinite(hours)) return undefined;
  return hours >= 3 ? 'danger' : hours >= 1 ? 'warning' : 'success';
}

export function compactOrderDuration(duration: string) {
  if (duration === '—') return duration;
  const [hours, minutes, seconds] = duration.split(':');
  if (hours === '00') return `${minutes}:${seconds}`;
  if (Number(hours) >= 100) return `${Math.floor(Number(hours) / 24)}д${Number(hours) % 24}ч`;
  return `${Number(hours)}ч${minutes}м`;
}
