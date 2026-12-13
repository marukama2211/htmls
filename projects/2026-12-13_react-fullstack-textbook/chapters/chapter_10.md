# 第10章 テスト・パフォーマンス最適化・本番デプロイ

## 10.1 この章の学習目標と前提知識

- **前提知識**: 第1〜9章の内容、単体テスト・E2E テストの基本概念。
- **到達目標**:
  1. 同期コンポーネント／Client Components 向けの **Vitest** と、非同期 Server Components／画面遷移向けの **Playwright** を正しく使い分けられる。
  2. Next.js 16.5 の Turbopack・React Compiler による最適化と、Cache Components のデプロイ制約を理解する。
  3. Node.js サーバー、Docker (`output: 'standalone'`)、静的エクスポートの選択基準を判断できる。

---

## 10.2 テスト戦略：Vitest と Playwright の使い分け

Next.js の公式テストガイド（[Testing Overview](https://nextjs.org/docs/app/guides/testing)）では、**「非同期（`async`）Server Components には現時点で単体テストツール（Vitest/Jest）が完全対応していないため、E2E テスト（Playwright）を使う」**ことが明記されています。

| テスト種別 | 推奨ツール | テスト対象 | 注意点 |
| :--- | :--- | :--- | :--- |
| **単体テスト / コンポーネントテスト** | **Vitest** + React Testing Library | 純粋関数、ユーティリティ、同期 Server Components、Client Components | `jsdom` 環境では App Router のナビゲーションランタイムは動かない（[Vitest Guide](https://nextjs.org/docs/app/guides/testing/vitest)） |
| **E2E テスト** | **Playwright** (`@playwright/test`) | 非同期 Server Components を含むページ全体、認証フロー、Server Actions、画面遷移 | 本番に近い挙動を確認するため `next build && next start` に対して実行するのが推奨（[Playwright Guide](https://nextjs.org/docs/app/guides/testing/playwright)） |

### Vitest のテスト例（Client / 同期コンポーネント）

```tsx
// __tests__/counter-button.test.tsx
import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CounterButton } from '../app/_components/counter-button';

test('ボタンクリックでカウントが増加する', async () => {
  const user = userEvent.setup();
  render(<CounterButton initialCount={0} />);

  const button = screen.getByRole('button', { name: /クリック回数/ });
  await user.click(button);

  expect(button).toHaveTextContent('クリック回数: 1');
});
```

### Playwright の E2E テスト例（`standalone` ビルド対応）

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:3000';

export default defineConfig({
  webServer: {
    command: 'node .next/standalone/server.js',
    env: { HOSTNAME: 'localhost', PORT: '3000' },
    url: baseURL,
  },
  use: { baseURL },
});
```

```ts
// tests/navigation.spec.ts
import { test, expect } from '@playwright/test';

test('トップページからダッシュボードへ遷移できる', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL('/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ダッシュボード');
});
```

---

## 10.3 パフォーマンス最適化（Next.js 16.5 の公式ベンチマーク）

Next.js 16.5 公式リリースブログ（[Next.js 16.5](https://nextjs.org/blog/next-16-5)）では、Turbopack の最適化によって `vercel.com` の本番ビルドにおいて以下の改善が報告されています（出典：Next.js 16.5 公式ブログ実測値）。

- **コールドキャッシュ時のビルド時間**: 16.4.6 の `325s` → 16.5.0 で `159s`（約 **2.0×** 高速化）
- **ウォームキャッシュ時のビルド時間**: 16.4.6 の `134s` → 16.5.0 で `107s`（約 **1.3×** 高速化）
- **コンパイル時ピークメモリ（コールド）**: `24.1 GB` → `15.0 GB`（**38% 削減**）

また、**Cross-deployment caching** により、コードが変わっていない `'use cache: remote'` 関数のキャッシュをデプロイを跨いで再利用できるようになっています。

---

## 10.4 本番デプロイ方式の選択

| デプロイ方式 | `use cache` 対応 | `proxy.ts` 対応 | Server Actions / Route Handlers | 適した構成 |
| :--- | :--- | :--- | :--- | :--- |
| **Node.js サーバー (`next start`)** | 対応 | 対応 | 対応 | マネージドホスティング、VPS |
| **Docker コンテナ (`output: 'standalone'`)** | 対応（インメモリ持続） | 対応 | 対応 | Kubernetes、Cloud Run、AWS ECS |
| **静的エクスポート (`output: 'export'`)** | **非対応** | **非対応** | **非対応** | CDN / GitHub Pages 等の静的ホスティングのみ |

---

## 10.5 参照資料

- [Next.js: Testing Overview](https://nextjs.org/docs/app/guides/testing)
- [Next.js: Vitest Guide](https://nextjs.org/docs/app/guides/testing/vitest)
- [Next.js: Playwright Guide](https://nextjs.org/docs/app/guides/testing/playwright)
- [Next.js 16.5 Release Blog](https://nextjs.org/blog/next-16-5)

---

## 10.6 理解度確認クイズ

1. **非同期（`async`）Server Components でデータベースからデータを取得するページの動作を検証したい場合、Next.js 公式が推奨するテスト手法はどれか？**
   - A. Vitest で `render(<AsyncPage />)` を直接呼び出してスナップショットテストをする
   - B. Playwright などの E2E テストを用いて、実際に起動した Next.js サーバーに対してブラウザ経由で検証する
   - C. `proxy.ts` の中でユニットテストを実行する
   - **正解**: **B**
   - **解説**: Vitest/Jest は現時点で `async` Server Components を完全サポートしていないため、公式ガイドでは E2E テストでの検証を推奨しています。

2. **Next.js アプリで `output: 'export'`（静的エクスポート）を選択した場合、利用できなくなる機能の組み合わせはどれか？**
   - A. `useState` と `useEffect`
   - B. `'use cache'`、`proxy.ts`、および Server Actions などのサーバー実行機能
   - C. Tailwind CSS と TypeScript
   - **正解**: **B**
   - **解説**: 静的エクスポートはサーバーランタイムを持たないため、Server Actions・`proxy.ts`・`use cache` などのサーバー機能は利用できません。
