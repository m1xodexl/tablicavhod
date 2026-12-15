import type { SheetOrderDto } from '@processing/shared';

export function movementClipboard(
  rows: Array<{ amount: string; employeeName: string; comment: string }>,
) {
  const clean = (text: string) =>
    text
      .replace(/[\t\r\n]+/g, ' ')
      .trim()
      .replace(/^([=+@-])/, "'$1");
  return rows
    .map((row) =>
      [row.amount.replace('.', ','), clean(row.employeeName), clean(row.comment)].join('\t'),
    )
    .join('\n');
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
