# 第3章 App Router とファイルシステム・ルーティング設計

## 3.1 この章の学習目標と前提知識

- **前提知識**: 第1〜2章の内容、URL パスと HTTP リクエストの基礎。
- **到達目標**:
  1. `app/` ディレクトリ内の予約ファイル（`page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`）の階層構造と描画順序を説明できる。
  2. Route Groups `(group)`、Private Folders `_folder`、Dynamic Routes `[slug]` を用いて保守性の高いディレクトリ設計ができる。
  3. Next.js 16 で `middleware.ts` から置き換わった **`proxy.ts`** の責務と正しい使いどころを理解する。

---

## 3.2 `app/` ディレクトリの規約とコンポーネント階層

Next.js App Router（[Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure)）では、フォルダ構造がそのまま URL ルートに対応し、各セグメント内の特殊ファイルが決められた入れ子順序で React ツリーを構成します。

```
layout.tsx ─▶ template.tsx ─▶ error.tsx (Boundary) ─▶ loading.tsx (Suspense) ─▶ not-found.tsx ─▶ page.tsx
```

| ファイル名 | 役割 | 特徴 |
| :--- | :--- | :--- |
| `layout.tsx` | 共有 UI（ナビゲーション・サイドバー等） | ページ遷移しても状態が保持され、再マウントされない |
| `page.tsx` | その URL で公開される固有の画面 | これがないフォルダは URL としてアクセス不可 |
| `loading.tsx` | `page.tsx` を自動で `<Suspense>` で包むローディング UI | ストリーミング時のフォールバックとして即座に表示 |
| `error.tsx` | セグメント単位の Error Boundary | 必ず `'use client'` が必要（`retry()` で再試行可能） |
| `not-found.tsx` | `notFound()` 呼び出し時に表示される 404 UI | HTTP ステータス 404 を返す |

---

## 3.3 Dynamic Routes と Next.js 16 の非同期 `params`

動的ルートは `[slug]`（単一）、`[...slug]`（キャッチオール）、`[[...slug]]`（オプショナルキャッチオール）で定義します。

**重要な仕様変更（Next.js 15/16）**: `params` と `searchParams` は **Promise** として渡されるため、必ず `await` して取り出します（[Next.js 16 Release Blog](https://nextjs.org/blog/next-16)）。

```tsx
// app/projects/[id]/page.tsx
import { notFound } from 'next/navigation';
import { getProjectById } from '@/lib/dal/projects';

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab = 'overview' } = await searchParams;

  const project = await getProjectById(id);
  if (!project) {
    notFound();
  }

  return (
    <section className="p-6">
      <h1 className="text-2xl font-bold">{project.name}</h1>
      <p className="mt-2 text-sm text-slate-500">現在のタブ: {tab}</p>
    </section>
  );
}
```

---

## 3.4 Route Groups `(group)` と Private Folders `_folder`

実務のプロジェクトが成長すると、ルート構造を整理しつつ URL を汚さないための規約が不可欠になります。

- **Route Groups `(name)`**: 括弧で囲んだフォルダ名は URL に含まれません。マーケティングページ群 `(marketing)` とダッシュボード群 `(dashboard)` で異なる `layout.tsx` を適用したい場合に最適です。
- **Private Folders `_name`**: アンダースコアで始まるフォルダはルーティング対象から完全に除外されます。`app/dashboard/_components/` や `app/dashboard/_lib/` のように、特定ルート専用の部品やロジックを安全にコロケーション（同居配置）できます。

```text
app/
├── (marketing)/
│   ├── layout.tsx          # マーケティング用ヘッダー・フッター
│   └── page.tsx            # URL: /
├── (app)/
│   ├── layout.tsx          # アプリ用サイドバー・認証シェル
│   └── dashboard/
│       ├── _components/    # URL にならない専用 UI 部品
│       ├── _lib/           # URL にならない専用ユーティリティ
│       └── page.tsx        # URL: /dashboard
└── api/
    └── health/
        └── route.ts        # URL: /api/health
```

---

## 3.5 `proxy.ts`（旧 `middleware.ts`）によるネットワーク境界

Next.js 16 では、従来の `middleware.ts` が非推奨となり、**`proxy.ts`** へと名称・責務が明確化されました（[proxy.js API Reference](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)）。

- **なぜ変更されたか**: 「Middleware」という名称が Express.js のような重い汎用ミドルウェアを連想させ、本来ページや DAL で行うべき重い処理を集中させてしまう誤用を防ぐため、「アプリの前面にあるネットワーク境界（Proxy）」として再定義されました。
- **実行ランタイム**: `proxy.ts` は **Node.js ランタイム**で実行されます。

```ts
// proxy.ts (プロジェクトルートまたは src/ 直下)
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const sessionCookie = request.cookies.get('session')?.value;
  const { pathname } = request.nextUrl;

  // 未認証ユーザーが保護されたルートへアクセスした場合はログインへリダイレクト
  if (pathname.startsWith('/dashboard') && !sessionCookie) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  // 静的ファイルや画像最適化ルートを除外する定数マッチャー
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\.png$).*)'],
};
```

### 絶対に守るべき注意点
1. **重い DB クエリを `proxy.ts` に書かない**: `proxy.ts` はプリフェッチを含むすべての対象リクエストで実行されるため、Cookie による楽観的チェックやリダイレクト・ヘッダー操作にとどめ、厳密な認可や DB 照合は第8〜9章で学ぶ Data Access Layer (DAL) で行います。
2. **`proxy.ts` だけでセキュリティを担保しない**: Server Functions への POST リクエストやマッチャー設定漏れに備え、必ずデータアクセス層と Server Functions 内部でもセッションを再検証します。

---

## 3.6 参照資料・OSS リポジトリ

- [Next.js: Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure)
- [Next.js: proxy.js File Convention](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)
- OSS 実装例: [`vercel/next-learn` (`dashboard/final-example/app`)](https://github.com/vercel/next-learn)

---

## 3.7 理解度確認クイズ

1. **Next.js App Router において、`app/(admin)/users/_components/UserTable.tsx` を配置した場合、ブラウザからアクセス可能な URL はどうなるか？**
   - A. `/admin/users/_components/UserTable`
   - B. `/users/_components/UserTable`
   - C. ルーティング対象にならず、どの URL でもアクセスできない（`_components` は Private Folder、`(admin)` は Route Group のため）
   - **正解**: **C**
   - **解説**: `_` で始まるフォルダ配下はルーティング対象から除外され、`page.tsx` もないため URL にはなりません。`(admin)` は URL パスから省略されます。

2. **Next.js 16 の `proxy.ts` に関する説明として最も適切なものはどれか？**
   - A. すべての Server Components の内部に自動的に DB 接続を注入するためのファイルである
   - B. 旧 `middleware.ts` を置き換えるネットワーク境界であり、Node.js ランタイムでリクエスト前のリダイレクトやヘッダー制御を行う
   - C. `use cache` ディレクティブを記述してレスポンスを永続キャッシュするためのファイルである
   - **正解**: **B**
   - **解説**: `proxy.ts` は旧 `middleware.ts` の後継で、Node.js ランタイムで動作するネットワーク境界です。なお `proxy.ts` 内では `use cache` は適用されません。
