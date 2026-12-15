export const DICT_COLOR_OPTIONS = [
  { value: 'green', label: 'Зелёный' },
  { value: 'yellow', label: 'Жёлтый' },
  { value: 'purple', label: 'Фиолетовый' },
  { value: 'red', label: 'Красный' },
  { value: 'blue', label: 'Синий' },
  { value: 'indigo', label: 'Индиго' },
  { value: 'emerald', label: 'Изумрудный' },
  { value: 'amber', label: 'Янтарный' },
  { value: 'cyan', label: 'Голубой' },
  { value: 'teal', label: 'Бирюзовый' },
  { value: 'pink', label: 'Розовый' },
  { value: 'slate', label: 'Серый' },
] as const;

const tones: Record<string, string> = {
  green: 'success',
  emerald: 'success',
  yellow: 'warning',
  amber: 'warning',
  purple: 'accent',
  red: 'danger',
  blue: 'blue',
  indigo: 'indigo',
  cyan: 'info',
  teal: 'teal',
  pink: 'magenta',
  slate: 'text-secondary',
};

function dictTone(color?: string | null) {
  return color && Object.hasOwn(tones, color) ? tones[color] : 'text-secondary';
}

export function getDictBadgeClass(color?: string | null): string {
  return 'dict-badge tone-' + dictTone(color);
}

export function getDictOptionColor(color?: string | null): string {
  return 'var(--' + dictTone(color) + ')';
}
