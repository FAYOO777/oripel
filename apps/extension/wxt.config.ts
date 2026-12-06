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
  // The AMO source bundle must include the workspace, not only this app.
  zip: { zipSources: false },
  manifest: ({ browser }) => {
    const release = process.env.ORIPEL_RELEASE === '1';
    const firefoxSelf =
      browser === 'firefox' &&
      !release &&
      process.env.ORIPEL_FIREFOX_SELF === '1';
    const version = firefoxSelf
      ? (process.env.ORIPEL_FIREFOX_SELF_VERSION ?? pkg.version)
      : pkg.version;
    if (firefoxSelf && !/^\d+\.\d+\.\d+(\.\d+)?$/u.test(version)) {
      throw new Error('ORIPEL_FIREFOX_SELF_VERSION must be X.Y.Z or X.Y.Z.N.');
    }
    const shortSha =
      browser === 'chrome' && !release ? readShortCommit() : null;
    return {
      name: 'Oripel',
      default_locale: 'zh_CN',
      version,
      ...(browser === 'firefox'
        ? {
            incognito: 'not_allowed' as const,
            chrome_settings_overrides: { homepage: 'newtab.html' },
          }
        : {}),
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
      optional_host_permissions: [
        'https://opencode.ai/*',
        'https://api.openai.com/*',
        'https://generativelanguage.googleapis.com/*',
        'https://openrouter.ai/*',
        'http://localhost/*',
        'http://127.0.0.1/*',
        'http://[::1]/*',
        'https://*/*',
        'http://*/*',
      ],
      host_permissions: [
        'https://suggestqueries.google.com/*',
        'https://api.bing.com/*',
        'https://duckduckgo.com/*',
        'https://api.deepseek.com/*',
      ],
      description: '__MSG_extDescription__',
      browser_specific_settings: {
        gecko: {
          id: firefoxSelf
            ? 'oripel-self@fayoo777.github.io'
            : 'oripel@fayoo777.github.io',
          ...(firefoxSelf
            ? {
                update_url:
                  'https://raw.githubusercontent.com/FAYOO777/oripel/main/updates/firefox-self.json',
              }
            : {}),
          strict_min_version: '140.0',
          data_collection_permissions: {
            required: ['searchTerms'],
            optional: [
              'authenticationInfo',
              'personalCommunications',
              'bookmarksInfo',
              'browsingActivity',
            ],
          },
        },
      },
    };
  },
  vite: () => ({ plugins: [brandIcons(), themeBootstrap(), tailwindcss()] }),
});
