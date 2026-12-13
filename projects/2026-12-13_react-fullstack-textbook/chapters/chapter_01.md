# 第1章 React 19.3 とフルスタック Web アーキテクチャの全体像

## 1.1 この章の学習目標と前提知識

- **前提知識**: HTML / CSS、JavaScript (ES2022+)、TypeScript の基本的な型構文、HTTP のリクエスト・レスポンスの基礎。
- **到達目標**:
  1. なぜ現代の React 開発において「ライブラリ単体」ではなく「フルスタックフレームワーク」が公式推奨されるのかを説明できる。
  2. CSR / SSR / RSC (React Server Components) / Streaming の違いをネットワーク往復回数とバンドルサイズの観点から比較できる。
  3. React `v19.3` と Next.js `v16.5`（および React Router v7/v8）がフルスタックアプリで担う役割分担を把握する。

---

## 1.2 なぜ「フルスタック React」が必要なのか

React 公式ドキュメント（[Creating a React App](https://react.dev/learn/creating-a-react-app)）は、ページの一部だけに React を組み込む用途を除き、新規にアプリ全体を構築する場合は **Next.js (App Router)** や **React Router** などのフルスタックフレームワークを使うことを推奨しています。

従来の SPA（Single-Page Application / CSR）だけで構築する場合、アプリが大きくなるにつれて以下の構造的課題が顕在化します。

1. **ネットワークウォーターフォールの発生**: ブラウザが空の HTML を受信 → JavaScript バンドルをダウンロード・実行 → API からデータをフェッチ → ようやく画面描画、という直列待ちが発生します。
2. **バンドルサイズの肥大化**: Markdown パーサー、日付ライブラリ、バリデーションライブラリなど、本来サーバー側で処理すれば済む依存関係までクライアントに送信されます。
3. **API 境界のボイラープレート**: UI コンポーネントが必要とするデータごとに REST/GraphQL エンドポイントを手動で設計し、認証チェックと型定義を二重管理する必要があります。

フルスタック React アーキテクチャ（RSC + Server Functions）は、**「サーバーで実行すべきコンポーネント・データ取得」と「ブラウザで対話的に動くコンポーネント」を同一の React コンポーネントツリー内でシームレスに統合**することで、これらの課題を解決します。

---

## 1.3 レンダリング戦略の比較（CSR / SSR / RSC / Streaming）

| レンダリング方式 | 初期 HTML の生成場所 | クライアントへの JS 送信量 | データ取得のタイミング | 主な適材適所 |
| :--- | :--- | :--- | :--- | :--- |
| **CSR (SPA)** | ブラウザ（初期は空に近い HTML） | 全コンポーネント＋全依存ライブラリ | JS 実行後（クライアントから API 呼び出し） | 認証内・高度なクライアント操作が中心のツール |
| **従来型 SSR** | サーバー（全コンポーネントを HTML 化） | 全コンポーネント（Hydration のため） | サーバー描画前に全データ取得を待機 | SEO 重視だが、大きなデータ待ちがボトルネックになりやすい |
| **RSC + Streaming** | サーバー（Server Component は HTML + RSC Payload 化） | **Client Component のみ**（Server Component は 0 KB） | コンポーネント単位でサーバー直接取得＋`<Suspense>` で段階配信 | モダンなフルスタック Web アプリ全般 |

```mermaid
flowchart LR
  subgraph Client["ブラウザ (Client)"]
    HTML["初期 HTML (Shell)"]
    Hydrate["Client Component のみ Hydration"]
    UI["インタラクティブな UI"]
  end
  subgraph Server["サーバー (Node.js / Edge)"]
    RSC["Server Components<br/>(DB / 秘密鍵 / 重いライブラリ)"]
    Payload["RSC Payload + HTML Stream"]
    DB[("PostgreSQL / 外部 API")]
  end
  RSC -->|"直接クエリ"| DB
  RSC --> Payload
  Payload -->|"1往復で段階配信"| HTML
  HTML --> Hydrate --> UI
```

---

## 1.4 React 19.3 と Next.js 16.5 の役割分担

2026年12月時点の最新安定版エコシステムでは、React 本体とフレームワークの責務が明確に分かれています。

- **React 19.3 (`react` / `react-dom`)**:
  - **UI プリミティブと宣言的非同期**: `Suspense`, `use()`, `useTransition`, `useActionState`, `useOptimistic`
  - **19.3 新機能**: `<ViewTransition>`（画面・状態遷移の滑らかなアニメーション）、`Fragment Refs`（ラッパー DOM なしでの複数子要素制御）、`use(browser())`（クライアント専用処理の明示的オプトアウト）、Trusted Types サポート、Server Components での `<Context>` 直接レンダリング（[React 19.3 Release Blog](https://react.dev/blog/2026/09/09/react-19-3)）。
  - **RSC 仕様**: `'use client'` と `'use server'` ディレクティブによるサーバー・クライアント境界の定義。
- **Next.js 16.5 (`next`)**:
  - **ルーティングとレイアウト**: `app/` ディレクトリ規約によるファイルシステムルーティング。
  - **バンドラとコンパイラ**: **Turbopack**（標準ビルドツール）と **React Compiler 1.0**（`reactCompiler: true` による自動メモ化）の安定統合。
  - **明示的キャッシング**: **Cache Components**（`'use cache'`, `cacheLife`, `cacheTag`, `updateTag`）による静的シェルと動的ストリームの統合。
  - **ネットワーク境界**: `proxy.ts`（旧 `middleware.ts` の後継）によるリクエスト前処理。

> **React Router v7 / v8 との比較**: Shopify らが開発する React Router（v7 で Remix v2 を統合、v8.x が最新）も `react.dev` が推奨するフルスタックフレームワークです。Web 標準の Request/Response API に強く準拠し、任意のランタイム（Node.js / Cloudflare Workers / Deno 等）へデプロイしやすい特徴があります。本書では実務採用例と RSC/Cache Components の体系が最も充実している **Next.js 16.5 App Router** を主軸に解説します。

---

## 1.5 最小フルスタック構成のコード例

Next.js 16.5 では、`npx create-next-app@latest` で App Router・TypeScript・Tailwind CSS・Turbopack 構成のプロジェクトを即座に作成できます。以下は、サーバー側でデータを直接読み込み、クライアント側の対話部品と組み合わせる最小例です（Next.js 16.5 / React 19.3）。

```tsx
// app/page.tsx (Server Component: デフォルト)
import { CounterButton } from './_components/counter-button';

// サーバー上でのみ実行される非同期コンポーネント
export default async function HomePage() {
  // サーバー環境変数や DB クエリを直接扱える（ブラウザには送信されない）
  const serverTimestamp = new Date().toISOString();

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-bold">React 19.3 + Next.js 16.5</h1>
      <p className="mt-2 text-sm text-slate-600">
        サーバー生成時刻: {serverTimestamp}
      </p>
      <div className="mt-6">
        <CounterButton initialCount={0} />
      </div>
    </main>
  );
}
```

```tsx
// app/_components/counter-button.tsx (Client Component)
'use client';

import { useState } from 'react';

export function CounterButton({ initialCount }: { initialCount: number }) {
  const [count, setCount] = useState(initialCount);

  return (
    <button
      type="button"
      onClick={() => setCount((c) => c + 1)}
      className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
    >
      クリック回数: {count}
    </button>
  );
}
```

### よくある間違い（アンチパターン）
- **ページ全体に `'use client'` を付けてしまう**: `app/page.tsx` の先頭に `'use client'` を書くと、その配下のデータ取得や重いライブラリまでクライアントバンドルに含まれてしまいます。`'use client'` は**状態やイベントハンドラが必要な末端コンポーネント**に限定します。

---

## 1.6 参照資料・OSS リポジトリ

- [React 公式: Creating a React App](https://react.dev/learn/creating-a-react-app)
- [React 19.3 リリースブログ](https://react.dev/blog/2026/09/09/react-19-3)
- [Next.js 16 リリースブログ](https://nextjs.org/blog/next-16) / [Next.js 16.5 リリースブログ](https://nextjs.org/blog/next-16-5)
- [React Router 公式ドキュメント](https://reactrouter.com/)
- 代表的 OSS 実装例: [`vercel/next-learn`](https://github.com/vercel/next-learn)（公式フルスタック学習ダッシュボード）

---

## 1.7 理解度確認クイズ

1. **React Server Components (RSC) を採用したアプリにおいて、Server Component 内で `import` されたマークダウン変換ライブラリはクライアントの JS バンドルにどう影響するか？**
   - A. 初期ロードを高速化するため、遅延ロード用の別チャンクとしてブラウザに送信される
   - B. サーバー上で HTML / RSC Payload への変換に使われるのみで、クライアント JS バンドルには含まれない
   - C. `'use client'` が付いた子コンポーネントがある場合のみクライアントに送信される
   - **正解**: **B**
   - **解説**: Server Component のコードとそれが依存するサーバー専用モジュールはブラウザに一切送信されません（0 KB）。これによりバンドルサイズを劇的に削減できます。

2. **従来型 CSR (SPA) と比較したとき、RSC + `<Suspense>` Streaming が初期表示体験 (LCP/FCP) を改善できる最大の理由は何か？**
   - A. ブラウザの `localStorage` にすべての API レスポンスを自動保存するから
   - B. JS のダウンロード完了を待たずにサーバー側で HTML シェルとデータ取得を並列化し、1 往復のストリームで段階配信できるから
   - C. React 19 からブラウザが TypeScript を直接コンパイルせずに実行できるようになったから
   - **正解**: **B**
   - **解説**: CSR では「HTML 取得 → JS 取得・実行 → API 取得」のウォーターフォールが避けられませんが、RSC + Streaming ではサーバーがデータに近い位置で並列取得し、準備できた UI から順次ブラウザへ送り出せます。
