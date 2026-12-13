# 第6章 Server Functions / Server Actions とミューテーション

## 6.1 この章の学習目標と前提知識

- **前提知識**: 第1〜5章の内容、HTML `<form>` と `FormData` の基礎。
- **到達目標**:
  1. Server Functions と Server Actions の用語の違い（[`'use server'` directive](https://react.dev/reference/rsc/use-server)）と動作原理を説明できる。
  2. `<form action={...}>` + `useActionState` + `useOptimistic` を組み合わせたモダンなフォーム・状態更新を実装できる。
  3. Server Functions と Route Handlers (`route.ts`) を要件に応じて適切に使い分けられる。

---

## 6.2 Server Functions と `'use server'` ディレクティブ

React 19 のドキュメントでは、Client Component からネットワーク越しに呼び出せるサーバー上の非同期関数を **Server Functions** と呼び、そのうち `<form action={...}>` やトランジション内のデータ変更（Mutation）として使われるものを **Server Actions** と呼びます（[Server Functions - React](https://react.dev/reference/rsc/server-functions)）。

`app/actions.ts` の先頭に `'use server'` を置く（または関数本体先頭に置く）と、Next.js は内部的に暗号化された一意の Action ID を生成し、裏側で **POST リクエストのみを受け付けるエンドポイント**を自動構築します。

```mermaid
sequenceDiagram
  actor User as ユーザー
  participant Client as Client Component<br/>(useActionState / useOptimistic)
  participant Server as Server Action ('use server')
  participant DB as Database / Cache

  User->>Client: フォーム送信 (Submit)
  Client->>Client: useOptimistic で即座に仮表示
  Client->>Server: POST リクエスト (Action ID + シリアライズ引数)
  Server->>Server: 認証・認可・バリデーション
  Server->>DB: データ更新 + updateTag() / revalidatePath()
  Server-->>Client: 1往復で更新後UI + 戻り値を返却
  Client->>Client: 確定値でUIを整合
```

---

## 6.3 `useActionState` と `useOptimistic` の実践実装

React 19 では、フォーム送信中のペンディング状態・バリデーションエラー・楽観的 UI 更新を外部ライブラリなしで簡潔に書けます（[`useActionState`](https://react.dev/reference/react/useActionState), [`useOptimistic`](https://react.dev/reference/react/useOptimistic)）。

```tsx
// app/tasks/actions.ts
'use server';

import { updateTag } from 'next/cache';

export interface ActionState {
  error: string | null;
}

export async function createTaskAction(
  prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const title = String(formData.get('title') ?? '').trim();

  if (title.length < 2) {
    // 想定内エラーは throw せず戻り値として返す
    return { error: 'タスク名は2文字以上で入力してください。' };
  }

  // DB 保存処理（例: await db.insert(tasks).values({ title })）
  // ...

  // read-your-writes: 同一リクエスト内でキャッシュを即時失効・再取得
  updateTag('tasks');
  return { error: null };
}
```

```tsx
// app/tasks/_components/task-form.tsx
'use client';

import { useActionState, useOptimistic } from 'react';
import { createTaskAction, type ActionState } from '../actions';

interface Task {
  id: string;
  title: string;
  pending?: boolean;
}

export function TaskBoard({ initialTasks }: { initialTasks: Task[] }) {
  const [state, dispatchAction, isPending] = useActionState<ActionState, FormData>(
    createTaskAction,
    { error: null }
  );

  const [optimisticTasks, addOptimisticTask] = useOptimistic(
    initialTasks,
    (current: Task[], newTitle: string) => [
      ...current,
      { id: `temp-${Date.now()}`, title: newTitle, pending: true },
    ]
  );

  async function handleFormAction(formData: FormData) {
    const title = String(formData.get('title') ?? '').trim();
    if (title.length >= 2) {
      addOptimisticTask(title);
    }
    return dispatchAction(formData);
  }

  return (
    <div className="space-y-4">
      <form action={handleFormAction} className="flex gap-2">
        <input
          type="text"
          name="title"
          placeholder="新しいタスク..."
          className="flex-1 rounded border px-3 py-2"
          required
        />
        <button
          type="submit"
          disabled={isPending}
          className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {isPending ? '保存中...' : '追加'}
        </button>
      </form>

      {state.error && (
        <p role="alert" className="text-sm text-red-600">{state.error}</p>
      )}

      <ul className="divide-y rounded border">
        {optimisticTasks.map((task) => (
          <li key={task.id} className="flex items-center justify-between px-4 py-2">
            <span>{task.title}</span>
            {task.pending && (
              <span className="text-xs text-slate-400">送信中...</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

### プログレッシブエンハンスメントと直列キュー
- `useActionState` に第3引数 `permalink` を渡すと、JavaScript 読み込み完了前でも標準のフォーム送信として機能します。
- `useActionState` でディスパッチされたアクションは**直列（順次）にキュー実行**されます。複数の非同期処理を並列実行したい場合は `useTransition` を直接使います。

---

## 6.4 Server Functions vs Route Handlers (`route.ts`) の使い分け

| 比較項目 | Server Functions (`'use server'`) | Route Handlers (`app/api/.../route.ts`) |
| :--- | :--- | :--- |
| **HTTP メソッド** | POST のみ | GET, POST, PUT, PATCH, DELETE, OPTIONS 等すべて |
| **主な用途** | UI からのフォーム送信・データ変更（1往復でUI更新） | 外部向け REST API、Webhook 受信、モバイルアプリ用 API、OAuth コールバック |
| **型安全性** | TypeScript の関数呼び出しとしてシームレスに型推論 | リクエスト/レスポンス JSON の型定義が別途必要 |
| **キャッシュ** | 戻り値は都度実行（内部で `updateTag` 等を呼ぶ） | GET ハンドラは `use cache` ヘルパー等と組み合わせ可能 |

---

## 6.5 参照資料

- [React: Server Functions](https://react.dev/reference/rsc/server-functions)
- [React: `useActionState`](https://react.dev/reference/react/useActionState) / [`useOptimistic`](https://react.dev/reference/react/useOptimistic)
- [Next.js: Mutating Data](https://nextjs.org/docs/app/getting-started/mutating-data)
- [Next.js: `route.js` File Convention](https://nextjs.org/docs/app/api-reference/file-conventions/route)

---

## 6.6 理解度確認クイズ

1. **`useOptimistic` を使って楽観的更新を行った後、背後の Server Action が失敗（エラーをスロー）した場合、UI はどうなるか？**
   - A. 楽観的に追加された要素が画面に永久に残り続ける
   - B. Transition が終了し、親から渡された元の `value`（サーバー確定値）へ自動的にロールバックされる
   - C. ページ全体が自動リロードされる
   - **正解**: **B**
   - **解説**: `useOptimistic` は Transition が完了した時点で元の `value` に戻るため、失敗時に元の値が変わっていなければ自動的に元の状態へ戻ります。

2. **Stripe などの外部サービスからの Webhook を受信するエンドポイントを作る場合、どちらを使うべきか？**
   - A. Server Actions (`'use server'`)
   - B. Route Handlers (`app/api/webhooks/stripe/route.ts`)
   - C. `proxy.ts`
   - **正解**: **B**
   - **解説**: Server Actions は暗号化された Action ID を用いるため外部サービスからの汎用 HTTP POST 受信には向きません。Webhook や公開 API には `route.ts` を使います。
