import type { Plugin } from 'vite';
import * as collection from 'simple-icons';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';

type BrandGeometry = string | { viewBox: string; paths: string[] };

function readLobeGeometry(svg: string): Exclude<BrandGeometry, string> | null {
  const root = svg.match(/<svg\b[^>]*>/u)?.[0];
  const viewBox = root?.match(/\bviewBox="([^"]+)"/u)?.[1];
  if (!viewBox) return null;
  const bounds = viewBox.trim().split(/[\s,]+/u);
  if (
    bounds.length !== 4 ||
    bounds.some((value) => !/^-?\d+(?:\.\d+)?$/u.test(value)) ||
    Number(bounds[2]) <= 0 ||
    Number(bounds[3]) <= 0
  )
    return null;

  // Only emit path coordinates and the viewBox. Definitions can contain
  // paths used as masks or clips and are not themselves visible geometry.
  const visible = svg.replace(
    /<(defs|clipPath|mask|script|style)\b[^>]*>[\s\S]*?<\/\1>/gu,
    '',
  );
  const paths = Array.from(visible.matchAll(/<path\s[^>]*>/gu))
    .filter(([tag]) => !/\sfill="none"/u.test(tag))
    .map(([tag]) => tag.match(/\sd="([^"]+)"/u)?.[1])
    .filter((path): path is string =>
      Boolean(path && /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9Ee+.,\s-]+$/u.test(path)),
    );
  return paths.length ? { viewBox: bounds.join(' '), paths } : null;
}

// Virtual modules keep the complete catalog local without putting its index or
// every SVG path in the homepage entry. Both Web/PWA and MV3 use this plugin.
export function brandIcons(): Plugin {
  const prefix = 'virtual:oripel-brand-';
  const icons = Object.values(collection).sort((a, b) =>
    a.slug.localeCompare(b.slug),
  );
  const require = createRequire(import.meta.url);
  const lobeRoot = dirname(
    require.resolve('@lobehub/icons-static-svg/package.json'),
  );
  const lobeDirectory = join(lobeRoot, 'icons');
  const catalog = new Map(
    icons.map((icon) => [
      icon.slug,
      { title: icon.title, geometry: icon.path as BrandGeometry },
    ]),
  );
  for (const file of readdirSync(lobeDirectory)) {
    if (!file.endsWith('.svg')) continue;
    const id = file.slice(0, -4);
    if (catalog.has(id) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id)) continue;
    if (/(?:^|-)(?:color|text|avatar|combine)(?:-|$)/u.test(id)) continue;
    const svg = readFileSync(join(lobeDirectory, file), 'utf8');
    const geometry = readLobeGeometry(svg);
    if (!geometry) continue;
    const title = svg.match(/<title>([^<]+)<\/title>/u)?.[1] ?? id;
    catalog.set(id, { title, geometry });
  }

  const groups = new Map<string, Record<string, BrandGeometry>>();
  const index: { id: string; title: string }[] = [];
  for (const [id, { title, geometry }] of [...catalog].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const key = /^[a-z]/.test(id) ? id[0]! : 'other';
    const group =
      groups.get(key) ?? (Object.create(null) as Record<string, BrandGeometry>);
    group[id] = geometry;
    groups.set(key, group);
    index.push({ id, title });
  }
  return {
    name: 'oripel-local-brand-icons',
    resolveId(id) {
      if (id.startsWith(prefix)) return `\0${id}`;
    },
    load(id) {
      if (!id.startsWith(`\0${prefix}`)) return;
      const key = id.slice(prefix.length + 1);
      if (key === 'index') return `export default ${JSON.stringify(index)};`;
      if (key === 'loader')
        return `const groups={${[...groups.keys()].map((key) => `${JSON.stringify(key)}:()=>import(${JSON.stringify(prefix + key)})`).join(',')}};export async function loadBrandIcon(id){const key=/^[a-z]/.test(id)?id[0]:'other';const group=groups[key];if(!group)return null;const data=(await group()).default;return Object.hasOwn(data,id)?data[id]:null;}`;
      const group = groups.get(key);
      if (group) return `export default ${JSON.stringify(group)};`;
    },
    generateBundle() {
      const root = dirname(require.resolve('simple-icons'));
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/Lobe-Icons-LICENSE.md',
        // The static SVG tarball omits LICENSE. This is the upstream license
        // at the pinned npm package's gitHead.
        source: readFileSync(
          new URL(
            '../packages/ui/src/assets/licenses/Lobe-Icons-LICENSE.md',
            import.meta.url,
          ),
          'utf8',
        ),
      });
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
