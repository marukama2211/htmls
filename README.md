# htmls

> **Live Gallery:** [https://marukama2211.github.io/htmls/](https://marukama2211.github.io/htmls/)

LLM や自分で作成した**Webアプリケーション（単一HTML・マルチファイル・ビルド成果物を問わず）・実験作・可視化ページ**を集約し、自動一覧化・公開するアーカイブ＆ポータルリポジトリです。

---

## 仕組み（自動化パイプライン）

人間や LLM がやることは **`projects/YYYY-MM-DD_<slug>/` に Webアプリ一式（エントリは `index.html`）と `README.md` を置くだけ** です。CSS / JS / 画像 / Web Workers / WebAssembly などの追加ファイルやサブディレクトリ構成は自由で、CDN読み込みも可。ファイル名の正規化と一覧データ（`projects.json`）の生成は GitHub Actions 上の Python スクリプト（`scripts/sync_projects.py`）が自動で処理します。

```mermaid
flowchart LR
    A["人間 / LLM<br/>projects/YYYY-MM-DD_slug/ へ push"] --> B["GitHub Actions<br/>scripts/sync_projects.py"]
    B --> C["ビルド（必要時）・正規化・メタデータ抽出"]
    C --> D["projects.json 自動更新"]
    D --> E["GitHub Pages 公開<br/>marukama2211.github.io/htmls/"]
```

### 自動で行われること
1. **自動ビルド**: `package.json` に `build` スクリプトを持つプロジェクトを検出し、CI 上で `npm run build` を実行して成果物をプロジェクトルートへ配置します（`node_modules` はコミット不要。ソースはサブディレクトリに置く）。
2. **ファイル名正規化**: `projects/<dir>/` 内に `index.html` が無い場合、直下の任意の `.html` / `.htm` を自動で `index.html` にリネームします（サブディレクトリは走査しません）。
3. **メタデータ抽出**: HTML 内の `<title>`・`<meta name="description">`・`<meta name="keywords">` を自動解析します。
4. **データ更新**: ルートの [`projects.json`](./projects.json) を自動更新し、[`index.html`](./index.html)（GitHub Pages トップページ）のギャラリーに反映します。

---

## 公開プロジェクト一覧

- **ギャラリー（GitHub Pages）**: [https://marukama2211.github.io/htmls/](https://marukama2211.github.io/htmls/)
- **一覧データ（JSON）**: [`projects.json`](./projects.json)

---

## 投稿方法（人間・LLM共通）

詳しいエージェント向け規則は [`AGENTS.md`](./AGENTS.md) を参照してください。

- `projects/YYYY-MM-DD_<英語ケバブケース>/` ディレクトリを作成し、その中に `index.html`（または任意の `.html`）と `README.md` を入れて `main` へ push（または PR）する。
- **ビルド必須アプリ（Vite / webpack 等）**: `build` スクリプト付きの `package.json` とソースをコミットすれば push 時に CI が自動ビルドしてギャラリーに登録します（ソースはサブディレクトリに置き、ルートの `index.html` はコミットしない）。ローカルでビルドした成果物を直接コミットしても可（この場合は `package.json` の `build` スクリプトを削除する。残しているとCIが再ビルドして失敗する）。バンドラの `base` は必ず相対パス（`base: './'`）。詳細は [`AGENTS.md`](./AGENTS.md) 参照。

---

## リポジトリ構成

```text
htmls/
├── projects/               # プロジェクト格納先（ここに直接追加）
│   └── YYYY-MM-DD_slug/
│       ├── index.html      # エントリHTML（任意名も自動でindex.html化）
│       ├── assets/...      # 任意: JS/CSS/画像/Workers/WASM など自由に追加可
│       ├── src/...         # 任意: ソース・ビルド設定の同梱も可（node_modules は不可）
│       └── README.md       # 任意のプロジェクト説明
├── scripts/
│   ├── build_projects.py   # ビルド必須プロジェクトの検出・CIビルド・成果物配置
│   └── sync_projects.py    # HTML正規化・メタデータ抽出・projects.json更新スクリプト
├── .github/workflows/      # 自動実行ワークフロー
├── projects.json           # 自動生成される公開プロジェクト一覧データ
├── index.html              # GitHub Pages トップページ（projects.jsonを読み込む静的ギャラリー）
├── README.md               # リポジトリ説明（静的）
└── AGENTS.md               # LLM向けルール定義
```
