<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/oripel-lockup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/oripel-lockup-light.png">
    <img src="docs/assets/oripel-lockup-light.png" alt="Oripel" height="64">
  </picture>
</h1>

A low-noise, low-friction start page for search, sites, and bookmarks, with Pel.

[简体中文](README.md) · English

[v1.3.2](CHANGELOG.md#132---2026-12-06) · [MIT License](LICENSE) · Chrome / Firefox / Edge

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/home-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/home-light.png">
  <img src="docs/assets/home-light.png" alt="Oripel new tab page with navigation on the left and search in the center" width="1280">
</picture>

| Half-screen category board                                                                      | 12 themes with live preview                                                   |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ![Navigation island expanded into a half-screen category board](docs/assets/expanded-board.png) | ![Theme picker and live preview in settings](docs/assets/settings-themes.png) |

## Install

| Store                                                                                                               | Status    |
| ------------------------------------------------------------------------------------------------------------------- | --------- |
| [Chrome Web Store](https://chromewebstore.google.com/detail/oripel/jmlmephdcdipbijllillalnfkgcnkkio)                | Available |
| [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/oripel/)                                                 | Available |
| [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/oripel/padjndbediedffnhoekkcmknngibgkfk) | Available |

### Build from source and load locally

Use Node.js 24 and pnpm 10.34.7. From the repository root, install dependencies and build for your browser.

```sh
pnpm install --frozen-lockfile
pnpm build:extension                              # Firefox
pnpm --filter @oripel/extension build:chromium     # Chrome / Edge
```

| Browser | How to load the extension                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Firefox | Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `apps/extension/.output/firefox-mv3/manifest.json`. |
| Chrome  | Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `apps/extension/.output/chrome-mv3/`.              |
| Edge    | Open `edge://extensions`, enable **Developer mode**, click **Load unpacked**, and select `apps/extension/.output/chrome-mv3/`.                |

Open a new tab to start using Oripel.

## Highlights

- **Back to the signal, less noise**: Keep daily search, favorite sites, and browser bookmarks clear and calm; expand the half-screen board when you want the full view, or enable a dedicated Oripel bookmark workspace to organize folders your way.
- **Fluid transitions, fewer layers**: Switching between the Search, Settings, and Pel islands—or expanding the Navigation island—morphs smoothly on the same canvas without stacking extra popups or pages.
- **Make it yours**: 12 curated palettes with light and dark modes, plus patterns, wallpapers, seven offline wordmark fonts, and left/right layouts with live preview.
- **Pel assistant**: Connect cloud models or local Ollama to add sites, organize and rename bookmarks, or adjust your start page using text or a screenshot. Off by default.
- **Simple and unobtrusive**: English and Simplified Chinese UI, no accounts, ads, or tracking. Export your setup to `.oripelbackup` and restore it in one click anytime.

## Local development

```sh
pnpm --filter @oripel/web dev --host 127.0.0.1   # Start the web preview
pnpm dev:ai                                      # Local Vite only: fixed DeepSeek proxy and separate dev key storage
pnpm check                                       # Run type, ESLint, and Prettier checks
pnpm build:web                                   # Build the web preview
```

`apps/web` serves UI development and testing. `apps/extension` is the product, and the local DeepSeek proxy and dev key storage stay out of production builds.

## Repository layout

```text
apps/extension/  Browser extension entry points and native APIs
apps/web/        Vite development preview and test entry point
packages/ui/     Shared React UI and design documentation
packages/core/   Search, navigation, preferences, backups, and Pel logic
tests/           Playwright tests
tooling/         Build plugins and verification scripts
docs/            Roadmap and development workflows
```

## Documentation

- **Features** · [Search](packages/ui/SEARCH.md) · [Navigation and bookmarks](packages/ui/NAVIGATION.md) · [Sites and categories](packages/ui/CONTENT-MANAGEMENT.md) · [Names and icons](packages/ui/IDENTITY.md) · [Pel](packages/ui/AI.md) · [Backups](packages/ui/BACKUPS.md)
- **Interface** · [Components and layout](packages/ui/COMPONENTS.md) · [Theming](packages/ui/THEMING.md) · [Typography](packages/ui/TYPOGRAPHY.md) · [Motion](packages/ui/MOTION.md)
- **Development** · [Roadmap](docs/ROADMAP.md) · [Development guidelines](AGENTS.md) · [Extension E2E](docs/EXTENSION_E2E.md) · [Component lab](docs/COMPONENT_LAB.md) · [AI evaluation](docs/AI_EVALUATION.md)

## Store review build

See the [store listing and review guide](docs/STORE_LISTING.md) for submission details, pinned tooling, and commands for reproducing the Firefox build from the source ZIP.

## Privacy and license

Oripel runs without its own backend. See the [privacy policy](PRIVACY.md) for how online search suggestions and Pel send data.

The project is licensed under the [MIT License](LICENSE).
