/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        arabic: ['Cairo', 'IBM Plex Sans Arabic', 'Tahoma', 'system-ui', 'sans-serif'],
      },
      colors: {
        studio: {
          yellow: '#f5e01d',
          'yellow-hover': '#e2cd12',
          sidebar: '#171717',
          'sidebar-hover': '#242424',
          surface: '#1f1f22',
        },
      },
    },
  },
  plugins: [],
};
