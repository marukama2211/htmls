# React 19.3 & Next.js 16.5 フルスタック Web アプリ開発 インタラクティブ参考書

React `v19.3` と Next.js `v16.5`（App Router）を一次資料に基づいて体系的に学べる、単一ファイル完結型のインタラクティブ技術参考書です。

## 主な特徴

* **全10章の体系的カリキュラム**:

   1. React 19.3 とフルスタック Web アーキテクチャの全体像

   2. React 19 現代的 UI 基盤と状態管理（`use()`, `useTransition`, `<ViewTransition>`, `Fragment Refs`, React Compiler 1.0）

   3. App Router とファイルシステム・ルーティング設計（`proxy.ts`、Route Groups、Private Folders）

   4. Server Components と Client Components の境界設計（Composition パターン、`server-only`、`use(browser())`）

   5. データ取得・Streaming・エラーハンドリング（`Promise.all`、`<Suspense>`、`error.tsx` / `catchError`）

   6. Server Functions / Server Actions とミューテーション（`useActionState`, `useOptimistic`, `route.ts` 比較）

   7. Cache Components（`'use cache'`, `cacheLife`, `cacheTag`, `updateTag`, `revalidateTag`）

   8. データベース連携と Data Access Layer（DAL）設計（`React.cache()`, DTO パターン）

   9. 認証・認可・データセキュリティ（多層防御、IDOR 対策、Trusted Types）

  10. テスト・パフォーマンス最適化・本番デプロイ（Vitest, Playwright, Turbopack, `standalone`）

* **オフライン対応の静的プリレンダリング**: 全章をビルド時に HTML 化しており、ネットワーク遮断環境でも快適に閲覧できます。

* **学習進捗・理解度クイズ**: 各章末尾の確認クイズ（初期非表示・即時正誤判定＋解説）と、`localStorage` による進捗管理を搭載。

* **ブラウザ内インタラクティブ実験室**: クライアント側で実際に動作する `useOptimistic` ロールバックシミュレーターと、`sample_tasks.json` 連携 JavaScript サンドボックスを搭載（サーバー専用コードは疑似実行せず明示区別）。

## 使い方

1. `index.html` をブラウザで開く（または Canvas プレビュー上で操作する）。

2. 左側サイドバー（モバイルでは「目次」ボタン）から章を選択し、検索欄でキーワード絞り込みが可能。

3. 「ブラウザ実験室」タブで状態遷移シミュレーションや JavaScript コードを実行し、「資料/データ」タブから `sample_tasks.json` を確認・ダウンロードできます。