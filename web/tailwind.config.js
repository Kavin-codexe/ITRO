/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Enterprise design tokens — pure blue #0000FF, white + blue palette.
        brand: {
          50: "#ececff",
          100: "#d5d6ff",
          200: "#b0b3ff",
          300: "#8385ff",
          400: "#4d4dff",
          500: "#1f1fff",
          600: "#0000ff",
          700: "#0000d6",
          800: "#0000a8",
          900: "#000086",
          950: "#00005c",
        },
        // Logo accent colours — the ONLY non-blue hues used anywhere on the site.
        accent: {
          cyan: "#06B6D4",
          violet: "#7C3AED",
          amber: "#F59E0B",
        },
        ink: {
          DEFAULT: "#0f172a",
          soft: "#334155",
          muted: "#64748b",
          faint: "#94a3b8",
        },
        surface: {
          DEFAULT: "#ffffff",
          subtle: "#f8fafc",
          muted: "#f1f5f9",
          border: "#e2e8f0",
        },
        // White + blue only: success/info are blue; warning/danger are neutral slate (no green/amber/red).
        success: { DEFAULT: "#0000ff", soft: "#ececff" },
        warning: { DEFAULT: "#475569", soft: "#f1f5f9" },
        danger: { DEFAULT: "#334155", soft: "#e2e8f0" },
        info: { DEFAULT: "#0000ff", soft: "#ececff" },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(15 23 42 / 0.04), 0 1px 3px 0 rgb(15 23 42 / 0.06)",
        pop: "0 10px 30px -10px rgb(15 23 42 / 0.15)",
        focus: "0 0 0 3px rgb(99 102 241 / 0.25)",
      },
      borderRadius: {
        xl: "0.9rem",
        "2xl": "1.15rem",
      },
      keyframes: {
        "fade-in": { "0%": { opacity: "0", transform: "translateY(4px)" }, "100%": { opacity: "1", transform: "translateY(0)" } },
        shimmer: { "100%": { transform: "translateX(100%)" } },
      },
      animation: {
        "fade-in": "fade-in 0.25s ease-out",
      },
    },
  },
  plugins: [],
};
