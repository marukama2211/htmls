# htmls

> **Live Gallery:** [https://marukama2211.github.io/htmls/](https://marukama2211.github.io/htmls/)

LLM や自分で作成した**Webアプリケーション（単一HTML・マルチファイル・ビルド成果物を問わず）・実験作・可視化ページ**を集約し、自動一覧化・公開するアーカイブ＆ポータルリポジトリです。

## 仕組み（自動化パイプライン）

人間や LLM がやることは **`projects/YYYY-MM-DD_<slug>/` に Webアプリ一式（エントリは `index.html`）と `README.md` を置くだけ** です。CSS / JS / 画像 / Web Workers / WebAssembly などの追加ファイルやサブディレクトリ構成は自由で、CDN読み込みも可。ポータル（`portal/`）および各プロジェクトのビルド、ファイル名の正規化、一覧データ（`projects.json`）・サイトマップ（`sitemap.xml`）・構造化データ（JSON-LD）の生成は GitHub Actions 上で自動的に処理されます。

```mermaid
flowchart LR
    A["人間 / LLM<br/>projects/ または portal/ へ push"] --> B["GitHub Actions (read-only)<br/>build_projects.py & sync_projects.py"]
    B --> C["ビルド・OGP PNG生成・メタデータ抽出"]
    C --> D["Artifact 経由で生成物をコミット<br/>index.html / projects.json / sitemap.xml"]
    D --> E["GitHub Pages 公開<br/>marukama2211.github.io/htmls/"]
```

### 自動で行われること
1. **ポータル & プロジェクト自動ビルド**: `portal/`（React + Vite）および `package.json` に `build` スクリプトを持つプロジェクトを検出し、権限分離された CI ジョブ上でビルドして成果物を配置します（`portal/` は `package-lock.json` に基づく `npm ci` を必須化）。
2. **ファイル名正規化**: `projects/<dir>/` 内に `index.html` が無い場合、直下の任意の `.html` / `.htm` を自動で `index.html` にリネームします（サブディレクトリは走査しません）。
3. **メタデータ抽出**: HTML 内の `<title>`・`<meta name="description">`・`<meta name="keywords">`・任意の `<meta name="x-category" content="game|design|tool|learning">` を自動解析します。
4. **データ・SEO生成**: ルートの [`projects.json`](./projects.json)・[`sitemap.xml`](./sitemap.xml)・`assets/og-card.png`（1200×630 PNG）および [`index.html`](./index.html) 内の JSON-LD / noscript カタログを自動更新します。
   - GitHub Pages のプロジェクトサイト（`/htmls/` 配下）ではサブパス上の `robots.txt` は検索エンジンに参照されないため配置していません。検索インデックス登録には Google Search Console へ `https://marukama2211.github.io/htmls/sitemap.xml` を直接送信する運用を想定しています。

## 公開プロジェクト一覧

- **ギャラリー（GitHub Pages）**: [https://marukama2211.github.io/htmls/](https://marukama2211.github.io/htmls/)
- **一覧データ（JSON）**: [`projects.json`](./projects.json)
- **サイトマップ**: [`sitemap.xml`](./sitemap.xml)

## 投稿方法（人間・LLM共通）

詳しいエージェント向け規則は [`AGENTS.md`](./AGENTS.md) を参照してください。

- `projects/YYYY-MM-DD_<英語ケバブケース>/` ディレクトリを作成し、その中に `index.html`（または任意の `.html`）と `README.md` を入れて作業ブランチから PR を作成する。
- **ビルド必須アプリ（Vite / webpack 等）**: `build` スクリプト付きの `package.json` とソースをコミットすれば `main` マージ時に CI が自動ビルドしてギャラリーに登録します（ソースはサブディレクトリに置き、ルートの `index.html` はコミットしない）。バンドラの `base` は必ず相対パス（`base: './'`）。詳細は [`AGENTS.md`](./AGENTS.md) 参照。

## リポジトリ構成

```text
htmls/
├── portal/                 # ポータルアプリ本体（React + TypeScript + Vite + Tailwind CSS v4）
│   ├── src/                # コンポーネント・カタログ分類ロジック・単体テスト
│   ├── package.json        # ポータル依存定義
│   └── package-lock.json   # CI再現ビルド用ロックファイル
├── assets/
│   ├── og-card.svg         # OGPカード元SVG（CIで og-card.png 1200×630 を自動生成）
│   └── portal/             # CIが生成するポータルビルド成果物（JS/CSS）
├── projects/               # プロジェクト格納先（ここに直接追加）
│   └── YYYY-MM-DD_slug/
│       ├── index.html      # エントリHTML（任意名も自動でindex.html化）
│       ├── assets/...      # 任意: JS/CSS/画像/Workers/WASM など自由に追加可
│       ├── src/...         # 任意: ソース・ビルド設定の同梱も可（node_modules は不可）
│       └── README.md       # 任意のプロジェクト説明
├── scripts/
│   ├── build_projects.py   # ポータルおよびビルド必須プロジェクトのCIビルド・成果物配置
│   ├── sync_projects.py    # HTML正規化・メタデータ抽出・projects.json / sitemap.xml / JSON-LD 更新
│   └── test_sync_projects.py # Python 単体テスト
├── .github/workflows/      # sync-projects.yml（main反映）/ verify-pr.yml（PR検証）
├── projects.json           # 自動生成される公開プロジェクト一覧データ
├── sitemap.xml             # 自動生成されるサイトマップ
├── index.html              # 自動生成される GitHub Pages トップページ
├── THIRD_PARTY_NOTICES.md  # サードパーティUIコンポーネントおよび依存ライセンス表記
├── README.md               # リポジトリ説明
└── AGENTS.md               # LLM向けルール定義
```
