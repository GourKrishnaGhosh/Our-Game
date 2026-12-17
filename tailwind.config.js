/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#0d0b09",
        charcoal: "#171310",
        parchment: "#f3ead8",
        vellum: "#e6d8be",
        brass: "#c89d4c",
        antiqueGold: "#9e762c",
        crimsonSeal: "#8f2424",
        verdigris: "#2d6a5e",
      },
      fontFamily: {
        display: ["Cinzel", "Georgia", "serif"],
        serif: ["EB Garamond", "Georgia", "serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
        bengali: ["Hind Siliguri", "Noto Sans Bengali", "sans-serif"],
      },
    },
  },
  plugins: [],
};
