import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cleanDescription,
  inferCategory,
  filterAndSortProjects,
  getCategoryCounts,
} from "./catalog.mjs";

const FIXTURES = [
  {
    id: "2026-12-16_lumiere-vecteur",
    slug: "lumiere-vecteur",
    date: "2026-12-16",
    title: "Lumière & Vecteur",
    description: "**SVG** ベクター作画の `インタラクティブ` ツール",
    tags: ["SVG", "Canvas"],
    pagesUrl: "https://example.com/1/",
    repoUrl: "https://github.com/example/1",
    readmeUrl: null,
    relativePath: "projects/2026-12-16_lumiere-vecteur/index.html",
  },
  {
    id: "2026-12-13_ts-js-interactive-book",
    slug: "ts-js-interactive-book",
    date: "2026-12-13",
    title: "TypeScript & JavaScript Interactive Book",
    description: "対話形式で学ぶプログラミング入門ガイド",
    tags: ["TypeScript", "学習"],
    pagesUrl: "https://example.com/2/",
    repoUrl: "https://github.com/example/2",
    readmeUrl: null,
    relativePath: "projects/2026-12-13_ts-js-interactive-book/index.html",
  },
  {
    id: "2026-12-01_arcade-runner",
    slug: "arcade-runner",
    date: "2026-12-01",
    title: "Arcade Runner 3D",
    description: "WebGLで遊ぶブラウザアクションゲーム",
    tags: ["Game", "WebGL"],
    pagesUrl: "https://example.com/3/",
    repoUrl: "https://github.com/example/3",
    readmeUrl: null,
    relativePath: "projects/2026-12-01_arcade-runner/index.html",
  },
  {
    id: "2026-12-10_chronograph-calendar",
    slug: "chronograph-calendar",
    date: "2026-12-10",
    title: "Chronograph Calendar",
    description: "タイムラインとタイマーを備えたカレンダーツール",
    tags: [],
    pagesUrl: "https://example.com/4/",
    repoUrl: "https://github.com/example/4",
    readmeUrl: null,
    relativePath: "projects/2026-12-10_chronograph-calendar/index.html",
  },
];

describe("catalog pure logic", () => {
  it("strips raw markdown emphasis and inline code from descriptions", () => {
    assert.equal(
      cleanDescription("**SVG** ベクター作画の `インタラクティブ` ツール"),
      "SVG ベクター作画の インタラクティブ ツール"
    );
  });

  it("infers semantic categories accurately", () => {
    assert.equal(inferCategory(FIXTURES[0]), "design");
    assert.equal(inferCategory(FIXTURES[1]), "learning");
    assert.equal(inferCategory(FIXTURES[2]), "game");
    assert.equal(inferCategory(FIXTURES[3]), "tool");
  });

  it("filters by query and category and sorts deterministically", () => {
    const byQuery = filterAndSortProjects(FIXTURES, {
      query: "webgl",
      category: "all",
      sort: "newest",
    });
    assert.equal(byQuery.length, 1);
    assert.equal(byQuery[0].slug, "arcade-runner");

    const oldest = filterAndSortProjects(FIXTURES, {
      query: "",
      category: "all",
      sort: "oldest",
    });
    assert.equal(oldest[0].date, "2026-12-01");
    assert.equal(oldest[oldest.length - 1].date, "2026-12-16");

    const byTitle = filterAndSortProjects(FIXTURES, {
      query: "",
      category: "all",
      sort: "title",
    });
    assert.equal(byTitle[0].title, "Arcade Runner 3D");
  });

  it("computes category counts including all", () => {
    const counts = getCategoryCounts(FIXTURES);
    assert.equal(counts.all, 4);
    assert.equal(counts.design, 1);
    assert.equal(counts.learning, 1);
    assert.equal(counts.game, 1);
    assert.equal(counts.tool, 1);
  });
});
