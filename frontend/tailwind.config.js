/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0fdfa",
          100: "#ccfbf1",
          200: "#99f6e4",
          500: "#14b8a6",
          600: "#0f766e",
          700: "#115e59",
          800: "#134e4a",
        },
        primary: {
          50: "#f0fdfa",
          100: "#ccfbf1",
          200: "#99f6e4",
          300: "#5eead4",
          400: "#2dd4bf",
          500: "#14b8a6",
          600: "#0f766e",
          700: "#115e59",
          800: "#134e4a",
          900: "#042f2e",
        },
        medical: {
          blue: "#0f766e",
          teal: "#0d9488",
          mint: "#99f6e4",
          light: "#f0fdfa",
          dark: "#0f172a",
        },
        accent: {
          coral: "#e11d48",
          amber: "#f59e0b",
          emerald: "#059669",
        },
      },
      fontFamily: {
        sans: ["Inter", "Noto Sans Devanagari", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04)",
        "card-hover": "0 10px 26px -8px rgba(15, 118, 110, 0.12)",
        glass: "0 8px 28px -6px rgba(15, 23, 42, 0.09)",
        soft: "0 1px 3px rgba(15, 23, 42, 0.05)",
      },
    },
  },
  plugins: [],
};
