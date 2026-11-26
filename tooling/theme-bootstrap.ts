import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import {
  LEGACY_PREFERENCES_KEY,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  parseThemeMode,
  parseThemePalette,
  THEME_ENVIRONMENT,
  THEME_PALETTES,
} from '../packages/core/src/theme';
import { applyDocumentTheme } from '../packages/ui/src/lib/theme';

// One shared, external, parser-blocking script for Web/PWA and MV3. Inject after
// Vite's HTML processing so it remains a classic script (modules are deferred).
// A content hash avoids stale bootstrap code, including in the PWA precache.
export function themeBootstrap(): Plugin {
  const source = `(()=>{const THEME_PALETTES=${JSON.stringify(THEME_PALETTES)};let mode='dark';let palette='default';try{const raw=localStorage.getItem(${JSON.stringify(PREFERENCES_KEY)})??localStorage.getItem(${JSON.stringify(LEGACY_PREFERENCES_KEY)});const value=JSON.parse(raw??'null');const obj=value&&typeof value==='object'&&!Array.isArray(value)?value:null;mode=(${parseThemeMode.toString()})(obj?obj.themeMode:undefined);palette=(${parseThemePalette.toString()})(obj?obj.themePalette:undefined);}catch{}(${applyDocumentTheme.toString()})(mode,${JSON.stringify(THEME_ENVIRONMENT)},palette);})();`;
  const name = `theme-init-${createHash('sha256').update(source).digest('hex').slice(0, 12)}.js`;
  return {
    name: 'fff-theme-bootstrap',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!request.url?.split('?')[0]?.endsWith(`/${name}`)) return next();
        response.setHeader(
          'Content-Type',
          'application/javascript; charset=utf-8',
        );
        response.setHeader('Cache-Control', 'no-store');
        response.end(source);
      });
    },
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'script',
          attrs: { src: `./${name}` },
          injectTo: 'head-prepend',
        },
      ],
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: name, source });
    },
  };
}
