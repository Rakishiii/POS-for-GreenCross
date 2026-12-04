/** @type {import('tailwindcss').Config} */

// Brand green taken from the GreenCross logo's cross; neutrals carry a faint green tint
// so the whole interface reads as one family instead of stock Tailwind slate/emerald.
const brand = {
  50: '#EEF7F1',
  100: '#D7EDDF',
  200: '#B0DBC0',
  300: '#7FC29A',
  400: '#4BA46F',
  500: '#24894F',
  600: '#167A3E',
  700: '#11632F',
  800: '#0E4E26',
  900: '#0E3B2A',
  950: '#072218',
}

const neutral = {
  50: '#F6F8F7',
  100: '#EDF1EF',
  200: '#DCE3DF',
  300: '#C3CDC8',
  400: '#93A099',
  500: '#69756F',
  600: '#505B55',
  700: '#3C4641',
  800: '#29322D',
  900: '#18221D',
  950: '#0D1310',
}

module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand,
        ink: brand[900],
        emerald: brand,
        green: brand,
        slate: neutral,
        gray: neutral,
      },
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next Variable"', '"Segoe UI"', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
