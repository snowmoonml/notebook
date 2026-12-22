# Snowmoon Notebook landing page

Static landing page for Snowmoon Notebook, written in TypeScript and React
with CSS Modules. It shows a one-line local install command and links to the
[GitHub repository](https://github.com/snowmoonml/notebook).

The built assets (`landing.js`, `landing.css`) are committed alongside
`index.html`, so the folder can be served directly with no build step on the
host.

## Develop

```sh
pnpm --dir landing install --frozen-lockfile
pnpm --dir landing typecheck
pnpm --dir landing build
```

`pnpm --dir landing build` bundles `src/main.tsx` into `landing.js` and
`landing.css` in this folder.

## Preview

```sh
python3 -m http.server 8000 --directory landing
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000).

## Structure

- `src/main.tsx`, `src/App.tsx` — application entry and page composition
- `src/components/` — `SiteHeader`, `Hero`, `InstallCommand`, `CopyButton`,
  `ShowcaseWindow`, `PixelSnow`, and their CSS Modules
- `src/config/site.ts` — shared links and asset paths
- `src/hooks/`, `src/lib/` — reusable clipboard and class-name utilities
- `src/styles/` — shared design tokens and global base styles
- `../shared/pixel-snow.ts` — pixel-snow engine shared with the Notebook UI
- `build.mjs`, `package.json`, `tsconfig.json` — build and typecheck tooling
- `logo.png`, `notebook-preview.png` — static images
