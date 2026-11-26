/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        enamel: {
          950: '#070D22',
          900: '#0B1230',
          850: '#0E1736',
          800: '#121D42',
          750: '#16234D',
          700: '#1B2A58',
          600: '#26386A',
          500: '#33477E',
        },
        porcelain: '#F2EFE6',
        ink: { 2: '#B9C1D9', 3: '#8C98BA' },
        line: {
          cobalt: '#3B7FF0',
          scarlet: '#E0463C',
          amber: '#C98500',
          green: '#199E70',
          violet: '#9085E9',
          teal: '#2A9FB0',
        },
        link: '#8DB3FA',
        status: { ok: '#3CCB86', warn: '#F0B43C', crit: '#F2645B' },
      },
      fontFamily: {
        sans: ['Overpass', 'system-ui', 'sans-serif'],
        mono: ['"Overpass Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        '2xs': ['11px', '15px'],
        xs: ['12px', '16px'],
        sm: ['13px', '19px'],
        base: ['14px', '21px'],
        md: ['16px', '23px'],
        lg: ['20px', '27px'],
        xl: ['26px', '32px'],
      },
      boxShadow: {
        pop: '0 12px 32px -8px rgba(3,6,20,.65), 0 2px 6px rgba(3,6,20,.4)',
      },
      keyframes: {
        'fade-in': { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } },
        'slide-in': { from: { transform: 'translateX(24px)', opacity: 0 }, to: { transform: 'none', opacity: 1 } },
        pulse2: { '0%,100%': { opacity: 1 }, '50%': { opacity: 0.35 } },
      },
      animation: {
        'fade-in': 'fade-in .22s cubic-bezier(.16,1,.3,1)',
        'slide-in': 'slide-in .28s cubic-bezier(.16,1,.3,1)',
        pulse2: 'pulse2 1.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
