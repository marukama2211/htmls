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
    id: "2026-12-13_react-fullstack-textbook",
    slug: "react-fullstack-textbook",
    date: "2026-12-13",
    title: "React 19.3 & Next.js 16.5 フルスタック Web アプリ開発 インタラクティブ参考書",
    description: "対話形式で学ぶフルスタックWeb開発",
    tags: ["React", "Next.js"],
    pagesUrl: "https://example.com/2/",
    repoUrl: "https://github.com/example/2",
    readmeUrl: null,
    relativePath: "projects/2026-12-13_react-fullstack-textbook/index.html",
  },
  {
    id: "2026-12-01_react-tetris",
    slug: "react-tetris",
    date: "2026-12-01",
    title: "REACT TRIS — React テトリス",
    description: "ブラウザで遊ぶアクションパズル",
    tags: ["Game"],
    pagesUrl: "https://example.com/3/",
    repoUrl: "https://github.com/example/3",
    readmeUrl: null,
    relativePath: "projects/2026-12-01_react-tetris/index.html",
  },
  {
    id: "2026-12-12_prismatlas",
    slug: "prismatlas",
    date: "2026-12-12",
    title: "PRISMATLAS — Interactive Data Visualization Platform",
    description: "D3.jsを備えたデータ可視化ダッシュボード",
    tags: ["Data Visualization", "Dashboard"],
    pagesUrl: "https://example.com/4/",
    repoUrl: "https://github.com/example/4",
    readmeUrl: null,
    relativePath: "projects/2026-12-12_prismatlas/index.html",
  },
];

describe("catalog pure logic", () => {
  it("strips raw markdown emphasis and inline code from descriptions", () => {
    assert.equal(
      cleanDescription("**SVG** ベクター作画の `インタラクティブ` ツール"),
      "SVG ベクター作画の インタラクティブ ツール"
    );
  });

  it("infers semantic categories accurately and respects explicit category metadata", () => {
    assert.equal(inferCategory(FIXTURES[0]), "design");
    assert.equal(inferCategory(FIXTURES[1]), "learning");
    assert.equal(inferCategory(FIXTURES[2]), "game");
    assert.equal(inferCategory(FIXTURES[3]), "tool");
    assert.equal(
      inferCategory({ ...FIXTURES[3], category: "design" }),
      "design"
    );
  });

  it("filters by query and category and sorts deterministically", () => {
    const byQuery = filterAndSortProjects(FIXTURES, {
      query: "テトリス",
      category: "all",
      sort: "newest",
    });
    assert.equal(byQuery.length, 1);
    assert.equal(byQuery[0].slug, "react-tetris");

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
    assert.equal(byTitle[0].slug, "lumiere-vecteur");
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
