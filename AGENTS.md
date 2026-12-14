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

- ビルド成果物を **プロジェクトルート直下** にコミットする: `dist/index.html` の中身を `projects/<slug>/index.html` へ、`dist/assets/` を `projects/<slug>/assets/` へ配置。`dist/` をネストしたままコミットするとギャラリーに登録されない。
- バンドラの `base` は **必ず相対パス**（`base: './'`）。`base: '/'`（絶対パス）だと `https://marukama2211.github.io/htmls/projects/<slug>/` 配下でアセットが読めなくなる。

Use a Japanese commit message (e.g., `feat: projectsにポモドーロタイマーを追加` / `fix: projectsのCHRONOSを更新`).
