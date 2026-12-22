/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Rubik Variable"', '"Segoe UI"', 'Arial', 'sans-serif'],
        display: ['"Rubik Variable"', '"Segoe UI"', 'Arial', 'sans-serif'],
      },
      colors: {
        // נייבי מהשלט של העסק (ניגודיות AA על לבן מ-500 ומעלה)
        brand: {
          50: '#f1f5fc', 100: '#e1e9f8', 200: '#c3d3f0', 300: '#93acdf', 400: '#5d7fc4',
          500: '#3a5ea8', 600: '#2a4a8c', 700: '#223c72', 800: '#1b2f59', 900: '#132240', 950: '#0b1528',
        },
        // פליז / ענבר: נגיעות מבטא. טקסט רק מ-700 ומעלה (ניגודיות AA)
        gold: {
          50: '#fbf8f0', 100: '#f5ecd4', 200: '#ead8a8', 300: '#dcbf74', 400: '#cfa84f',
          500: '#b98f35', 600: '#9a742a', 700: '#7a5b22', 800: '#5f4720', 900: '#4f3b1d',
        },
        canvas: '#f5f7fb',
      },
      boxShadow: {
        card: '0 1px 2px rgba(19,34,64,.05), 0 4px 16px -6px rgba(19,34,64,.08)',
        lift: '0 2px 4px rgba(19,34,64,.06), 0 16px 40px -12px rgba(19,34,64,.22)',
        luxe: '0 1px 2px rgba(19,34,64,.05), 0 4px 16px -6px rgba(19,34,64,.08)',
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.125rem' },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { 'fade-up': 'fade-up .25s ease-out both' },
    },
  },
  plugins: [],
};
