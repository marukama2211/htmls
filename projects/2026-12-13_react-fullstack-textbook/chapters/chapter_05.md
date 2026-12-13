# 第5章 データ取得・Streaming・エラーハンドリング

## 5.1 この章の学習目標と前提知識

- **前提知識**: 第1〜4章の内容、JavaScript の `Promise` / `async`・`await`。
- **到達目標**:
  1. Server Components における `fetch` と直接 DB クエリの使い分け、およびリクエスト単位の重複排除を理解する。
  2. 直列ウォーターフォールを避け、`Promise.all` と `<Suspense>` による段階的ストリーミングを実装できる。
  3. 「想定内エラー（戻り値モデル）」と「想定外例外（`error.tsx` / `catchError`）」を明確に分離して設計できる。

---

## 5.2 Server Components でのデータ取得と並列化

Server Components は `async` 関数として記述でき、任意の非同期 I/O（`fetch` や ORM / PostgreSQL クエリ）を直接 `await` できます（[Fetching Data](https://nextjs.org/docs/app/getting-started/fetching-data)）。

Next.js 16 では、**`fetch` やデータベースクエリはデフォルトでキャッシュされません**。リクエストごとに最新データが取得されるため、意図しない古いデータ表示が起きない一方、重いクエリがページ全体の表示をブロックしないよう**並列化とストリーミング**が重要になります。

### 実例：`vercel/next-learn` に見る並列フェッチ
公式学習リポジトリ [`vercel/next-learn` (`dashboard/starter-example/app/lib/data.ts`)](https://github.com/vercel/next-learn/blob/main/dashboard/starter-example/app/lib/data.ts) では、独立した複数の集計クエリを直列に `await` せず、`Promise.all` で並列実行するパターンが示されています。

```ts
// app/lib/data.ts (vercel/next-learn の構成に準拠)
export async function fetchCardData() {
  // 互いに依存しないクエリは Promise を先に生成し、Promise.all で並列待機する
  const invoiceCountPromise = sql`SELECT COUNT(*) FROM invoices`;
  const customerCountPromise = sql`SELECT COUNT(*) FROM customers`;
  const invoiceStatusPromise = sql`
    SELECT
      SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END) AS "paid",
      SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END) AS "pending"
    FROM invoices`;

  const data = await Promise.all([
    invoiceCountPromise,
    customerCountPromise,
    invoiceStatusPromise,
  ]);

  return {
    numberOfInvoices: Number(data[0][0].count ?? '0'),
    numberOfCustomers: Number(data[1][0].count ?? '0'),
    totalPaidInvoices: formatCurrency(data[2][0].paid ?? '0'),
    totalPendingInvoices: formatCurrency(data[2][0].pending ?? '0'),
  };
}
```

---

## 5.3 `<Suspense>` による細粒度ストリーミング

`Promise.all` でも、最も遅いクエリが終わるまで画面全体が待たされる点には変わりありません。そこで、遅いデータ取得を専用の Server Component に切り出し、`<Suspense>` で囲むことで、**高速なシェルや他のセクションを先にブラウザへ配信**できます。

```tsx
// app/dashboard/page.tsx
import { Suspense } from 'react';
import { CardWrapper } from './_components/cards';
import { RevenueChart } from './_components/revenue-chart';

export default function DashboardPage() {
  return (
    <main className="p-6">
      <h1 className="text-2xl font-bold">ダッシュボード</h1>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Suspense fallback={<div className="h-32 animate-pulse rounded bg-slate-100" />}>
          <CardWrapper />
        </Suspense>
        <Suspense fallback={<div className="h-72 animate-pulse rounded bg-slate-100" />}>
          <RevenueChart />
        </Suspense>
      </div>
    </main>
  );
}
```

---

## 5.4 エラーハンドリングの2分類

Next.js のエラー処理は、性質の異なる2種類を明確に区別します（[Error Handling](https://nextjs.org/docs/app/getting-started/error-handling)）。

| 分類 | 具体例 | 推奨される実装パターン |
| :--- | :--- | :--- |
| **想定内のエラー (Expected Errors)** | バリデーション失敗、在庫切れ、外部 API の 4xx 応答 | `throw` せず**シリアライズ可能な戻り値**（例: `{ message: '...' }`）として返し、UI で表示 |
| **想定外の例外 (Uncaught Exceptions)** | DB 接続断、未定義のプロパティ参照、プログラムのバグ | 例外を `throw` し、最寄りの `error.tsx`（または `catchError`）でフォールバック UI を表示 |
| **リソース不在 (Not Found)** | 存在しない記事スラッグ・商品 ID | `notFound()` を呼び、`not-found.tsx` で 404 UI を表示 |

```tsx
// app/dashboard/error.tsx
'use client'; // Error Boundary は必ず Client Component にする

import { useEffect } from 'react';

export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // 監視サービスへエラーを送信
    console.error(error);
  }, [error]);

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-6">
      <h2 className="text-lg font-semibold text-red-800">データの読み込みに失敗しました</h2>
      <p className="mt-1 text-sm text-red-600">一時的な問題が発生した可能性があります。</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-4 rounded bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700"
      >
        再試行する
      </button>
    </div>
  );
}
```

> **豆知識**: ルートレイアウト (`app/layout.tsx`) 自体の例外を捕捉したい場合は、`app/global-error.tsx` を作成し、その中に `<html>` と `<body>` タグを定義します。また、ルートセグメント単位ではなく任意のコンポーネント単位でエラーを捕捉したい場合は `next/error` の `catchError` を使用できます。

---

## 5.5 参照資料・OSS リポジトリ

- [Next.js: Fetching Data](https://nextjs.org/docs/app/getting-started/fetching-data)
- [Next.js: Error Handling](https://nextjs.org/docs/app/getting-started/error-handling)
- OSS 実装例: [`vercel/next-learn` (`app/lib/data.ts`)](https://github.com/vercel/next-learn/blob/main/dashboard/starter-example/app/lib/data.ts)

---

## 5.6 理解度確認クイズ

1. **Server Functions 内でのフォームバリデーションエラーなど「想定内のエラー」を扱う場合、Next.js 公式が推奨する設計はどれか？**
   - A. 常に `throw new Error('Validation failed')` を投げて `error.tsx` に遷移させる
   - B. 例外を投げず、`{ message: 'エラー内容' }` のような通常の戻り値として返し、`useActionState` で UI に表示する
   - C. `window.alert()` でユーザーに通知する
   - **正解**: **B**
   - **解説**: 想定内のエラーは画面全体をクラッシュさせるべきではなく、戻り値としてモデリングして入力フォームの近くに親切に表示するのが推奨パターンです。

2. **ページ内の1つの重いデータ取得がページ全体の初回表示を遅らせないようにする最も効果的な方法はどれか？**
   - A. 重いデータ取得を行うコンポーネントを切り出し、`<Suspense fallback={...}>` で囲んでストリーミングする
   - B. `useEffect` の中で `setTimeout` を使って 3 秒遅らせる
   - C. すべてのデータを `localStorage` に事前に書き込んでおく
   - **正解**: **A**
   - **解説**: `<Suspense>` で境界を作ることで、他の静的な UI や高速なセクションを先にユーザーへ届け、遅い部分だけを後からストリームで差し込めます。
