import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { brandIcons } from '../../tooling/brand-icons';

// This config is opt-in. Neither the normal web nor WXT build imports it.
export default defineConfig({
  define: { __ORIPEL_COMPONENT_LAB__: 'true' },
  plugins: [
    {
      name: 'component-lab-isolation',
      enforce: 'pre',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'untitled-ui.LICENSE.txt',
          source: readFileSync(
            new URL('./src/component-lab/untitled-ui.LICENSE', import.meta.url),
            'utf8',
          ),
        });
      },
      transform(code, id) {
        if (id.endsWith('/ui/src/styles.css'))
          return code.replace(
            "@source not '../../../apps/web/src/component-lab';",
            '',
          );
        if (id.endsWith('/components/search-box.tsx')) {
          const calls =
            code.match(
              /window\.location\.assign\((?:resultHref\(item\)|destination)\);/g,
            ) ?? [];
          if (calls.length !== 2)
            throw new Error('SearchBox 导航边界已变化，请更新拆解台隔离规则。');
          return code.replace(
            /window\.location\.assign\((resultHref\(item\)|destination)\);/g,
            (_, value: string) =>
              `window.dispatchEvent(new CustomEvent("lab-navigation", { detail: ${value} }));`,
          );
        }
        if (id.endsWith('/core/src/storage.ts')) {
          if (!code.includes("super('fff-start')"))
            throw new Error('数据库边界已变化，请更新拆解台隔离规则。');
          // Each document has a fresh namespace; no real database is opened.
          return code.replace(
            "super('fff-start')",
            "super('fff-start-component-lab-' + globalThis.crypto.randomUUID())",
          );
        }
      },
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          response.setHeader(
            'Content-Security-Policy',
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; object-src 'none'; base-uri 'none'; form-action 'none'",
          );
          if (['/', '/index.html'].includes(request.url?.split('?')[0] ?? '')) {
            response.writeHead(302, { Location: '/component-lab.html' });
            response.end();
            return;
          }
          next();
        });
      },
    },
    brandIcons(),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { host: '127.0.0.1', port: 5187, strictPort: true },
  build: {
    outDir: '.output/component-lab',
    rollupOptions: {
      input: fileURLToPath(new URL('./component-lab.html', import.meta.url)),
    },
  },
});
