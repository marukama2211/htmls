# AGENTS.md

## Workflow

- Always do work on a work branch, never directly on `main`: create one with `git checkout -b vibe/<short-slug>` from the latest `origin/main` (or switch to the existing branch for the task), commit there, and open a pull request. Do not push to `main`.

Check `projects.json` first to decide whether this is an update or a new project:

- **If a matching project exists**: Edit the files inside its existing `projects/<id>/` folder.
- **If it is new**: Create `projects/YYYY-MM-DD_<slug>/` (today's date, lowercase English kebab-case `<slug>`).

## Project layout

- `index.html`: Entry point at the project root, with `<title>` (optional: `<meta name="description">`, `<meta name="keywords">`, `<meta name="x-category" content="game|design|tool|learning">`). If the folder has no `index.html`, the sync workflow renames one top-level `.html`/`.htm` to `index.html` (subdirectories are not scanned). Exception: CI auto-build projects generate `index.html` from the build output — see below.
- `README.md`: Brief Japanese explanation for humans (title, summary, usage).
- Any other web app files are allowed: CSS / JS / 画像 / フォント / Web Workers / WebAssembly / 動画など。サブディレクトリ（`assets/` など）の構成は自由で、相対パスで参照する。CDN からのライブラリ読み込みも可。
- ソースとビルド設定（`src/`、`vite.config.js`、`package.json` など）を同梱してもよい。ただし `node_modules/` や公開に不要な中間生成物はコミットしない。

## Portal (`portal/`)

- ルートの `index.html` と `assets/portal/` は **`portal/`（React + TypeScript + Vite + Tailwind CSS v4）のビルド成果物として CI で自動生成** される。ポータルUIやメタデータを変更する場合は、ルートの `index.html` を直接編集せず `portal/` 配下を編集すること。
- `portal/package.json` の依存を変更した場合は、`portal/package-lock.json` も必ず更新してコミットする（CI は `npm ci` を強制実行する）。
- ルートの `sitemap.xml` および `index.html` 内の JSON-LD / noscript カタログは `scripts/sync_projects.py` が自動生成する。`assets/og-card.png`（1200×630 PNG）は CI 上で `assets/og-card.svg` から自動生成される。

## Apps that require a build (Vite / webpack / etc.)

Two supported ways:

- **CI auto-build (recommended)**: Commit the sources with a `package.json` that has a `build` script. The `sync-projects` workflow builds it on push to `main` (`npm ci` when `package-lock.json` exists, else `npm install` → `npm run build`), copies the build output (`dist/` or `build/`) to the project root, and deletes the output directory. Requirements:
  - Keep sources in a subdirectory and **do not commit `index.html` at the project root** — the workflow generates it from the build output. The workflow commits the generated output back to `main`, and the next build deletes stale generated entries (`index.html`, `assets/`, …) matching the build output before re-copying, so re-runs stay idempotent.
  - Vite layout example: `vite.config.js` with `root: 'src'`, `base: './'`, `build: { outDir: '../dist', emptyOutDir: true }`, entry at `src/index.html`.
  - `base` must be relative (`'./'`): `base: '/'` breaks under `https://marukama2211.github.io/htmls/projects/<slug>/`.
  - A failed CI build stops the sync step too (the gallery is not updated until it is fixed).
- **Manual**: Build locally and commit the output at the project root (never a nested `dist/` — it would be silently skipped by the gallery), same relative `base` rule. In this case remove the `build` script from `package.json` (or drop `package.json`): if the `build` script stays, CI rebuilds and replaces the committed root `index.html` with its own output.

`node_modules/` must not be committed (`.gitignore` covers it).

## Operational notes

- `projects.json`, `sitemap.xml`, `index.html`, `assets/portal/`, `assets/og-card.png` は `sync-projects` ワークフローにより自動生成される — 手動で直接編集しないこと。
- PR 作成・更新時は `verify-pr` ワークフロー（`contents: read`）が Python 単体テスト・`portal/` のテストおよびビルド・`sync_projects.py` の冪等性を自動検証する。`sync-projects` によるビルド成果物のコミットは `main` への push 時のみ実行される。
- A failed CI build stops the sync step for **all** projects, so the whole gallery stops updating until it is fixed.

Use a Japanese commit message (e.g., `feat: projectsにポモドーロタイマーを追加` / `fix: projectsのCHRONOSを更新`).
