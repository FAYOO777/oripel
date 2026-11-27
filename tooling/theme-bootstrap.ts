import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import {
  LEGACY_PREFERENCES_KEY,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  parseThemeMode,
  parseThemePalette,
  THEME_CANVAS_COLORS,
  THEME_ENVIRONMENT,
  THEME_PALETTES,
} from '../packages/core/src/theme';
import { applyDocumentTheme } from '../packages/ui/src/lib/theme';

// One shared, external, parser-blocking script for Web/PWA and MV3. Inject after
// Vite's HTML processing so it remains a classic script (modules are deferred).
// A content hash avoids stale bootstrap code, including in the PWA precache.
export function themeBootstrap(): Plugin {
  const source = `(()=>{const THEME_PALETTES=${JSON.stringify(THEME_PALETTES)};const THEME_CANVAS_COLORS=${JSON.stringify(THEME_CANVAS_COLORS)};const ENV=${JSON.stringify(THEME_ENVIRONMENT)};let mode='dark';let palette='default';let obj=null;try{const raw=localStorage.getItem(${JSON.stringify(PREFERENCES_KEY)})??localStorage.getItem(${JSON.stringify(LEGACY_PREFERENCES_KEY)});const value=JSON.parse(raw??'null');obj=value&&typeof value==='object'&&!Array.isArray(value)?value:null;mode=(${parseThemeMode.toString()})(obj?obj.themeMode:undefined);palette=(${parseThemePalette.toString()})(obj?obj.themePalette:undefined);}catch{}const resolved=mode==='system'?(matchMedia(ENV.systemQuery).matches?'dark':'light'):mode;let canvasColor;const bs=obj&&obj.backgroundSettings&&typeof obj.backgroundSettings==='object'&&!Array.isArray(obj.backgroundSettings)?obj.backgroundSettings:null;const isWallpaper=Boolean(bs&&typeof bs.wallpaperId==='string'&&bs.wallpaperId.length>0&&bs.wallpaperId.length<=200&&bs.mode!=='solid');if(!isWallpaper){const hex=bs&&typeof bs.color==='string'&&/^#[0-9a-f]{6}$/i.test(bs.color.trim())?bs.color.trim().toLowerCase():null;const legacy=obj?obj.background:undefined;const follow=bs&&typeof bs.followTheme==='boolean'?bs.followTheme:(!hex||hex==='#151819')&&!((legacy&&legacy!=='ink')&&!(bs&&typeof bs.color==='string'));if(follow){const entry=THEME_CANVAS_COLORS[palette]||THEME_CANVAS_COLORS.default;canvasColor=resolved==='light'?entry.light:entry.dark;}else if(hex){canvasColor=hex;}}(${applyDocumentTheme.toString()})(mode,ENV,palette,canvasColor);})();`;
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
