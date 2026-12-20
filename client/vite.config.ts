import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@logicforge/shared-types': fileURLToPath(
        new URL('../shared-types/src/index.ts', import.meta.url),
      ),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/zod/')) return 'vendor-zod';
          if (id.includes('/node_modules/lucide-react/')) return 'vendor-icons';
          if (id.includes('/node_modules/react-router')) return 'vendor-router';
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (id.includes('/shared-types/')) return 'shared-engine';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy:
      process.env.VITE_DISABLE_API_PROXY === 'true'
        ? undefined
        : {
            '/api': {
              target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:4000',
              changeOrigin: true,
            },
          },
  },
});
