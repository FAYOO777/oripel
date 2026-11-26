import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { themeBootstrap } from '../../tooling/theme-bootstrap';
import { brandIcons } from '../../tooling/brand-icons';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

function readShortCommit(): string | null {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
    return sha || null;
  } catch {
    return null;
  }
}

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  imports: false,
  manifestVersion: 3,
  manifest: ({ browser }) => {
    const shortSha = browser === 'chrome' ? readShortCommit() : null;
    return {
      name: 'Oripel',
      version: pkg.version,
      ...(browser === 'chrome' && shortSha
        ? { version_name: `${pkg.version} (${shortSha})` }
        : {}),
      icons: {
        16: 'icon-16.png',
        32: 'icon-32.png',
        48: 'icon-48.png',
        128: 'icon-128.png',
      },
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
          id: 'oripel@local.invalid',
          data_collection_permissions: {
            required: ['searchTerms'],
            optional: ['authenticationInfo'],
          },
        },
      },
    };
  },
  vite: () => ({ plugins: [brandIcons(), themeBootstrap(), tailwindcss()] }),
});
