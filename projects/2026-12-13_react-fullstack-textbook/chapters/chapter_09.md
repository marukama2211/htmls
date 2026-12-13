# 第9章 認証・認可・データセキュリティ

## 9.1 この章の学習目標と前提知識

- **前提知識**: 第1〜8章の内容、HTTP Cookie とセッションの基礎。
- **到達目標**:
  1. **認証（Authentication）**・**セッション管理（Session Management）**・**認可（Authorization）**の3要素を区別して設計できる。
  2. `proxy.ts` での楽観的チェックと、DAL / Server Action 内部での厳密な再検証を組み合わせた多層防御を実装できる。
  3. IDOR（安全でない直接オブジェクト参照）、CSRF、環境変数漏洩、XSS に対する具体的な防御策を適用できる。

---

## 9.2 認証の3要素と多層防御の全体像

Next.js の認証ガイド（[How to implement authentication in Next.js](https://nextjs.org/docs/app/guides/authentication)）は、セキュリティを以下の3層に分解しています。

1. **認証 (Authentication)**: ユーザーが本人であることを検証する（ログインフォーム＋Server Action＋`useActionState`）。
2. **セッション管理 (Session Management)**: リクエスト間で認証状態を保持する（`HttpOnly`, `Secure`, `SameSite=Lax` 属性付きの署名/暗号化 Cookie、またはサーバー側セッションストア）。
3. **認可 (Authorization)**: そのユーザーが特定のルートやリソースにアクセスする権限があるかを判定する（`proxy.ts` でのルート保護 ＋ **DAL でのリソース所有者チェック**）。

```mermaid
flowchart TD
  Req["受信リクエスト"] --> Proxy["1. proxy.ts (ネットワーク境界)<br/>Cookie の存在/署名を楽観チェック・リダイレクト"]
  Proxy --> Page["2. Server Component (page.tsx)<br/>UI 制御用のセッション確認"]
  Page --> Action["3. Server Action ('use server')<br/>必ず auth() と所有者チェックを再実行"]
  Action --> DAL["4. Data Access Layer (server-only)<br/>最終防衛線: 認可 + DTO 返却"]
```

---

## 9.3 なぜ `page.tsx` や `proxy.ts` のチェックだけでは不十分なのか

- **Server Actions への直接 POST**: `'use server'` でエクスポートされた関数は、UI とは独立した POST エンドポイントとして呼び出し可能です。`admin/page.tsx` の先頭で `if (!isAdmin) redirect('/login')` と書いていても、そのファイル内や別ファイルに定義された Server Action 自体に直接リクエストが飛ぶ可能性があるため、**すべての Server Action の冒頭で認証と認可を再検証する必要があります**（[Data Security Guide](https://nextjs.org/docs/app/guides/data-security)）。
- **IDOR（Insecure Direct Object Reference）の防止**: 「ログインしているか（認証）」だけでなく、「その投稿の `authorId` がログインユーザー自身の `id` と一致するか（認可）」を毎回チェックします。

```ts
// app/actions/delete-invoice.ts
'use server';

import { verifySession } from '@/lib/dal/auth';
import { db } from '@/lib/db';

export async function deleteInvoiceAction(invoiceId: string) {
  // 1. 認証の再確認
  const session = await verifySession();
  if (!session) {
    throw new Error('Unauthorized');
  }

  // 2. 認可（所有権）の確認：IDOR 対策
  const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.ownerId !== session.userId) {
    throw new Error('Forbidden');
  }

  await db.invoice.delete({ where: { id: invoiceId } });
}
```

---

## 9.4 フルスタック React 特有のセキュリティ機構

| 脅威・観点 | Next.js 16 / React 19.3 の防御機構 | 開発者が設定・注意すべき点 |
| :--- | :--- | :--- |
| **CSRF (クロスサイトリクエストフォージェリ)** | Server Actions は **POST のみ**許可し、`Origin` ヘッダーと `Host` / `X-Forwarded-Host` を自動照合 | リバースプロキシ配下では `serverActions.allowedOrigins` を明示設定 |
| **クロージャ変数の漏洩** | Server Action が外側スコープの変数を参照すると自動暗号化される | 暗号化キーはビルドごとに変わるため、複数サーバー運用時は `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` を統一 |
| **誤った機密オブジェクト送信** | `experimental_taintObjectReference` / `experimental_taintUniqueValue` | `next.config.ts` で `experimental: { taint: true }` を有効化し、DAL の DTO と併用 |
| **環境変数の露出** | `NEXT_PUBLIC_` プレフィックスのない環境変数はクライアントで空文字に置換 | `process.env` へのアクセスは DAL 内に限定する |
| **DOM ベース XSS** | React 19.3 の **Trusted Types サポート** | CSP の `require-trusted-types-for 'script'` 適用時も型付きオブジェクトを壊さず透過 |

---

## 9.5 参照資料・OSS リポジトリ

- [Next.js: How to implement authentication](https://nextjs.org/docs/app/guides/authentication)
- [Next.js: How to think about data security](https://nextjs.org/docs/app/guides/data-security)
- OSS 実装例: [`vercel/nextjs-postgres-auth-starter`](https://github.com/vercel/nextjs-postgres-auth-starter)（NextAuth + Drizzle + Postgres）

---

## 9.6 理解度確認クイズ

1. **`admin/page.tsx` の先頭で管理者チェックを行い、未認可ユーザーをリダイレクトしている場合でも、同ページが呼び出す Server Action の内部で再度権限チェックが必要な理由はどれか？**
   - A. Server Action は GET リクエストでも実行できてしまうため
   - B. Server Action は独立した POST エンドポイントとして直接リクエストを受け付けるため、ページ描画時のリダイレクトをバイパスして実行される可能性があるから
   - C. `redirect()` を呼ぶと Cookie がすべて削除されるため
   - **正解**: **B**
   - **解説**: ページのアクセス制御は UI 表示を制御するだけであり、Server Action 自体は独立して呼び出し可能です。すべての Server Action 内部で認証・認可（所有権確認）を再実行することが必須です。

2. **Next.js の `proxy.ts` 内でセッションを確認する際、推奨される実装方針はどれか？**
   - A. すべてのプリフェッチリクエストに対して重いデータベース照合クエリを実行する
   - B. Cookie に保存された暗号化セッションの検証など軽量な楽観的チェックにとどめ、厳密な DB 照合は DAL で行う
   - C. クライアントの `localStorage` からトークンを読み取る
   - **正解**: **B**
   - **解説**: `proxy.ts` はプリフェッチを含む多数のルートで実行されるため、DB クエリを避けて Cookie ベースの軽量なチェックにとどめるのが公式の推奨です。
