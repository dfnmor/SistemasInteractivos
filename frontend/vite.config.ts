import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { recursosLocales } from './offline/recursosLocales';

export default defineConfig({
  publicDir: '../IMAGENES_SENAS',
  plugins: [react(), recursosLocales()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5174',
        changeOrigin: true,
      },
    },
  },
});
