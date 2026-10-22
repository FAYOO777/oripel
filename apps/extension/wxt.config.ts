import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { themeBootstrap } from '../../tooling/theme-bootstrap';
import { brandIcons } from '../../tooling/brand-icons';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  imports: false,
  manifestVersion: 3,
  manifest: {
    name: 'FFF Start',
    permissions: ['storage'],
    optional_permissions: ['bookmarks'],
    host_permissions: [
      'https://suggestqueries.google.com/*',
      'https://api.bing.com/*',
      'https://duckduckgo.com/*',
      'https://api.deepseek.com/*',
    ],
    description: '轻量的个人浏览器起始页',
    browser_specific_settings: {
      gecko: {
        id: 'fff-start@local.invalid',
        data_collection_permissions: {
          required: ['searchTerms'],
          optional: ['authenticationInfo'],
        },
      },
    },
  },
  vite: () => ({ plugins: [brandIcons(), themeBootstrap(), tailwindcss()] }),
});
