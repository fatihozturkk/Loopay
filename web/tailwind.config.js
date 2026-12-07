/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        loopay: {
          cream: '#F7F5F0',
          surface: '#FFFFFF',
          border: '#E7E3DA',
          emerald: '#0B5D47',
          emeraldHover: '#084736',
          emeraldSoft: '#EAF3F0',
          charcoal: '#141413',
          stone: '#64625D',
          taupe: '#96928A',
          coral: '#D94832',
          coralSoft: '#FDF0ED',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(20, 20, 19, 0.04)',
        elevated: '0 14px 36px -14px rgba(20, 20, 19, 0.14), 0 2px 6px rgba(20, 20, 19, 0.04)',
      },
    },
  },
  plugins: [],
};
