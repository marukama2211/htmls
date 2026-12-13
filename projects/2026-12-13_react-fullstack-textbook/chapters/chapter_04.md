# 第4章 Server Components と Client Components の境界設計

## 4.1 この章の学習目標と前提知識

- **前提知識**: 第1〜3章の内容。
- **到達目標**:
  1. `'use client'` が「コンポーネント単体」ではなく「モジュール境界」を宣言する仕組みであることを説明できる。
  2. Client Component の内側に Server Component を配置する **Composition (Interleaving) パターン**を実装できる。
  3. `server-only` パッケージや React 19.3 の `use(browser())`、RSC `<Context>` 直接レンダリングを適切に使い分けられる。

---

## 4.2 `'use client'` はネットワーク境界を定義する

React Server Components では、すべてのコンポーネントはデフォルトで **Server Component** として扱われます（[Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)）。

ファイルの先頭に `'use client'` を記述すると、**そのファイルおよびそのファイルから `import` されたすべてのモジュール**が「クライアントバンドル」に含まれるようになります。

```mermaid
flowchart TB
  Root["app/layout.tsx (Server)"]
  Page["app/page.tsx (Server)"]
  DB["lib/db.ts (Server Only)"]
  Sidebar["components/Sidebar.tsx ('use client')"]
  Button["components/FilterButton.tsx (Client扱い)"]
  Card["components/ServerStatsCard.tsx (Server: children経由)"]

  Root --> Page
  Page -->|"直接import"| DB
  Page -->|"境界を越える(Propsはシリアライズ可能)"| Sidebar
  Sidebar -->|"Clientからimportすると自動的にClient"| Button
  Sidebar -.->|"children スロットとして受け取る"| Card
```

### 境界を越えて渡せるデータ（シリアライズ制約）
Server Component から Client Component へ Props を渡す際、ネットワーク（RSC Payload）を経由するため、値はシリアライズ可能でなければなりません（[`'use client'` directive](https://react.dev/reference/rsc/use-client)）。

- **渡せるもの**: プリミティブ（`string`, `number`, `boolean`, `null`, `undefined`）、プレーンオブジェクト、配列、`Date`, `Map`, `Set`, JSX 要素（ReactNode）、`'use server'` でマークされた Server Function。
- **渡せないもの**: 通常の関数（イベントハンドラ等）、クラスインスタンス、`Symbol`（グローバル登録以外）。

---

## 4.3 Composition (Interleaving) パターン

「モーダルやアコーディオンなど状態を持つ Client Component の中身として、DB から取得した Server Component を表示したい」というケースは実務で頻出します。

- **誤った実装**: Client Component (`Modal.tsx`) の中で Server Component (`UserStats.tsx`) を直接 `import` する → `UserStats` もクライアント側で実行される扱いになり、DB クエリ等がエラーになります。
- **正しい実装 (Composition)**: 親の Server Component (`page.tsx`) で両方を組み合わせ、`children`（または任意の名前の JSX Prop）として渡します。

```tsx
// components/client-modal.tsx
'use client';

import { useState, type ReactNode } from 'react';

export function ClientModal({
  title,
  children,
}: {
  title: string;
  children: ReactNode; // Server Component の描画結果をそのまま受け取れる
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white"
      >
        {title}を開く
      </button>
      {isOpen && (
        <div className="mt-4 rounded border border-slate-200 p-4 shadow-sm">
          <div className="flex justify-between">
            <h2 className="font-bold">{title}</h2>
            <button type="button" onClick={() => setIsOpen(false)}>閉じる</button>
          </div>
          <div className="mt-3">{children}</div>
        </div>
      )}
    </div>
  );
}
```

```tsx
// app/dashboard/page.tsx (Server Component)
import { ClientModal } from '@/components/client-modal';
import { ServerAuditLog } from '@/components/server-audit-log';

export default function DashboardPage() {
  return (
    <ClientModal title="監査ログ">
      {/* ServerAuditLog はサーバー上でのみ実行され、結果の HTML/RSC だけが Modal に入る */}
      <ServerAuditLog />
    </ClientModal>
  );
}
```

---

## 4.4 React 19.3 の実践的境界機能

### 1. Server Components での `<Context>` 直接レンダリング
React 19.3 から、Client モジュールで作成した `Context` を、ラッパー用の `Provider` コンポーネントを作ることなく Server Component から直接 `<UserContext value={currentUser}>` としてレンダリングできるようになりました（[React 19.3 Release Blog](https://react.dev/blog/2026/09/09/react-19-3)）。

```tsx
// context/user-context.tsx
'use client';
import { createContext } from 'react';

export const UserContext = createContext<{ name: string } | null>(null);
```

```tsx
// app/layout.tsx (Server Component)
import { UserContext } from '@/context/user-context';
import { getCurrentUser } from '@/lib/dal/auth';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const currentUser = await getCurrentUser();
  return (
    <html lang="ja">
      <body>
        <UserContext value={currentUser}>{children}</UserContext>
      </body>
    </html>
  );
}
```

### 2. `use(browser())` によるクライアント専用レンダリングの宣言
`localStorage` や端末のタイムゾーンなど、サーバーで意味のある HTML を作れないコンポーネントでは、従来の `useEffect` + `mounted` フラグの代わりに `use(browser())` を呼び出すことで、SSR 時は最寄りの `<Suspense>` フォールバックを出し、クライアントでのハイドレーション後に通常描画できます。

### 3. `server-only` によるビルド時ガード
DB クライアントや秘密鍵を扱うモジュールには先頭に `import 'server-only';` を記述します。誤って `'use client'` ファイルから `import` された場合、実行時ではなく**ビルド時に即座にエラー**として検出できます。

---

## 4.5 参照資料

- [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)
- [React: `'use client'` directive](https://react.dev/reference/rsc/use-client)
- [React 19.3: `<Context>` in Server Components & `browser()`](https://react.dev/blog/2026/09/09/react-19-3)

---

## 4.6 理解度確認クイズ

1. **Client Component の内部で Server Component の描画結果を表示したい場合、推奨される設計はどれか？**
   - A. Client Component 内で Server Component を直接 `import` し、Server Component 側に `'use server'` を付ける
   - B. 親の Server Component から `children` や JSX Props として Client Component に渡す（Composition パターン）
   - C. Server Component を JSON 文字列に変換して `localStorage` 経由で受け渡す
   - **正解**: **B**
   - **解説**: `children` スロットとして渡すことで、Server Component はサーバー上で評価されたまま Client Component の内側に組み込めます。

2. **Server Component 専用のデータベース接続ファイルが誤って Client Component にバンドルされるのをビルド時に防ぐ方法はどれか？**
   - A. ファイル先頭に `import 'server-only';` を記述する
   - B. ファイル名を `_db.tsx` にする
   - C. 関数を `export default` にする
   - **正解**: **A**
   - **解説**: `import 'server-only';` を記述したモジュールをクライアントモジュールからインポートすると、ビルド時にエラーが発生し情報漏洩を未然に防げます。
