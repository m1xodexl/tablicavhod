import type { Config } from 'tailwindcss';

// Use theme channels so slash opacity utilities work in both themes.
const tone = (name: string) => 'rgb(var(--' + name + '-rgb) / <alpha-value>)';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope Variable', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['Courier New', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        bg: tone('bg'),
        sidebar: tone('sidebar'),
        surface: tone('surface'),
        elevated: tone('elevated'),
        hover: tone('hover'),
        border: tone('border'),
        text: {
          primary: tone('text-primary'),
          secondary: tone('text-secondary'),
          muted: tone('text-muted'),
        },
        accent: tone('accent'),
        info: tone('info'),
        critical: tone('critical'),
        success: tone('success'),
        warning: tone('warning'),
        danger: tone('danger'),
      },
      borderRadius: {
        sm: '8px',
        DEFAULT: '10px',
        md: '10px',
        lg: '14px',
      },
    },
  },
  plugins: [],
} satisfies Config;
