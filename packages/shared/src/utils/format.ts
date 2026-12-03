export const DEFAULT_TIMEZONE = 'Europe/Moscow';

function toNumber(value: string | number): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : 0;
}

function formatGroupedNumber(value: number, fractionDigits: number): string {
  const fixed = value.toFixed(fractionDigits);
  const [intPart = '0', decPart] = fixed.split('.');
  const sign = intPart.startsWith('-') ? '-' : '';
  const absInt = intPart.replace('-', '');
  const grouped = absInt.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return decPart !== undefined ? `${sign}${grouped},${decPart}` : `${sign}${grouped}`;
}

function formatCurrency(value: string | number, currency: string, withSign: boolean): string {
  const amount = toNumber(value);
  const formatted = formatGroupedNumber(Math.abs(amount), 2);
  const sign = amount < 0 ? '-' : withSign && amount > 0 ? '+' : '';
  return `${sign}${formatted}\u00A0${currency}`;
}

/** Formats RUB amount: e.g. 25 000,00 ₽ */
export function formatRub(value: string | number, withSign = false): string {
  return formatCurrency(value, '₽', withSign);
}

/** Formats USDT amount: e.g. 275,45 USDT */
export function formatUsdt(value: string | number, withSign = false): string {
  return formatCurrency(value, 'USDT', withSign);
}

/** Formats exchange rate: e.g. 90,76 ₽/USDT */
export function formatRate(value: string | number): string {
  const num = toNumber(value);
  return `${formatGroupedNumber(num, 2)}\u00A0₽/USDT`;
}

/** Formats duration in seconds as MM:SS or HH:MM:SS */
export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/** Formats duration in seconds as human-readable Russian text: e.g. 4 ч 32 мин */
export function formatDurationHuman(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours === 0 && minutes === 0) return `${safe} сек`;
  if (hours === 0) return `${minutes} мин`;
  return `${hours} ч ${minutes} мин`;
}

/** Formats UTC ISO string in the configured timezone (default Europe/Moscow) */
export function formatDateTime(
  iso: string | Date,
  timezone = DEFAULT_TIMEZONE,
  mode: 'date' | 'time' | 'datetime' | 'relative' = 'datetime',
): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';

  if (mode === 'date') {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: timezone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  }

  if (mode === 'time') {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  if (mode === 'relative') {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('ru-RU', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const isToday = fmt.format(now) === fmt.format(date);
    const timeStr = formatDateTime(date, timezone, 'time');
    if (isToday) return `Сегодня, ${timeStr}`;
    return `${formatDateTime(date, timezone, 'date')}, ${timeStr}`;
  }

  return `${formatDateTime(date, timezone, 'date')} ${formatDateTime(date, timezone, 'time')}`;
}
