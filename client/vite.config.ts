import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// בפיתוח בלבד: כותרות אבטחה בסיסיות (בפרודקשן השרת מגיש את הבנייה עם helmet ו-CSP מלא).
// אין CSP בפיתוח כי Vite מזריק סקריפטים לרענון חם.
const devHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    headers: devHeaders,
    proxy: { '/api': 'http://localhost:4000' },
  },
  build: {
    sourcemap: false, // אין חשיפת קוד מקור בפרודקשן (S33)
  },
});
