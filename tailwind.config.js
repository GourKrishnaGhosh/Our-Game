/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#0F1E24",
        charcoal: "#162A31",
        parchment: "#F6F3EB",
        vellum: "#E9E3D4",
        brass: "#D99B38",
        leafGreen: "#2F855A",
        meadow: "#76A868",
      },
      fontFamily: {
        display: ["Fraunces", "Georgia", "serif"],
        sans: ["Plus Jakarta Sans", "system-ui", "sans-serif"],
        mono: ["DM Mono", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
