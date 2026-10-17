import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { suggestionRelay } from './suggestion-relay';

export default defineConfig({
  plugins: [
    suggestionRelay(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'script-defer',
      manifest: {
        id: '/',
        name: 'FFF Start',
        short_name: 'FFF Start',
        description: '轻量的个人浏览器起始页',
        lang: 'zh-CN',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#151819',
        background_color: '#151819',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,png,ico,webp,ttf,webmanifest}'],
        navigateFallback: 'index.html',
        navigateFallbackAllowlist: [/^\/$/, /^\/index\.html$/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: '192.168.5.112',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '192.168.5.112',
    port: 4173,
    strictPort: true,
  },
});
