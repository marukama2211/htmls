# 第7章 Cache Components（`'use cache'`）とキャッシュ戦略

## 7.1 この章の学習目標と前提知識

- **前提知識**: 第1〜6章の内容。
- **到達目標**:
  1. Next.js 16 で定着した「デフォルト非キャッシュ＋明示的 `'use cache'`」の設計思想を説明できる。
  2. `'use cache'` / `'use cache: remote'` / `'use cache: private'` の3種類の違いと適用条件を判断できる。
  3. `cacheLife()` による時間ベース失効と、`cacheTag()` + `updateTag()` / `revalidateTag()` によるオンデマンド失効を正しく使い分けられる。

---

## 7.2 なぜキャッシュモデルが反転したのか

従来の Next.js（App Router 初期）では暗黙的なキャッシュが多く「意図せず古いデータが残る」ことが課題でした。Next.js 16（16.0 で安定化、16.4 以降は `create-next-app` でも推奨構成）では設計が反転し、**「デフォルトではキャッシュせず、キャッシュしたい場所だけを `'use cache'` で明示宣言する」**モデル（Cache Components）へ進化しました（[Next.js `use cache` Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache)）。

```ts
// next.config.ts
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
};

export default nextConfig;
```

---

## 7.3 `'use cache'` の3つのバリエーションと `cacheLife`

`'use cache'` はファイル先頭、コンポーネント先頭、または `async` 関数の先頭に記述できます（付与する関数・コンポーネントは必ず `async` である必要があります）。

| ディレクティブ | 保存先・共有範囲 | `cookies()` / `headers()` の直接参照 | 主な用途 |
| :--- | :--- | :--- | :--- |
| **`'use cache'`** | サーバーメモリ（既定の LRU）、全ユーザー共有 | **不可**（外側で読み引数で渡す） | 公開商品一覧、ブログ記事、共通マスターデータ |
| **`'use cache: remote'`** | Redis / KV 等の外部ストア（複数インスタンス共有） | **不可** | サーバーレス複数インスタンス間で高ヒット率を維持したい場合 |
| **`'use cache: private'`** | クライアント側ブラウザメモリのみ（サーバー保存なし） | **可能** | コンプライアンス要件等でユーザー固有データをクライアント遷移中だけ保持 |

### `cacheLife()` による有効期限の宣言
関数内の `'use cache'` の直下に `cacheLife(profile)` を記述します。組み込みプロファイルとして `'seconds'`, `'minutes'`, `'hours'`, `'days'`, `'weeks'`, `'max'`, `'default'` が用意されています。

```ts
// lib/catalog.ts
import { cacheLife, cacheTag } from 'next/cache';

export async function getPublishedPosts() {
  'use cache';
  cacheLife('hours');      // 数時間単位のキャッシュ寿命を明示
  cacheTag('blog-posts');  // オンデマンド無効化用のタグ

  const res = await fetch('https://api.example.com/posts');
  return res.json();
}
```

---

## 7.4 `updateTag()` vs `revalidateTag()` vs `refresh()` の使い分け

Next.js 16 ではキャッシュ無効化 API が用途別に整理されました（[Next.js 16 Release Blog](https://nextjs.org/blog/next-16)）。

1. **`updateTag(tag)`（Server Actions 専用・即時反映 / Read-Your-Writes）**:
   キャッシュを即座に期限切れにし、同一リクエスト内で最新データを再読み込みします。フォーム送信直後にユーザー自身の変更を即座に画面へ反映したい場合に使います。
2. **`revalidateTag(tag, profile)`（SWR 動作）**:
   **第2引数に `cacheLife` プロファイル（推奨 `'max'`）が必須**になりました（旧来の1引数呼び出しは非推奨）。Stale-While-Revalidate として、古いキャッシュを返しつつ裏で再生成します。Route Handlers でも利用可能です。
3. **`refresh()`（Server Actions 専用・非キャッシュ領域のみ更新）**:
   キャッシュには触れず、ヘッダーの未読通知数など「キャッシュしていない動的データ」だけを再取得します。

```ts
// app/actions/posts.ts
'use server';

import { updateTag, revalidateTag } from 'next/cache';

export async function publishPostAction(postId: string) {
  await db.posts.publish(postId);
  // 投稿者本人には即座に反映させる（Read-Your-Writes）
  updateTag('blog-posts');
}
```

---

## 7.5 静的シェルと動的コンテンツの合成（Interleaving）

Cache Components では、キャッシュされたコンポーネントが `children` を受け取ってそのまま返す場合、`children` の中身（たとえば `cookies()` を読むユーザー専用メニュー）はキャッシュキーに含まれず動的に評価されます。

### よくあるエラー：ビルドハング（Cache Timeout）
`'use cache'` 関数の内部で `cookies()` や `headers()` を直接呼ぶと即座に `next-request-in-use-cache` エラーになります。また、未解決の `cookies()` Promise を引数として渡してしまうとビルド時プリレンダリングが 54 秒でタイムアウトします。必ず **`<Suspense>` 内の動的コンポーネントで `await cookies()` して値を取り出してから、その値（プリミティブ等）を `'use cache'` 関数に渡す**設計にしてください。

---

## 7.6 参照資料

- [Next.js: `use cache` Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- [Next.js 16 Release Blog (Improved Caching APIs)](https://nextjs.org/blog/next-16)
- [Next.js 16.5 Release Blog (Cross-deployment caching)](https://nextjs.org/blog/next-16-5)

---

## 7.7 理解度確認クイズ

1. **Next.js 16 の `'use cache'` 関数内でユーザー固有の Cookie を参照したい場合、公式が推奨する基本パターンはどれか？**
   - A. `'use cache'` 関数の中で直接 `await cookies()` を呼ぶ
   - B. キャッシュ外の動的コンポーネントで `await cookies()` して必要な値を取り出し、引数として `'use cache'` 関数に渡す
   - C. `cookies()` の Promise オブジェクトをそのまま `'use cache'` 関数の引数に渡す
   - **正解**: **B**
   - **解説**: キャッシュ関数内での `cookies()` 呼び出しや未解決 Promise の受け渡しはエラーやビルドハングの原因になります。値に解決してから引数で渡すことで、引数ごとにキャッシュキーが分離されます。

2. **Server Action 内でブログ記事を更新した直後、そのユーザー自身の画面に即座に最新内容（Read-Your-Writes）を反映させたい場合に最適な関数はどれか？**
   - A. `updateTag('blog-posts')`
   - B. `cacheLife('seconds')`
   - C. `refresh()`
   - **正解**: **A**
   - **解説**: `updateTag()` は Server Actions 専用の API で、キャッシュを即時無効化して同一リクエスト内で最新データを再評価させます。
