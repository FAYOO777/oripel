import type { Plugin } from 'vite';
import * as collection from 'simple-icons';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

// Virtual modules keep the complete catalog local without putting its index or
// every SVG path in the homepage entry. Both Web/PWA and MV3 use this plugin.
export function brandIcons(): Plugin {
  const prefix = 'virtual:oripel-brand-';
  const icons = Object.values(collection).sort((a, b) =>
    a.slug.localeCompare(b.slug),
  );
  const groups = new Map<string, Record<string, string>>();
  for (const icon of icons) {
    const key = /^[a-z]/.test(icon.slug) ? icon.slug[0]! : 'other';
    const group = groups.get(key) ?? {};
    group[icon.slug] = icon.path;
    groups.set(key, group);
  }
  return {
    name: 'oripel-local-brand-icons',
    resolveId(id) {
      if (id.startsWith(prefix)) return `\0${id}`;
    },
    load(id) {
      if (!id.startsWith(`\0${prefix}`)) return;
      const key = id.slice(prefix.length + 1);
      if (key === 'index')
        return `export default ${JSON.stringify(icons.map((icon) => ({ id: icon.slug, title: icon.title })))};`;
      if (key === 'loader')
        return `const groups={${[...groups.keys()].map((key) => `${JSON.stringify(key)}:()=>import(${JSON.stringify(prefix + key)})`).join(',')}};export async function loadBrandIcon(id){const key=/^[a-z]/.test(id)?id[0]:'other';const group=groups[key];if(!group)return null;const data=(await group()).default;return Object.hasOwn(data,id)?data[id]:null;}`;
      const group = groups.get(key);
      if (group) return `export default ${JSON.stringify(group)};`;
    },
    generateBundle() {
      const root = dirname(
        createRequire(import.meta.url).resolve('simple-icons'),
      );
      for (const file of ['LICENSE.md', 'DISCLAIMER.md'])
        this.emitFile({
          type: 'asset',
          fileName: `licenses/Simple-Icons-16.35.0-${file}`,
          source: readFileSync(join(root, file), 'utf8'),
        });
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/Simple-Icons-16.35.0-brands.json',
        source: JSON.stringify(
          icons.map((icon) => ({
            slug: icon.slug,
            source: icon.source,
            license: icon.license,
            guidelines: icon.guidelines,
          })),
        ),
      });
    },
  };
}
