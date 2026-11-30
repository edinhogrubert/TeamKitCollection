import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'teamkit-api-preview-guard',
      configurePreviewServer(server) {
        server.middlewares.use((request, response, next) => {
          const pathname = request.url?.split('?', 1)[0] ?? '';
          if (pathname === '/api' || pathname.startsWith('/api/')) {
            const isCamisasRoute =
              pathname === '/api/v1/camisas' ||
              /^\/api\/v1\/camisas\/[1-9][0-9]*$/.test(pathname);
            const isFotoRoute =
              /^\/api\/v1\/camisas\/[1-9][0-9]*\/foto$/.test(pathname);
            if (pathname === '/api/health' || isCamisasRoute || isFotoRoute) {
              next();
              return;
            }

            response.statusCode = 404;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: 'NOT_FOUND' }));
            return;
          }

          next();
        });
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
    proxy: {
      '/api/health': {
        target: 'http://127.0.0.1:8003',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/api/v1/camisas': {
        target: 'http://127.0.0.1:8003',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
