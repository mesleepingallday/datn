import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

// The API compares Origin with Host, so Host must stay the one of this page. The string form of a proxy changes it.
const toApi: ProxyOptions = { target: 'http://localhost:3000', changeOrigin: false };

export default defineConfig({
  base: '/admin/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174, // one of the API's trusted origins (adminOrigins)
    strictPort: true,
    proxy: { '/admin/api': toApi, '/api': toApi },
  },
  // The API's Content-Security-Policy has no data: for fonts.
  build: { assetsInlineLimit: 0 },
});
