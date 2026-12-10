import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import questionBank from './src/data/questionsBank.json';

const publicVideoUpdates = questionBank
  .filter(({ id }) => id === 'W04' || id === 'H02')
  .map(({ id, question, video }) => ({ id, question, video }));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __PUBLIC_VIDEO_UPDATES__: JSON.stringify(publicVideoUpdates),
  },
  server: {
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:3001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
  },
});
