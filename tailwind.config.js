/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`

module.exports = {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        paper: token('paper'),
        sheet: token('sheet'),
        sunk: token('sunk'),
        rule: token('rule'),
        ink: token('ink'),
        'ink-2': token('ink-2'),
        dash: token('dash'),
        brand: token('brand'),
        'brand-ink': token('brand-ink'),
        night: token('night'),
        'night-2': token('night-2'),
        'night-ink': token('night-ink'),
        'night-ink-2': token('night-ink-2'),
        'dash-ink': token('dash-ink'),
        live: token('live'),
        archive: token('archive'),
        'archive-wash': token('archive-wash'),
        danger: token('danger'),
        'danger-ink': token('danger-ink'),
        field: token('field'),
      },
      maxWidth: { page: '78rem', read: '44rem' },
    },
  },
  plugins: [],
}
