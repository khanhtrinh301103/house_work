import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `npm run dev:api` serves the Worker on 8787; the browser always calls same-origin /api.
  server: { proxy: { '/api': 'http://localhost:8787' } },
});
