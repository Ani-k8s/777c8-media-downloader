/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        abyss: "#050816",
        panel: "#0f1728",
        panelAlt: "#16213a",
        accent: "#2bfcca",
        accentBlue: "#14b8ff",
        copy: "#e5eefc",
        muted: "#8ea4c6",
      },
      fontFamily: {
        body: ['"Outfit"', "sans-serif"],
        display: ['"Space Grotesk"', "sans-serif"],
      },
      boxShadow: {
        neon: "0 0 0 1px rgba(43, 252, 202, 0.14), 0 16px 45px rgba(20, 184, 255, 0.16)",
      },
    },
  },
  plugins: [],
};
