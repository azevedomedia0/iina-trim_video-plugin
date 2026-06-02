# Docs Site and CI

> VitePress documentation site (`docs/`) and GitHub Actions deploy workflow (`.github/workflows/deploy.yml`) — separate from the plugin source, deployed to GitHub Pages on every push to `main`.

**Source**: `docs/.vitepress/config.ts`, `.github/workflows/deploy.yml`, `docs/package.json`

<overview>
## Overview

The `docs/` directory is a completely isolated VitePress site with its own `package.json`. It is not part of the IINA plugin install — users install the plugin from the repo root; docs are for the project website only.

The GitHub Actions workflow builds the docs on every push to `main` and deploys the static output to GitHub Pages using `actions/deploy-pages@v4`.
</overview>

<key_concepts>
## Key Concepts

### Directory isolation

```
/                          ← IINA plugin root (installed by IINA)
├── index.js
├── overlay.html
├── Info.json
├── package.json           ← plugin npm metadata (devDep: iina-plugin-definition)
└── docs/                  ← VitePress site (separate package)
    ├── package.json       ← docs deps: vitepress, @mussi/vitepress-theme, vue
    ├── .vitepress/
    │   └── config.ts      ← VitePress config
    └── src/
        └── index.md       ← docs home page
```

Run `npm install` inside `docs/` to install docs dependencies — they are not in the root `package.json`.

### VitePress config (`docs/.vitepress/config.ts`)

The `base` path switches between production and development:

```ts
const isProd = process.env.NODE_ENV === 'production';

export default defineConfig({
  base: isProd ? '/iina-trim_video-plugin/' : '/',
  title: 'IINA Trim Plugin',
  // nav, sidebar, theme, social links ...
});
```

This is critical: GitHub Pages serves the site under `/iina-trim_video-plugin/`. Without the correct `base`, all asset paths break in production. Local dev uses `/` so `vitepress dev` works without the repo name prefix.

### GitHub Actions workflow (`.github/workflows/deploy.yml`)

```yaml
name: Deploy Docs

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '24'
      - name: Install docs deps
        run: npm install
        working-directory: docs
      - name: Build docs
        run: npm run build
        working-directory: docs
      - uses: actions/upload-pages-artifact@v3
        with:
          path: docs/.vitepress/dist
      - uses: actions/deploy-pages@v4
```

Key points:
- Node 24 (matches `setup-node` version)
- `working-directory: docs` for install and build steps
- Artifact path: `docs/.vitepress/dist` — VitePress output directory
- Deployment uses the `pages` / `id-token` permissions (required for `deploy-pages`)

### Docs dependencies (`docs/package.json`)

```json
{
  "devDependencies": {
    "vitepress": "^0.22.3",
    "@mussi/vitepress-theme": "*",
    "vue": "^3.2.31"
  },
  "scripts": {
    "dev":   "vitepress dev src",
    "build": "vitepress build src"
  }
}
```

`@mussi/vitepress-theme` is the custom theme. `vue` is a required peer for VitePress.
</key_concepts>

<usage>
## Usage

### Run docs locally

```bash
cd docs
npm install
npm run dev
# → http://localhost:5173/
```

### Build docs for production

```bash
cd docs
npm run build
# Output: docs/.vitepress/dist/
```

### Add a new docs page

1. Create `docs/src/my-page.md`
2. Add it to the sidebar in `docs/.vitepress/config.ts`:

```ts
sidebar: [
  { text: 'My Page', link: '/my-page' }
]
```

### Update the theme

Change `@mussi/vitepress-theme` version in `docs/package.json` and run `npm install` inside `docs/`.
</usage>

<gotchas>
## Gotchas

- **`npm install` at the repo root installs only `iina-plugin-definition`** — it does NOT install VitePress. Always `cd docs && npm install` separately.
- **`base` path mismatch breaks GitHub Pages** — if assets 404 in production, check that `config.ts` sets `base: '/iina-trim_video-plugin/'` when `NODE_ENV === 'production'`. The workflow sets this automatically via `npm run build`.
- **VitePress `^0.22.3` is an older API** — the `config.ts` schema differs from VitePress 1.x. Don't copy config snippets from VitePress 1.x docs.
- **GitHub Pages must be configured to deploy from GitHub Actions** — in repo Settings → Pages → Source, select "GitHub Actions". The workflow will fail silently if Pages is set to deploy from a branch instead.
- **The docs site is unrelated to the plugin install** — changing docs never affects `index.js` or `overlay.html`. Plugin users install from the repo root, not from `docs/`.
</gotchas>
