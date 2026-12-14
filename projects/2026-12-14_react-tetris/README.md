# REACT TRIS — React テトリス

React 18 + Vite 5 で構築したテトリスです。**GitHub Actions（sync-projects ワークフロー）が push 時に自動ビルドし、成果物をこのディレクトリのルートへ配置します。**

## 機能

- 7種バッグ（7-bag）ランダマイザによる出現ピース制御
- ホールド・ネクスト3ピース表示・ゴーストピース
- 回転キック（左右・上方向の壁キック）
- スコア計算（1/2/3/4段消しで 100/300/500/800 × レベル、ソフトドロップ +1/マス、ハードドロップ +2/マス）
- 10ラインごとにレベルアップし落下速度が上昇
- ベストスコアを localStorage に永続化
- キーボード + タッチボタン対応

## 操作

| 操作 | キー |
| --- | --- |
| 移動 | ← / → |
| ソフトドロップ | ↓ |
| 回転 | ↑ / X（右回転）、Z（左回転） |
| ハードドロップ | Space |
| ホールド | C / Shift |
| ポーズ | P / Esc |

## 技術

- React 18（関数コンポーネント + hooks、ゲームロジックは `src/game.js` に分離し DOM 非依存）
- Vite 5（`vite.config.js` で `root: 'src'` / `base: './'` / `outDir: '../dist'` — リポジトリの CI 自動ビルド規約に準拠）
- 外部ライブラリへのネットワーク通信なし（ビルド時にバンドルされ単一ディレクトリで完結）

## ソース構成

```text
projects/2026-12-14_react-tetris/
├── package.json        # build スクリプト付き（CI がこれを検出してビルド）
├── package-lock.json   # npm ci 用
├── vite.config.js
├── src/
│   ├── index.html      # Vite エントリ（タイトル・meta記述）
│   ├── main.jsx
│   ├── App.jsx         # UI・状態管理
│   ├── game.js         # テトリスコアロジック（DOM非依存）
│   └── styles.css
└── README.md
```
