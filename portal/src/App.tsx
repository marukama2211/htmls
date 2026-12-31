import { useEffect, useMemo, useRef, useState } from "react";
import { motion, MotionConfig, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  BookOpen,
  Code2,
  FolderGit2,
  Layers,
  Moon,
  RotateCcw,
  Scale,
  Sparkles,
  Sun,
} from "lucide-react";

import { AnimatedGridPattern } from "@/components/tealmac/animated-grid-pattern";
import { SearchField } from "@/components/tealmac/search-field";
import { SpotlightCard } from "@/components/tealmac/spotlight-card";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useHotkey } from "@/hooks/use-hotkey";
import { useThemeTransition } from "@/hooks/use-theme-transition";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  cleanDescription,
  filterAndSortProjects,
  getCategoryCounts,
  inferCategory,
  type CategoryId,
  type ProjectItem,
  type SortOption,
} from "@/lib/catalog.mjs";

const REPO_URL = "https://github.com/marukama2211/htmls";
const LICENSE_URL = "https://opensource.org/licenses/MIT";
const THEME_STORAGE_KEY = "htmls-theme";

const PILL_SPRING = {
  type: "spring",
  stiffness: 420,
  damping: 34,
  mass: 0.8,
} as const;

function readInitialDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

export function App() {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [query, setQuery] = useState("");
  const [debouncedQuery] = useDebouncedValue(query, 150);
  const [category, setCategory] = useState<CategoryId>("all");
  const [sort, setSort] = useState<SortOption>("newest");
  const [isDark, setIsDark] = useState<boolean>(readInitialDark);

  const reduceMotion = useReducedMotion();
  const searchContainerRef = useRef<HTMLFormElement>(null);
  const { run: runThemeTransition } = useThemeTransition({
    type: "circle",
    duration: 420,
  });

  const loadProjects = async () => {
    setStatus("loading");
    setErrorMessage("");
    try {
      const response = await fetch("./projects.json", { cache: "no-cache" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) {
        throw new Error("projects.json の形式が不正です。");
      }
      setProjects(data as ProjectItem[]);
      setStatus("ready");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "プロジェクト一覧の読み込みに失敗しました。"
      );
      setStatus("error");
    }
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  const focusSearch = () => {
    const input = searchContainerRef.current?.querySelector<HTMLInputElement>(
      'input[type="search"]'
    );
    input?.focus();
    input?.select();
  };

  useHotkey("slash", (e) => {
    e.preventDefault();
    focusSearch();
  });

  useHotkey("mod+k", (e) => {
    e.preventDefault();
    focusSearch();
  });

  const handleToggleTheme = (event: React.MouseEvent<HTMLButtonElement>) => {
    const nextDark = !isDark;
    const apply = () => {
      document.documentElement.classList.toggle("dark", nextDark);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextDark ? "dark" : "light");
      } catch {
        // ignore storage errors
      }
      setIsDark(nextDark);
    };
    void runThemeTransition(apply, { origin: event });
  };

  const categoryCounts = useMemo(() => getCategoryCounts(projects), [projects]);

  const filteredProjects = useMemo(
    () =>
      filterAndSortProjects(projects, {
        query: debouncedQuery,
        category,
        sort,
      }),
    [projects, debouncedQuery, category, sort]
  );

  const latestDate = useMemo(() => {
    const dates = projects
      .map((p) => p.date)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    return dates.length > 0 ? dates.sort().at(-1) : "—";
  }, [projects]);

  const resetFilters = () => {
    setQuery("");
    setCategory("all");
    setSort("newest");
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh flex flex-col bg-background text-foreground selection:bg-primary selection:text-primary-foreground">
        {/* Skip link for keyboard navigation */}
        <a
          href="#catalog-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md"
        >
          プロジェクト一覧へスキップ
        </a>

        {/* Sticky Header */}
        <header className="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <a
                href="./"
                className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden="true"
                  className="grid h-8 w-8 shrink-0 grid-cols-2 gap-1 rounded-lg bg-primary p-1.5 shadow-2xs"
                >
                  <span className="rounded-[2px] bg-primary-foreground" />
                  <span className="rounded-[2px] bg-primary-foreground/65" />
                  <span className="rounded-[2px] bg-primary-foreground/65" />
                  <span className="rounded-[2px] bg-primary-foreground" />
                </span>
                <span className="truncate text-base font-semibold tracking-tight text-foreground">
                  marukama HTML Apps
                </span>
              </a>
              <span className="hidden rounded-full border border-border bg-secondary px-2.5 py-0.5 text-sm font-medium text-secondary-foreground sm:inline-flex">
                MIT Open Source
              </span>
            </div>

            <nav aria-label="サイトナビゲーション" className="flex items-center gap-2">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground shadow-2xs transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FolderGit2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">GitHub</span>
              </a>
              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={isDark ? "ライトモードに切り替え" : "ダークモードに切り替え"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground shadow-2xs transition-transform duration-150 hover:bg-accent hover:text-accent-foreground active:scale-96 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isDark ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </nav>
          </div>
        </header>

        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-border/70 bg-card/45">
          <AnimatedGridPattern
            numSquares={24}
            maxOpacity={0.14}
            duration={4}
            repeatDelay={1.2}
            className="pointer-events-none text-primary/30 [mask-image:radial-gradient(560px_circle_at_center,white,transparent)]"
          />
          <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
            <div className="max-w-3xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-background/90 px-3.5 py-1 text-sm font-medium text-foreground shadow-2xs">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>無料・登録不要・広告なしのオープンソース公開ポータル</span>
              </div>
              <h1 className="text-[clamp(1.75rem,3.6vw,2.625rem)] font-semibold leading-[1.25] tracking-tight text-foreground">
                ブラウザだけで動く、小さなWebアプリと実験作のアーカイブ。
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-[1.7] text-muted-foreground">
                ツール、描画・デザイン、ゲーム、学習コンテンツまで、すべてブラウザ完結・MITライセンスで公開しています。キーワード検索やカテゴリからすぐに起動できます。
              </p>
            </div>

            {/* Trust & Archive Metrics */}
            <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <div className="rounded-xl border border-border/80 bg-background/90 p-4 shadow-2xs">
                <dt className="text-sm text-muted-foreground">公開プロジェクト</dt>
                <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-foreground">
                  {status === "ready" ? `${projects.length} 件` : "—"}
                </dd>
              </div>
              <div className="rounded-xl border border-border/80 bg-background/90 p-4 shadow-2xs">
                <dt className="text-sm text-muted-foreground">最終更新日</dt>
                <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-foreground">
                  {latestDate}
                </dd>
              </div>
              <div className="rounded-xl border border-border/80 bg-background/90 p-4 shadow-2xs">
                <dt className="text-sm text-muted-foreground">ライセンス</dt>
                <dd className="mt-1 text-xl font-semibold text-foreground">MIT</dd>
              </div>
              <div className="rounded-xl border border-border/80 bg-background/90 p-4 shadow-2xs">
                <dt className="text-sm text-muted-foreground">利用条件</dt>
                <dd className="mt-1 text-xl font-semibold text-foreground">無料・非営利</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Main Catalog */}
        <main
          id="catalog-main"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8"
        >
          {/* Search & Controls */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <form
                ref={searchContainerRef}
                onSubmit={(e) => e.preventDefault()}
                className="relative flex-1 sm:max-w-md"
                role="search"
              >
                <SearchField
                  value={query}
                  onValueChange={setQuery}
                  label="プロジェクトを検索"
                  placeholder="タイトル・説明・タグで検索..."
                  className="h-11 rounded-xl border-border bg-card text-base shadow-2xs"
                />
                {!query && (
                  <kbd
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-sm text-muted-foreground sm:inline-block"
                  >
                    /
                  </kbd>
                )}
              </form>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <p
                  aria-live="polite"
                  className="font-mono text-sm tabular-nums text-muted-foreground"
                >
                  {status === "ready"
                    ? `${filteredProjects.length} / ${projects.length} 件を表示`
                    : "読み込み中..."}
                </p>
                <div className="flex items-center gap-2">
                  <label htmlFor="sort-select" className="sr-only">
                    並び順
                  </label>
                  <select
                    id="sort-select"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortOption)}
                    className="h-11 rounded-xl border border-border bg-card px-3.5 text-sm font-medium text-foreground shadow-2xs transition-colors duration-150 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="newest">新しい順</option>
                    <option value="oldest">古い順</option>
                    <option value="title">タイトル順</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Category Filter Buttons (aria-pressed, zero dangling aria-controls) */}
            <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
              <div
                role="group"
                aria-label="カテゴリで絞り込み"
                className="relative inline-flex h-11 w-max min-w-full items-center gap-0.5 rounded-full bg-muted p-1 sm:w-auto sm:min-w-0"
              >
                {CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCategory(cat.id)}
                      className={`relative inline-flex h-full shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? "text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {active && (
                        <motion.span
                          aria-hidden="true"
                          layoutId="category-filter-pill"
                          transition={reduceMotion ? { duration: 0 } : PILL_SPRING}
                          className="pointer-events-none absolute inset-0 rounded-full bg-background shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_color-mix(in_oklch,var(--foreground)_6%,transparent)] dark:bg-accent"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        <span>{cat.label}</span>
                        <span className="font-mono text-sm tabular-nums opacity-75">
                          {categoryCounts[cat.id] ?? 0}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Content States */}
          {status === "loading" && (
            <div
              aria-busy="true"
              aria-label="プロジェクト一覧を読み込み中"
              className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-56 animate-pulse rounded-xl border border-border/70 bg-card p-6 shadow-2xs"
                >
                  <div className="h-5 w-24 rounded-full bg-muted" />
                  <div className="mt-4 h-6 w-3/4 rounded-md bg-muted" />
                  <div className="mt-3 h-4 w-full rounded-md bg-muted" />
                  <div className="mt-2 h-4 w-5/6 rounded-md bg-muted" />
                </div>
              ))}
            </div>
          )}

          {status === "error" && (
            <div
              role="alert"
              className="mt-8 rounded-xl border border-destructive/40 bg-card p-8 text-center shadow-xs"
            >
              <p className="text-base font-semibold text-foreground">
                プロジェクト一覧を読み込めませんでした
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{errorMessage}</p>
              <button
                type="button"
                onClick={() => void loadProjects()}
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-2xs transition-transform duration-150 hover:opacity-95 active:scale-96 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                再読み込み
              </button>
            </div>
          )}

          {status === "ready" && filteredProjects.length === 0 && (
            <div className="mt-8 rounded-xl border border-border bg-card p-10 text-center shadow-xs">
              <Layers
                className="mx-auto h-8 w-8 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="mt-3 text-base font-semibold text-foreground">
                条件に一致するプロジェクトが見つかりませんでした
              </p>
              <p className="mt-1.5 text-sm text-muted-foreground">
                別のキーワードを試すか、カテゴリ絞り込みを解除してください。
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground shadow-2xs transition-colors duration-150 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                条件をリセット
              </button>
            </div>
          )}

          {status === "ready" && filteredProjects.length > 0 && (
            <section
              aria-label="公開プロジェクト一覧"
              className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {filteredProjects.map((project) => {
                const catId = inferCategory(project);
                const desc = cleanDescription(project.description);
                const tags = Array.isArray(project.tags) ? project.tags.slice(0, 3) : [];
                return (
                  <SpotlightCard
                    key={project.id}
                    color="var(--primary)"
                    className="group flex h-full flex-col rounded-xl border border-border/85 bg-card p-5 shadow-xs transition-shadow duration-200 hover:shadow-md"
                  >
                    <article className="flex h-full flex-1 flex-col justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-sm font-medium text-secondary-foreground">
                            {CATEGORY_LABELS[catId]}
                          </span>
                          {project.date && (
                            <time
                              dateTime={project.date}
                              className="shrink-0 font-mono text-sm tabular-nums text-muted-foreground"
                            >
                              {project.date}
                            </time>
                          )}
                        </div>

                        <h2 className="mt-3 break-words text-lg font-semibold leading-snug text-card-foreground">
                          <a
                            href={project.pagesUrl}
                            className="rounded-sm underline-offset-4 transition-colors duration-150 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {project.title}
                          </a>
                        </h2>

                        <p className="mt-2 break-words text-sm leading-relaxed text-muted-foreground line-clamp-3">
                          {desc}
                        </p>

                        {tags.length > 0 && (
                          <ul
                            aria-label="タグ"
                            className="mt-3 flex flex-wrap gap-1.5"
                          >
                            {tags.map((tag) => (
                              <li
                                key={tag}
                                className="rounded-md border border-border/80 bg-background px-2 py-0.5 text-sm text-muted-foreground"
                              >
                                {tag}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-3.5">
                        <a
                          href={project.pagesUrl}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-2xs transition-transform duration-150 hover:opacity-95 active:scale-96 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span>開く</span>
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </a>

                        <div className="flex items-center gap-1.5">
                          {project.readmeUrl && (
                            <a
                              href={project.readmeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${project.title} の README を開く`}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <BookOpen className="h-4 w-4" aria-hidden="true" />
                              <span className="sr-only sm:not-sr-only">README</span>
                            </a>
                          )}
                          <a
                            href={project.repoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${project.title} のソースコードを GitHub で見る`}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Code2 className="h-4 w-4" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Code</span>
                          </a>
                        </div>
                      </div>
                    </article>
                  </SpotlightCard>
                );
              })}
            </section>
          )}
        </main>

        {/* Non-Profit Transparency Footer */}
        <footer className="mt-12 border-t border-border/80 bg-card/50">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <div className="space-y-1">
              <p className="font-medium text-foreground">
                marukama HTML Apps Portal — 非営利・オープンソース公開アーカイブ
              </p>
              <p>
                広告・トラッキングなしで運営しています。プロジェクト一覧と検索用メタデータは GitHub Actions により自動同期されます。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <a
                href={LICENSE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
              >
                <Scale className="h-4 w-4" aria-hidden="true" />
                MIT License
              </a>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
              >
                GitHub Repository
              </a>
              <a
                href="./sitemap.xml"
                className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
              >
                Sitemap
              </a>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

export default App;
