# 第8章 データベース連携と Data Access Layer（DAL）設計

## 8.1 この章の学習目標と前提知識

- **前提知識**: 第1〜7章の内容、リレーショナルデータベース（SQL）の基礎。
- **到達目標**:
  1. Server Components に直接 SQL を書くプロトタイプ手法と、**Data Access Layer (DAL)** を分離する本番設計の違いを説明できる。
  2. DTO（Data Transfer Object）を用いて、機密カラム（パスワードハッシュや内部フラグ）のクライアント漏洩を防ぐ実装ができる。
  3. `React.cache()` を用いて、同一リクエスト内の重複クエリを安全に排除できる。

---

## 8.2 なぜ Data Access Layer (DAL) が必要なのか

Next.js の公式セキュリティガイド（[How to think about data security in Next.js](https://nextjs.org/docs/app/guides/data-security)）は、新規プロジェクトのデータ取得アーキテクチャとして **Data Access Layer (DAL)** の構築を強く推奨しています。

ページコンポーネント内で直接 `SELECT * FROM users` のようなクエリを実行し、取得したオブジェクトをそのまま `<Profile user={userData} />` のように Client Component へ渡してしまうと、**画面で使わない機密フィールド（`passwordHash`, `email`, `stripeCustomerId` 等）まで RSC Payload 経由でブラウザへ送信されてしまう**リスクがあります。

DAL は以下の3原則を満たすサーバー専用ライブラリとして設計します。
1. **サーバーでのみ実行される**（`import 'server-only'` を明記）。
2. **認証・認可チェックを内包する**（呼び出し元のページだけでなく DAL 自体が検証する）。
3. **安全で最小限の DTO（Data Transfer Object）だけを返す**。

---

## 8.3 実践実装：`React.cache()` と DTO パターン

以下は Next.js 公式ガイドに準拠した、PostgreSQL（Drizzle ORM やタグ付きテンプレート SQL を想定）と DAL の実装パターンです。

```ts
// lib/dal/auth.ts
import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { decryptSession } from '@/lib/session';

// React.cache() により、同一レンダーパス内で何度呼ばれても Cookie 解析は1回だけ実行される
export const getCurrentUser = cache(async () => {
  const cookieStore = await cookies();
  const token = cookieStore.get('session')?.value;
  if (!token) return null;

  const session = await decryptSession(token);
  if (!session?.userId) return null;

  return { id: session.userId, role: session.role };
});
```

```ts
// lib/dal/user-dto.ts
import 'server-only';
import { getCurrentUser } from './auth';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

export async function getUserProfileDTO(slug: string) {
  const viewer = await getCurrentUser();

  // 必要なカラムだけを明示的に取得（SELECT * を避ける）
  const [targetUser] = await db
    .select({
      id: users.id,
      username: users.username,
      team: users.team,
      phoneNumber: users.phoneNumber,
    })
    .from(users)
    .where(eq(users.slug, slug));

  if (!targetUser) return null;

  const canSeePhone = Boolean(viewer && (viewer.role === 'admin' || viewer.id === targetUser.id));

  // 最小限の公開用オブジェクト（DTO）だけを返す
  return {
    username: targetUser.username,
    phoneNumber: canSeePhone ? targetUser.phoneNumber : null,
  };
}
```

### ミューテーション側の DAL 委譲
データの更新・削除も同様に DAL 側へ集約し、`"use server"` ファイルは薄く保ちます。

```ts
// lib/dal/posts.ts
import 'server-only';
import { getCurrentUser } from './auth';
import { db } from '@/lib/db';

export async function deletePost(postId: string) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Unauthorized');

  const post = await db.query.posts.findFirst({ where: (p, { eq }) => eq(p.id, postId) });
  if (!post || post.authorId !== user.id) {
    throw new Error('Forbidden');
  }

  await db.delete(posts).where(eq(posts.id, postId));
}
```

```ts
// app/actions/posts.ts
'use server';

import { deletePost } from '@/lib/dal/posts';
import { revalidatePath } from 'next/cache';

export async function deletePostAction(postId: string) {
  await deletePost(postId);
  revalidatePath('/posts');
}
```

---

## 8.4 代表的 OSS 構成の比較

| プロジェクト | ORM / DB クライアント | 特徴 |
| :--- | :--- | :--- |
| [`vercel/nextjs-postgres-auth-starter`](https://github.com/vercel/nextjs-postgres-auth-starter) | **Drizzle ORM** + Neon Postgres | TypeScript スキーマ定義、軽量・SQL に近いクエリビルダー、NextAuth.js 連携 |
| [`prisma/blogr-nextjs-prisma`](https://vercel.com/kb/guide/nextjs-prisma-postgres) | **Prisma ORM** + Prisma Postgres | `schema.prisma` による宣言的マイグレーション、型安全な `db.post.findMany` |
| [`vercel/next-learn`](https://github.com/vercel/next-learn) | **`postgres` (タグ付きテンプレート)** | 生 SQL をパラメータ化クエリ（``sql`... ${var}` ``）で安全に実行 |

---

## 8.5 参照資料

- [Next.js: How to think about data security](https://nextjs.org/docs/app/guides/data-security)
- [Vercel KB: Build a fullstack app with Next.js 16 and Prisma Postgres](https://vercel.com/kb/guide/nextjs-prisma-postgres)
- OSS 実装例: [`vercel/nextjs-postgres-auth-starter`](https://github.com/vercel/nextjs-postgres-auth-starter)

---

## 8.6 理解度確認クイズ

1. **DAL で `React.cache()` を使って `getCurrentUser` をラップする主な利点は何か？**
   - A. ブラウザの `localStorage` にユーザー情報を永続化できる
   - B. 1つのリクエスト（レンダーパス）内で複数の Server Components が `getCurrentUser()` を呼んでも、実際の Cookie 解析や DB 問い合わせが1回に重複排除される
   - C. Client Components からも `getCurrentUser()` を直接呼び出せるようになる
   - **正解**: **B**
   - **解説**: `React.cache()` は単一のリクエスト・レンダーパス内でのメモ化を提供します。なお、Server Actions や Route Handlers はレンダーパス外なので呼び出しごとに実行されます。

2. **Server Component から Client Component へユーザーデータを渡す際、最も安全な方法はどれか？**
   - A. `SELECT *` で取得した DB レコードをそのまま Props で渡す
   - B. DAL 内で画面表示に必要な公開フィールドだけを抽出した DTO を生成して返す
   - C. 機密フィールドだけ `undefined` に書き換えてから `JSON.stringify` する
   - **正解**: **B**
   - **解説**: 必要なカラムのみ取得し DTO として返すことで、意図しない機密データのクライアント露出を防げます。
