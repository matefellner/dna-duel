import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist' },
  server: {
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8790', ws: true, changeOrigin: true },
      '/rules.js': { target: 'http://127.0.0.1:8790', changeOrigin: true },
      '/solo': { target: 'http://127.0.0.1:8790', changeOrigin: true }
    }
  }
});
