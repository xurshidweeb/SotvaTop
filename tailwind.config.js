/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          teal: '#0D9488',
          'teal-dark': '#115E59',
          'teal-light': '#14B8A6',
          yellow: '#F59E0B',
          'yellow-hover': '#D97706',
          'yellow-light': '#FEF3C7',
          warmbg: '#FAF8F2',
          card: '#FFFFFF',
          darkbg: '#0B1313',
          darkcard: '#131F1F',
          darkborder: '#203333'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif']
      },
      keyframes: {
        themeSpin: {
          '0%': { transform: 'rotate(0deg) scale(1)', opacity: '1' },
          '40%': { transform: 'rotate(200deg) scale(0.5)', opacity: '0.2' },
          '70%': { transform: 'rotate(290deg) scale(0.75)', opacity: '0.7' },
          '100%': { transform: 'rotate(360deg) scale(1)', opacity: '1' },
        }
      },
      animation: {
        themeSpin: 'themeSpin 1.1s cubic-bezier(0.4, 0, 0.2, 1) forwards'
      }
    },
  },
  plugins: [],
}
