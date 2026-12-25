import type { Config } from "tailwindcss";

const variable = (name: string) => `rgb(var(${name}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      // One palette wired to CSS variables so Tailwind utilities and global
      // styles stay perfectly in sync.
      colors: {
        brand: {
          50: variable("--brand-50"),
          100: variable("--brand-100"),
          200: variable("--brand-200"),
          300: variable("--brand-300"),
          400: variable("--brand-400"),
          500: variable("--brand-500"),
          600: variable("--brand-600"),
          700: variable("--brand-700"),
          800: variable("--brand-800"),
          900: variable("--brand-900"),
        },
        blush: {
          50: variable("--blush-50"),
          100: variable("--blush-100"),
          200: variable("--blush-200"),
          300: variable("--blush-300"),
          500: variable("--blush-500"),
          600: variable("--blush-600"),
        },
        ink: {
          DEFAULT: variable("--ink-rgb"),
          soft: variable("--ink2-rgb"),
          faint: variable("--ink3-rgb"),
        },
        canvas: variable("--bg-rgb"),
        surface: variable("--card-rgb"),
        line: variable("--line-rgb"),
        mint: variable("--mint-rgb"),
        amber: variable("--amber-rgb"),
        rose: variable("--rose-rgb"),
      },
      fontFamily: {
        display: ["var(--font-sans)", "Jost", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "Jost", "ui-sans-serif", "system-ui", "sans-serif"],
        editorial: ["var(--font-serif)", "Cormorant Garamond", "Georgia", "serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgb(41 35 59 / .04), 0 10px 30px rgb(76 29 149 / .06)",
        lift: "0 18px 44px rgb(76 29 149 / .14)",
        glow: "0 12px 30px rgb(139 92 246 / .24)",
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.4rem",
        "3xl": "2rem",
      },
    },
  },
  plugins: [],
};
export default config;
