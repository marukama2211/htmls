# 第2章 React 19 現代的 UI 基盤と状態管理

## 2.1 この章の学習目標と前提知識

- **前提知識**: 第1章の内容、基本的な React コンポーネント（Props, `useState`）の知識。
- **到達目標**:
  1. React 19 の非同期レンダリング基盤である `useTransition` と `use()` API を正しく使い分けられる。
  2. React 19.3 で安定化された `<ViewTransition>` と `Fragment Refs` の役割と実装パターンを理解する。
  3. **React Compiler 1.0** による自動メモ化が、従来の `useMemo` / `useCallback` 設計をどう変えるかを説明できる。

---

## 2.2 `use()` API と `<Suspense>` による宣言的非同期読み取り

React 19 で導入された `use(resource)` は、レンダー中に Promise や Context を直接読み取るための新しい API です（[React `use` / `Suspense` Reference](https://react.dev/reference/react/Suspense)）。

従来の Hooks（`useState`, `useEffect`）とは異なり、**`use()` は `if` 文や早期リターンの後など条件分岐の中でも呼び出せる**という重要な特徴があります。

```tsx
// Client Component または Server Component での Promise 読み取り
'use client';

import { Suspense, use } from 'react';

interface UserProfile {
  id: string;
  name: string;
}

function ProfileDetails({ userPromise }: { userPromise: Promise<UserProfile> }) {
  // Promise が解決されるまで最も近い <Suspense> へフォールバックする
  const user = use(userPromise);
  return <p className="font-medium">ユーザー名: {user.name}</p>;
}

export function ProfileSection({ userPromise }: { userPromise: Promise<UserProfile> | null }) {
  if (!userPromise) {
    return <p>ユーザーが選択されていません。</p>;
  }

  return (
    <Suspense fallback={<p className="text-slate-400">プロフィール読込中...</p>}>
      <ProfileDetails userPromise={userPromise} />
    </Suspense>
  );
}
```

### 注意点：`render` 中に毎回新しい Promise を作らない
Client Component のレンダー関数内で `fetch(...)` を直接呼んで `use()` に渡すと、再レンダーのたびに新しい Promise が生成され無限ループやちらつきの原因になります。Promise は **Server Component から Props として渡す**か、キャッシュ機構（`React.cache` やデータフェッチライブラリ）でメモ化されたものを渡します。

---

## 2.3 `useTransition` と非同期トランジション

UI の応答性を保ちつつ重い状態更新や非同期処理を行う場合、`useTransition` を使用します。React 19 からは `startTransition` に **`async` 関数を渡せる**ようになり、非同期処理中の `isPending` 状態を React が自動管理します。

```tsx
'use client';

import { useState, useTransition } from 'react';

export function TabSwitcher({ onSelect }: { onSelect: (tab: string) => Promise<void> }) {
  const [activeTab, setActiveTab] = useState('overview');
  const [isPending, startTransition] = useTransition();

  function handleSelect(nextTab: string) {
    startTransition(async () => {
      await onSelect(nextTab);
      setActiveTab(nextTab);
    });
  }

  return (
    <div className="flex items-center gap-2">
      {['overview', 'analytics', 'settings'].map((tab) => (
        <button
          key={tab}
          type="button"
          onClick={() => handleSelect(tab)}
          className={`rounded px-3 py-1.5 text-sm ${
            activeTab === tab ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          {tab}
        </button>
      ))}
      {isPending && <span className="text-xs text-slate-500">切替中...</span>}
    </div>
  );
}
```

> **重要**: React 19 の仕様上、`startTransition(async () => { await ...; setState(...) })` のように **`await` の後に `setState` を呼ぶ場合**は、現状のバージョンでもトランジションとして継続させるため `await` 後の更新を再度 `startTransition(() => setState(...))` で囲むか、`useActionState` を利用することが推奨されています。

---

## 2.4 React 19.3 の新機能：`<ViewTransition>` と `Fragment Refs`

2026年9月の **React 19.3** で、実験的機能だった `<ViewTransition>` と `Fragment Refs` が正式に安定版となりました（[React 19.3 Release Blog](https://react.dev/blog/2026/09/09/react-19-3)）。

### 1. `<ViewTransition>` と `addTransitionType`
ブラウザ標準の View Transition API を React のトランジションと統合します。`startTransition`、`<Suspense>` の解決、`useDeferredValue` による更新に反応して、要素の出現（enter）・消滅（exit）・位置/サイズ変更（update）・共有要素遷移（share）を滑らかにアニメーションします。

```tsx
'use client';

