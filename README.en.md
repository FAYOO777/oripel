<div align="center">
  <br />
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/oripel-lockup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/oripel-lockup-light.png">
    <img src="docs/assets/oripel-lockup-light.png" alt="Oripel" height="56">
  </picture>
  <br /><br />
  <p>A low-noise, low-friction start page: search, sites, bookmarks, and Pel.</p>
  <p>
    <a href="https://chromewebstore.google.com/detail/oripel/jmlmephdcdipbijllillalnfkgcnkkio">Chrome Web Store</a> ·
    <a href="https://addons.mozilla.org/firefox/addon/oripel/">Firefox Add-ons</a> ·
    <a href="https://microsoftedge.microsoft.com/addons/detail/oripel/padjndbediedffnhoekkcmknngibgkfk">Edge Add-ons</a>
  </p>
  <p>
    <a href="README.md">简体中文</a> · English · <a href="CHANGELOG.md#140---2026-12-10">v1.4.0</a> · <a href="LICENSE">MIT</a>
  </p>
  <br />
  <img src="docs/assets/promo-hero-en.png" alt="Oripel start page preview" width="100%">
</div>

---

## Highlights

- **Back to the signal, less noise**
  Keep daily search, favorite sites, and browser bookmarks clear and calm. Expand the half-screen board when you want the full view, or enable a dedicated Oripel bookmark workspace to organize folders your way.

- **Fluid transitions, fewer layers**
  Built around the Navigation and Search islands. Switching to Settings or Pel—or expanding the board—morphs smoothly on the same canvas without stacking extra popups or pages.

- **Make it yours**
  12 palettes with light and dark modes, plus patterns, wallpapers, seven offline wordmark fonts, and left/right layouts with live preview.

- **Pel assistant**
  Connect cloud models or local Ollama to add sites, organize and rename bookmarks, or adjust your start page using text or a screenshot. Off by default.

- **Simple and unobtrusive**
  English and Simplified Chinese UI, no accounts, ads, or tracking.

---

## Build from source

Requires Node.js 24 and pnpm 10.34.7.

```sh
pnpm install --frozen-lockfile
pnpm build:extension                              # Firefox
pnpm --filter @oripel/extension build:chromium     # Chrome / Edge
```

<details>
<summary>Load unpacked in your browser</summary>

| Browser | Path                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Firefox | Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → select `apps/extension/.output/firefox-mv3/manifest.json` |
| Chrome  | Open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `apps/extension/.output/chrome-mv3/`             |
| Edge    | Open `edge://extensions` → enable **Developer mode** → **Load unpacked** → select `apps/extension/.output/chrome-mv3/`               |

</details>

---

## Local development

```sh
pnpm --filter @oripel/web dev --host 127.0.0.1   # Web UI preview
pnpm check                                       # Typecheck, ESLint, and Prettier
pnpm build:web                                   # Build web preview
```

`apps/web` is for UI development and automated testing. `apps/extension` is the product.

### Repository layout

| Directory         | Role                                             |
| ----------------- | ------------------------------------------------ |
| `apps/extension/` | Browser extension entry points and native APIs   |
| `apps/web/`       | Vite development preview and test entry point    |
| `packages/ui/`    | Shared React UI and design documentation         |
| `packages/core/`  | Search, navigation, preferences, backup, and Pel |
| `tests/`          | Playwright regression tests                      |
| `tooling/`        | Build, versioning, and verification tooling      |
| `docs/`           | Roadmap, store listing, and workflow guides      |

<details>
<summary>Design docs & engineering guides</summary>

- **Features**: [Search](packages/ui/SEARCH.md) · [Navigation & bookmarks](packages/ui/NAVIGATION.md) · [Sites & categories](packages/ui/CONTENT-MANAGEMENT.md) · [Name & icon](packages/ui/IDENTITY.md) · [Pel](packages/ui/AI.md) · [Backups](packages/ui/BACKUPS.md)
- **Interface**: [Components & layout](packages/ui/COMPONENTS.md) · [Theming](packages/ui/THEMING.md) · [Typography](packages/ui/TYPOGRAPHY.md) · [Motion](packages/ui/MOTION.md)
- **Engineering**: [Roadmap](docs/ROADMAP.md) · [Development guidelines](AGENTS.md) · [Store review build](docs/STORE_LISTING.md) · [Extension E2E](docs/EXTENSION_E2E.md) · [Component lab](docs/COMPONENT_LAB.md) · [AI evaluation](docs/AI_EVALUATION.md)

</details>

---

<p align="center">
  No backend · <a href="PRIVACY.md">Privacy Policy</a> · <a href="LICENSE">MIT License</a> · <a href="https://github.com/FAYOO777/oripel/issues">Issues</a>
</p>
