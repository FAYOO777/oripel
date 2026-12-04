<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/oripel-lockup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/oripel-lockup-light.png">
    <img src="docs/assets/oripel-lockup-light.png" alt="Oripel" height="64">
  </picture>
</h1>

A local-first browser extension that brings search, favorite sites, and browser bookmarks together on your new tab page.

[简体中文](README.md) · English

[v1.2.0](CHANGELOG.md#120---2026-12-04) · [MIT License](LICENSE) · Chrome / Firefox / Edge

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
| Firefox Add-ons                                                                                                     | In review |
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

## Features

- **Search island** lets you switch search engines, open a URL directly, or search your local sites and bookmarks.
- **Navigation island** groups your favorite sites by category and expands into a half-screen board for browsing all categories.
- **Browser bookmarks** can be viewed and organized directly after you grant permission.
- **Personalization** includes 12 themes with light and dark modes, background patterns, wallpapers, and seven offline wordmark fonts. Preview changes live in settings.
- **First-run welcome card** lets you get started right away or take an optional four-step tour.
- **English and Simplified Chinese interface** lets you follow your system language or select either language. Switch languages instantly or replay the tour in **Preferences → General**.
- **Pel** is an optional start-page assistant that uses your own DeepSeek API key to find and organize local content, including multi-step site, category, and native bookmark cleanup, deep thinking, and local usage statistics. It asks for your confirmation before making changes.
- **Local data and backups** require no Oripel account. Export your settings and site catalog to an `.oripelbackup` file and validate it before restoring.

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
