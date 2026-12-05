/** @type {import('tailwindcss').Config} */
// CommonJS (.cjs) on purpose: the Tailwind v2 compat build loads this with
// require(), which cannot import an ESM file in a "type": "module" package.
module.exports = {
  // The build uses @tailwindcss/postcss7-compat (Tailwind v2), which reads
  // `purge`, not `content`. Without it every generated utility ships (~3 MB CSS).
  purge: [
    "./index.html",
    "./index.tsx",
    "./App.tsx",
    "./src/**/*.{js,ts,jsx,tsx}",
    "./pages/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./contexts/**/*.{js,ts,jsx,tsx}",
    "./context/**/*.{js,ts,jsx,tsx}",
    "./hooks/**/*.{js,ts,jsx,tsx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
    "./utils/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['Playfair Display', 'Georgia', 'serif'],
        sans: ['Noto Sans Tamil', 'sans-serif'],
        tamil: ['Noto Sans Tamil', 'sans-serif'],
      },
      colors: {
        blue: { 50: '#EAF9FE', 100: '#D5F3FD', 200: '#A9E7FA', 300: '#65D6F5', 400: '#00AEE8', 500: '#008DB8', 600: '#D50920', 700: '#AD071A', 800: '#075268', 900: '#083F50' },
        brand: { cyan: '#00AEE8', lime: '#D9EF00', black: '#000000' },
        ink: {
          DEFAULT: '#0A0A0A',
          soft: '#3D3D3D',
          muted: '#6B6B6B',
          faint: '#9E9E9E',
        },
        crimson: {
          DEFAULT: '#D50920',
          dark: '#AD071A',
          light: '#FFF0F2',
        },
        paper: '#F4F8FA',
        surface: '#FFFFFF',
        charcoal: {
          DEFAULT: '#111111',
          nav: '#181818',
          hover: '#2A2A2A',
        },
        stroke: {
          DEFAULT: '#DFE8ED',
          soft: '#EDF3F6',
        },
      },
    },
  },
  plugins: [],
};