import { ViewTransition, Suspense, useState, startTransition } from 'react';

export function AnimatedReveal({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button
        type="button"
        onClick={() => startTransition(() => setOpen((v) => !v))}
      >
        {open ? '閉じる' : '詳細を表示'}
      </button>

      {open && (
        // fallback 自体は即座に表示し、最終コンテンツへの切り替わりのみアニメーションする推奨設定
        <ViewTransition update="auto" default="none">
          <Suspense fallback={<div className="p-4 text-slate-400">読み込み中...</div>}>
            {children}
          </Suspense>
        </ViewTransition>
      )}
    </div>
  );
}
```

### 2. `Fragment Refs`
従来、兄弟要素の集合（リストなど）に対して `focus()` や `IntersectionObserver` を適用するには余分なラッパー `<div>` が必要でしたが、React 19.3 では `<Fragment ref={fragmentRef}>` に直接 `ref` を渡して `FragmentInstance` を取得できます。`focus()`, `addEventListener()`, `observeUsing()`, `scrollIntoView()` などが DOM 構造を変えずに利用可能です。

---

## 2.5 React Compiler 1.0 と自動メモ化

Next.js 16 以降、`next.config.ts` で `reactCompiler: true` を設定すると **React Compiler 1.0** がビルド時にコンポーネントとフックを静的解析し、値や関数の参照を自動でメモ化します（[Next.js 16 Release Blog](https://nextjs.org/blog/next-16)）。

| 観点 | React Compiler 導入前 | React Compiler 1.0 有効時 (`reactCompiler: true`) |
| :--- | :--- | :--- |
| 再レンダー最適化 | 開発者が手動で `React.memo`, `useMemo`, `useCallback` を記述 | コンパイラが依存関係を解析し、細粒度で自動メモ化 |
| コードの可読性 | 依存配列 `[a, b]` の管理漏れや冗長な記述が発生しやすい | 素直な JavaScript/TypeScript のまま最適化される |
| 守るべきルール | Rules of React に準拠していること | **Rules of React（純粋性・イミュータビリティ）への準拠が必須** |

---

## 2.6 ブラウザ内で試せる：React 19 トランジション＆オプティミスティック状態シミュレーター

この章の末尾や参考書アプリ内の「インタラクティブ・プレイグラウンド」では、ブラウザ上で純粋な JavaScript / React 状態遷移モデルを使って、`useTransition` と `useOptimistic` の挙動（即時 UI 反映 vs 非同期確定・失敗時ロールバック）を実際に操作して確認できます。

---

## 2.7 理解度確認クイズ

1. **React 19 の `use(promise)` について正しい説明はどれか？**
   - A. 他の Hooks と同様、コンポーネントのトップレベルでのみ呼び出せる
   - B. `if` 文などの条件分岐の後でも呼び出すことができ、未解決の Promise なら最も近い `<Suspense>` にフォールバックする
   - C. `use()` を使うと `ErrorBoundary` は機能しなくなる
   - **正解**: **B**
   - **解説**: `use()` は通常の Hook とは異なり、条件分岐や早期リターンの後でも呼び出せる柔軟な API です。

2. **React 19.3 の `<ViewTransition>` で、`<Suspense>` のフォールバック表示自体は即時表示し、データ到着後のコンテンツ切り替えだけをアニメーションさせたい場合の推奨設定はどれか？**
   - A. `<ViewTransition enter="none" exit="none">`
   - B. `<ViewTransition update="auto" default="none">`
   - C. `<ViewTransition disabled={false}>`
   - **正解**: **B**
   - **解説**: React 19.3 公式ブログでは「フォールバックは即座に表示し、コンテンツへの更新のみアニメーションする」UX 原則のため `update="auto" default="none"` を推奨しています。
