# AGENTS.md

Check `projects.json` first to decide whether this is an update or a new project:

- **If a matching project exists**: Edit the files inside its existing `projects/<id>/` folder.
- **If it is new**: Create `projects/YYYY-MM-DD_<slug>/` (today's date, lowercase English kebab-case `<slug>`).

## Project layout

- `index.html`: Entry point at the project root, with `<title>` (optional: `<meta name="description">`, `<meta name="keywords">`). If the folder has no `index.html`, the sync workflow renames one top-level `.html`/`.htm` to `index.html` (subdirectories are not scanned).
- `README.md`: Brief Japanese explanation for humans (title, summary, usage).
- Any other web app files are allowed: CSS / JS / 画像 / フォント / Web Workers / WebAssembly / 動画など。サブディレクトリ（`assets/` など）の構成は自由で、相対パスで参照する。CDN からのライブラリ読み込みも可。
- ソースとビルド設定（`src/`、`vite.config.js`、`package.json` など）を同梱してもよい。ただし `node_modules/` や公開に不要な中間生成物はコミットしない。

## Apps that require a build (Vite / webpack / etc.)

Two supported ways:

- **CI auto-build (recommended)**: Commit the sources with a `package.json` that has a `build` script. The `sync-projects` workflow builds it on push to `main` (`npm ci` when `package-lock.json` exists, else `npm install` → `npm run build`), copies the build output (`dist/` or `build/`) to the project root, and deletes the output directory. Requirements:
  - Keep sources in a subdirectory and **do not commit `index.html` at the project root** — the workflow generates it from the build output. If both exist, the build fails on purpose.
  - Vite layout example: `vite.config.js` with `root: 'src'`, `base: './'`, `build: { outDir: '../dist', emptyOutDir: true }`, entry at `src/index.html`.
  - `base` must be relative (`'./'`): `base: '/'` breaks under `https://marukama2211.github.io/htmls/projects/<slug>/`.
  - A failed CI build stops the sync step too (the gallery is not updated until it is fixed).
- **Manual**: Build locally and commit the output at the project root (never a nested `dist/`), same relative `base` rule.

`node_modules/` must not be committed (`.gitignore` covers it).

Use a Japanese commit message (e.g., `feat: projectsにポモドーロタイマーを追加` / `fix: projectsのCHRONOSを更新`).
