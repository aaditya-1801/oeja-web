/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // The public Oeja Swasthsetu site pairs a humanist sans for UI copy
      // with an editorial serif for display type. Keeping this in Tailwind
      // makes existing font-sans/font-serif utilities consistent everywhere.
      fontFamily: {
        sans: ['DM Sans', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['Cormorant Garamond', 'ui-serif', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
