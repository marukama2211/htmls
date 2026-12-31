export const CATEGORIES = [
  { id: "all", label: "すべて" },
  { id: "game", label: "ゲーム・体験" },
  { id: "design", label: "デザイン・描画" },
  { id: "tool", label: "ツール・計測" },
  { id: "learning", label: "学習・リファレンス" },
];

export const CATEGORY_LABELS = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c.label])
);

export function cleanDescription(text) {
  if (!text) return "ブラウザで使えるWebアプリケーション";
  return String(text)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|\s)\*([^*]+)\*(?=\s|$|[。、.,!?])/g, "$1$2")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/^\s*(?:>+|[-*+])\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferCategory(project) {
  const haystack = [
    project.title || "",
    project.description || "",
    project.slug || "",
    ...(Array.isArray(project.tags) ? project.tags : []),
  ]
    .join(" ")
    .toLowerCase();

  if (
    /\b(game|arcade|puzzle|rpg|shooter|chess|tetris|mahjong|racing|runner|dungeon|quest|play)\b|ゲーム|アクション|パズル|シューティング|対戦|ボード/.test(
      haystack
    )
  ) {
    return "game";
  }

  if (
    /\b(book|learn|tutorial|study|guide|reference|quiz|flashcard|course|cheatsheet|education|markdown|booklet)\b|学習|入門|教科書|講座|リファレンス|クイズ|辞典|解説/.test(
      haystack
    )
  ) {
    return "learning";
  }

  if (
    /\b(svg|canvas|webgl|three\.?js|shader|art|draw|paint|vector|color|palette|design|typography|font|studio|visual|gallery|synth|music|audio|photo|camera|light|lumiere)\b|ベクター|作画|描画|デザイン|カラー|アート|音楽|シンセ|ビジュアル|グラフィック/.test(
      haystack
    )
  ) {
    return "design";
  }

  return "tool";
}

export function getCategoryCounts(projects) {
  const counts = {
    all: projects.length,
    game: 0,
    design: 0,
    tool: 0,
    learning: 0,
  };
  for (const project of projects) {
    const cat = inferCategory(project);
    counts[cat] = (counts[cat] || 0) + 1;
  }
  return counts;
}

export function filterAndSortProjects(projects, options = {}) {
  const { query = "", category = "all", sort = "newest" } = options;
  const normalizedQuery = query.trim().toLowerCase();

  const filtered = projects.filter((project) => {
    if (category !== "all" && inferCategory(project) !== category) {
      return false;
    }
    if (!normalizedQuery) return true;
    const searchable = [
      project.title || "",
      cleanDescription(project.description || ""),
      project.slug || "",
      project.date || "",
      ...(Array.isArray(project.tags) ? project.tags : []),
    ]
      .join(" ")
      .toLowerCase();
    return normalizedQuery
      .split(/\s+/)
      .every((term) => searchable.includes(term));
  });

  const sorted = [...filtered];
  if (sort === "oldest") {
    sorted.sort((a, b) =>
      (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") ||
      (a.title || "").localeCompare(b.title || "", "ja")
    );
  } else if (sort === "title") {
    sorted.sort((a, b) => (a.title || "").localeCompare(b.title || "", "ja"));
  } else {
    sorted.sort((a, b) =>
      (b.date || "0000-00-00").localeCompare(a.date || "0000-00-00") ||
      (a.title || "").localeCompare(b.title || "", "ja")
    );
  }
  return sorted;
}
