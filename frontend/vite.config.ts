import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    // In development, /api calls go to the Express server.
    proxy: {
      '/api': 'http://localhost:5000',
      '/socket.io': { target: 'http://localhost:5000', ws: true },
    },
  },
  // npm start on Railway serves the built site with vite preview. Railway sends traffic for the
  // custom domain (and *.up.railway.app), so any host name is allowed.
  preview: { port: Number(process.env.PORT) || 4173, allowedHosts: true },
});
