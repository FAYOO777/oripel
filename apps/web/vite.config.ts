import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { suggestionRelay } from './suggestion-relay';
import { deepseekDevRelay } from './deepseek-dev-relay';
import { themeBootstrap } from '../../tooling/theme-bootstrap';
import { brandIcons } from '../../tooling/brand-icons';

export default defineConfig({
  plugins: [
    brandIcons(),
    suggestionRelay(),
    ...(process.env.VITE_ORIPEL_DEV_AI === '1' ? [deepseekDevRelay()] : []),
    themeBootstrap(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'script-defer',
      manifest: {
        id: '/',
        name: 'Oripel',
        short_name: 'Oripel',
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
        globPatterns: ['**/*.{html,js,css,png,ico,webp,ttf,woff2,webmanifest}'],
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
    host: '10.200.10.41',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '10.200.10.41',
    port: 4173,
    strictPort: true,
  },
});
