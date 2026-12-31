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

const VALID_EXPLICIT_CATEGORIES = new Set(["game", "design", "tool", "learning"]);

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
  // 明示的なメタデータ（<meta name="x-category"> 等）がある場合は最優先
  if (typeof project.category === "string") {
    const explicit = project.category.trim().toLowerCase();
    if (VALID_EXPLICIT_CATEGORIES.has(explicit)) {
      return explicit;
    }
  }

  const titleAndSlug = `${project.title || ""} ${project.slug || ""}`.toLowerCase();
  const haystack = [
    project.title || "",
    project.description || "",
    project.slug || "",
    ...(Array.isArray(project.tags) ? project.tags : []),
  ]
    .join(" ")
    .toLowerCase();

  // 1. 学習・リファレンス（参考書・教科書・チュートリアル）
  if (
    /\b(textbook|interactive-book|handbook|tutorial|study|guide|reference|quiz|flashcard|course|cheatsheet|education)\b|参考書|学習|入門|教科書|講座|リファレンス|クイズ|辞典|解説/.test(
      haystack
    )
  ) {
    return "learning";
  }

  // 2. ゲーム・インタラクティブ体験（テトリス・タイピング・3Dライブ等）
  if (
    /\b(game|arcade|puzzle|rpg|shooter|chess|tetris|tris|mahjong|racing|runner|dungeon|quest|typing|3d-tour)\b|ゲーム|アクション|パズル|シューティング|対戦|ボードゲーム|テトリス|タイピング/.test(
      haystack
    )
  ) {
    return "game";
  }

  // 3. ツール・計測・OS・データ可視化・シミュレーター
  if (
    /\b(clock|calendar|timer|timepiece|chronograph|inference|llm|desktop|simulator|astrophysics|gravity|raytracing|dashboard|analytics)\b|(?:^|-)os\b|時計|タイマー|カレンダー|デスクトップ|推論|論理回路|シミュレーター|データ可視化|ダッシュボード/.test(
      titleAndSlug
    ) ||
    /\b(timer|chronograph|clock|calendar|llm|desktop environment|dashboard|data visualization)\b|タイマー|カレンダー|デスクトップ環境|論理回路|天体物理シミュレーター|データ可視化|ダッシュボード/.test(
      haystack
    )
  ) {
    return "tool";
  }

  // 4. デザイン・描画・音楽・ビジュアル制作
  if (
    /\b(svg|canvas|sketch|art|draw|paint|vector|color|palette|design|typography|font|gallery|synth|music|audio|beat|sequencer|image editor|visualizer|configurator|archive|blog)\b|ベクター|作画|描画|デザイン|カラー|アート|音楽|作曲|ビート|ビジュアル|グラフィック|スケッチ|ギャラリー/.test(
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
