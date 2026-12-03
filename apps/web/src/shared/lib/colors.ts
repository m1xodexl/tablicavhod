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

export function getDictBadgeClass(color?: string | null): string {
  switch (color) {
    case 'green':
    case 'emerald':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
    case 'yellow':
    case 'amber':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'purple':
      return 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30';
    case 'red':
      return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';
    case 'blue':
      return 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30';
    case 'indigo':
      return 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30';
    case 'cyan':
      return 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30';
    case 'teal':
      return 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30';
    case 'pink':
      return 'bg-pink-500/15 text-pink-600 dark:text-pink-400 border-pink-500/30';
    default:
      return 'bg-elevated text-text-secondary border-border';
  }
}

export function getDictOptionColor(color?: string | null): string {
  switch (color) {
    case 'green':
    case 'emerald':
      return '#34d399';
    case 'yellow':
    case 'amber':
      return '#fcd34d';
    case 'purple':
      return '#d8b4fe';
    case 'red':
      return '#fb7185';
    case 'blue':
      return '#60a5fa';
    case 'indigo':
      return '#818cf8';
    case 'cyan':
      return '#22d3ee';
    case 'teal':
      return '#2dd4bf';
    case 'pink':
      return '#f472b6';
    default:
      return '#cbd5e1';
  }
}
