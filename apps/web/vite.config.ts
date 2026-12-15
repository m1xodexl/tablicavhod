import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@processing/shared': resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  // Avoid a development page reload on the first chart or workbook export.
  optimizeDeps: { include: ['recharts', 'xlsx'] },
  server: {
    host: process.env.VITE_HOST ?? '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
