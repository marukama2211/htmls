#!/usr/bin/env python3
"""
projects/ 配下の Webアプリ（単一HTML / マルチファイル / ビルド成果物）を正規化し、
projects.json・sitemap.xml・index.html の非営利SEOメタデータ（JSON-LD / 静的カタログ）を更新するスクリプト。
エントリは各プロジェクトの index.html。
"""

from __future__ import annotations

import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote

BASE_PAGES_URL = "https://marukama2211.github.io/htmls/"
BASE_REPO_URL = "https://github.com/marukama2211/htmls/tree/main/"
LICENSE_URL = "https://opensource.org/licenses/MIT"

PORTAL_NAME = "marukama HTML Apps Portal"
PORTAL_DESCRIPTION = (
    "ブラウザだけで無料・登録不要で使えるオープンソース（MIT）のWebアプリ・ツール・インタラクティブ作品カタログ。"
)

VALID_CATEGORIES = frozenset({"game", "design", "tool", "learning"})

SEO_JSONLD_START = "<!-- SEO_JSONLD_START -->"
SEO_JSONLD_END = "<!-- SEO_JSONLD_END -->"
SEO_CATALOG_START = "<!-- SEO_CATALOG_START -->"
SEO_CATALOG_END = "<!-- SEO_CATALOG_END -->"

ROOT_DIR = Path(__file__).resolve().parent.parent
PROJECTS_DIR = ROOT_DIR / "projects"
PROJECTS_JSON_PATH = ROOT_DIR / "projects.json"
SITEMAP_XML_PATH = ROOT_DIR / "sitemap.xml"
INDEX_HTML_PATH = ROOT_DIR / "index.html"


class MetadataParser(HTMLParser):
    """HTML から title / meta description / keywords / x-category を抽出する軽量パーサー。"""

    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.title_parts: list[str] = []
        self.description = ""
        self.tags: list[str] = []
        self.category: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_lower = tag.lower()
        if tag_lower == "title":
            self.in_title = True
        elif tag_lower == "meta":
            attr_map = {k.lower(): (v or "") for k, v in attrs}
            name = attr_map.get("name", "").lower()
            content = attr_map.get("content", "").strip()
            if name == "description" and content and not self.description:
                self.description = content
            elif name in ("keywords", "x-tags") and content:
                for item in content.split(","):
                    cleaned = item.strip()
                    if cleaned and cleaned not in self.tags:
                        self.tags.append(cleaned)
            elif name == "x-category" and content and not self.category:
                normalized = content.lower()
                if normalized in VALID_CATEGORIES:
                    self.category = normalized

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)

    @property
    def title(self) -> str:
        return re.sub(r"\s+", " ", "".join(self.title_parts)).strip()


def clean_markdown_text(text: str) -> str:
    """README等に含まれるインラインMarkdown記法をプレーンテキストへ正規化する。"""
    cleaned = text
    cleaned = re.sub(r"!\[([^\]]*)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
    cleaned = re.sub(r"\*\*([^*]+)\*\*", r"\1", cleaned)
    cleaned = re.sub(r"__([^_]+)__", r"\1", cleaned)
    cleaned = re.sub(r"(?<!\w)\*([^*]+)\*(?!\w)", r"\1", cleaned)
    cleaned = re.sub(r"~~([^~]+)~~", r"\1", cleaned)
    cleaned = re.sub(r"^\s*(?:>+|[-*+])\s+", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def normalize_projects() -> list[Path]:
    """projects/<dir>/ 内の HTML と README のファイル名を正規化する。"""
    if not PROJECTS_DIR.exists():
        return []

    normalized: list[Path] = []
    for project_dir in sorted(PROJECTS_DIR.iterdir(), key=lambda p: p.name.lower()):
        if not project_dir.is_dir() or project_dir.name.startswith("."):
            continue

        index_file = project_dir / "index.html"
        if not index_file.is_file():
            html_files = sorted(
                (p for p in project_dir.iterdir() if p.is_file() and p.suffix.lower() in (".html", ".htm")),
                key=lambda p: (p.name.lower() != "index.html", p.name.lower()),
            )
            if html_files:
                html_files[0].rename(index_file)
                normalized.append(index_file)

        readme_file = project_dir / "README.md"
        if not readme_file.is_file():
            for item in project_dir.iterdir():
                if item.is_file() and item.name.lower() == "readme.md":
                    item.rename(readme_file)
                    normalized.append(readme_file)
                    break

    return normalized


def extract_readme_summary(readme_path: Path) -> str:
    """プロジェクト用 README.md から最初の説明段落を抽出する。"""
    text = readme_path.read_text(encoding="utf-8", errors="replace")
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or stripped.startswith("<!--") or stripped.startswith("!["):
            continue
        cleaned = clean_markdown_text(stripped)
        if cleaned:
            return cleaned[:160]
    return ""


def collect_projects() -> list[dict[str, object]]:
    """projects/*/index.html を走査し、メタデータ一覧を返す。"""
    if not PROJECTS_DIR.exists():
        return []

    projects: list[dict[str, object]] = []
    for project_dir in sorted(PROJECTS_DIR.iterdir(), key=lambda p: p.name, reverse=True):
        if not project_dir.is_dir():
            continue
        index_file = project_dir / "index.html"
        if not index_file.is_file():
            html_anywhere = [p for p in project_dir.rglob("*") if p.suffix.lower() in (".html", ".htm")]
            if html_anywhere:
                rel_dir = f"projects/{project_dir.name}"
                found = ", ".join(str(p.relative_to(project_dir)) for p in html_anywhere[:3])
                print(
                    f"[warn] {rel_dir}: index.html がルートにないためギャラリーに登録されません。"
                    f"見つかったHTML: {found}（ビルド成果物はプロジェクトルート直下に配置してください）",
                    file=sys.stderr,
                )
            continue

        raw_html = index_file.read_text(encoding="utf-8", errors="replace")
        parser = MetadataParser()
        try:
            parser.feed(raw_html)
        except Exception:
            pass

        dir_name = project_dir.name
        date_match = re.match(r"^(\d{4}-\d{2}-\d{2})_(.+)$", dir_name)
        if date_match:
            date_str = date_match.group(1)
            slug = date_match.group(2)
        else:
            date_str = ""
            slug = dir_name

        readme_file = project_dir / "README.md"
        has_readme = readme_file.is_file()

        description = clean_markdown_text(parser.description) if parser.description else ""
        if not description and has_readme:
            description = extract_readme_summary(readme_file)

        rel_dir = f"projects/{dir_name}"
        encoded_dir = f"projects/{quote(dir_name)}"

        entry: dict[str, object] = {
            "id": dir_name,
            "slug": slug,
            "date": date_str,
            "title": parser.title or slug,
            "description": description or "Webアプリケーション",
            "tags": parser.tags,
            "pagesUrl": f"{BASE_PAGES_URL}{encoded_dir}/",
            "repoUrl": f"{BASE_REPO_URL}{encoded_dir}",
            "readmeUrl": f"{BASE_REPO_URL}{encoded_dir}/README.md" if has_readme else None,
            "relativePath": f"{rel_dir}/index.html",
        }
        if parser.category:
            entry["category"] = parser.category
        projects.append(entry)

    return projects


def _latest_project_date(projects: list[dict[str, object]]) -> str:
    dates = [
        str(p.get("date", ""))
        for p in projects
        if re.match(r"^\d{4}-\d{2}-\d{2}$", str(p.get("date", "")))
    ]
    return max(dates) if dates else ""


def generate_sitemap_xml(projects: list[dict[str, object]]) -> str:
    """ポータルルートと全公開プロジェクトの sitemap.xml を生成する（決定論的）。"""
    latest_date = _latest_project_date(projects)
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url>",
        f"    <loc>{html.escape(BASE_PAGES_URL)}</loc>",
    ]
    if latest_date:
        lines.append(f"    <lastmod>{latest_date}</lastmod>")
    lines.extend(["    <changefreq>weekly</changefreq>", "    <priority>1.0</priority>", "  </url>"])

    for project in projects:
        pages_url = str(project.get("pagesUrl", "")).strip()
        if not pages_url:
            continue
        date_str = str(project.get("date", "")).strip()
        lines.append("  <url>")
        lines.append(f"    <loc>{html.escape(pages_url)}</loc>")
        if re.match(r"^\d{4}-\d{2}-\d{2}$", date_str):
            lines.append(f"    <lastmod>{date_str}</lastmod>")
        lines.append("    <changefreq>monthly</changefreq>")
        lines.append("    <priority>0.8</priority>")
        lines.append("  </url>")

    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def build_jsonld_block(projects: list[dict[str, object]]) -> str:
    """非営利・オープンソース前提の JSON-LD 構造化データブロックを生成する。"""
    item_list_elements = []
    for idx, project in enumerate(projects, start=1):
        app_node: dict[str, object] = {
            "@type": "SoftwareApplication",
            "name": str(project.get("title", "")),
            "description": clean_markdown_text(str(project.get("description", ""))),
            "url": str(project.get("pagesUrl", "")),
            "applicationCategory": "WebApplication",
            "operatingSystem": "Web Browser",
            "isAccessibleForFree": True,
            "license": LICENSE_URL,
            "inLanguage": "ja",
        }
        date_str = str(project.get("date", "")).strip()
        if re.match(r"^\d{4}-\d{2}-\d{2}$", date_str):
            app_node["datePublished"] = date_str
        tags = project.get("tags") or []
        if isinstance(tags, list) and tags:
            app_node["keywords"] = ", ".join(str(t) for t in tags)

        item_list_elements.append(
            {
                "@type": "ListItem",
                "position": idx,
                "item": app_node,
            }
        )

    graph = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebSite",
                "@id": f"{BASE_PAGES_URL}#website",
                "name": PORTAL_NAME,
                "url": BASE_PAGES_URL,
                "description": PORTAL_DESCRIPTION,
                "inLanguage": "ja",
                "isAccessibleForFree": True,
                "license": LICENSE_URL,
            },
            {
                "@type": "CollectionPage",
                "@id": f"{BASE_PAGES_URL}#webpage",
                "url": BASE_PAGES_URL,
                "name": PORTAL_NAME,
                "description": PORTAL_DESCRIPTION,
                "inLanguage": "ja",
                "isAccessibleForFree": True,
                "license": LICENSE_URL,
                "isPartOf": {"@id": f"{BASE_PAGES_URL}#website"},
                "mainEntity": {"@id": f"{BASE_PAGES_URL}#catalog"},
            },
            {
                "@type": "ItemList",
                "@id": f"{BASE_PAGES_URL}#catalog",
                "name": "公開Webアプリ・ツール一覧",
                "numberOfItems": len(item_list_elements),
                "itemListElement": item_list_elements,
            },
        ],
    }

    # `<` をすべて `\u003c` へエスケープし、</script> / <!-- / <script / マーカー誤爆を防ぐ
    serialized = json.dumps(graph, ensure_ascii=False, indent=2).replace("<", "\\u003c")
    return f'<script type="application/ld+json">\n{serialized}\n</script>'


def build_static_catalog_html(projects: list[dict[str, object]]) -> str:
    """JS非実行クローラーおよび初期描画向けのセマンティック静的カタログHTMLを生成する。"""
    items_html: list[str] = []
    for project in projects:
        title = html.escape(str(project.get("title", "")))
        desc = html.escape(clean_markdown_text(str(project.get("description", ""))))
        pages_url = html.escape(str(project.get("pagesUrl", "")), quote=True)
        date_str = html.escape(str(project.get("date", "")))
        tags = project.get("tags") or []
        tags_text = ""
        if isinstance(tags, list) and tags:
            joined = ", ".join(html.escape(str(t)) for t in tags[:6])
            tags_text = f" <small>({joined})</small>"
        date_html = f'<time datetime="{date_str}">{date_str}</time> — ' if date_str else ""
        items_html.append(
            f'      <li><article><h3><a href="{pages_url}">{title}</a></h3>'
            f"<p>{date_html}{desc}{tags_text}</p></article></li>"
        )

    return "\n".join(
        [
            '  <main class="seo-fallback" style="max-width:72rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.65;">',
            f"    <header><h1>{html.escape(PORTAL_NAME)}</h1><p>{html.escape(PORTAL_DESCRIPTION)}（全 {len(projects)} 作品・MITライセンス）</p></header>",
            '    <section aria-label="公開プロジェクト一覧">',
            "      <h2>公開プロジェクト一覧</h2>",
            "      <ul>",
            *items_html,
            "      </ul>",
            "    </section>",
            "  </main>",
        ]
    )


def _replace_marker_block(content: str, start_marker: str, end_marker: str, payload: str) -> str:
    pattern = re.compile(re.escape(start_marker) + r".*?" + re.escape(end_marker), re.DOTALL)
    if not pattern.search(content):
        raise ValueError(f"SEO注入マーカーが見つかりません: {start_marker} ... {end_marker}")
    replacement = f"{start_marker}\n{payload}\n{end_marker}"
    return pattern.sub(lambda _: replacement, content, count=1)


def inject_seo_into_index_html(
    projects: list[dict[str, object]],
    index_path: Path = INDEX_HTML_PATH,
) -> bool:
    """index.html 内のマーカー間に JSON-LD と静的カタログHTMLを冪等に注入する。"""
    if not index_path.is_file():
        raise FileNotFoundError(f"index.html が見つかりません: {index_path}")
    original = index_path.read_text(encoding="utf-8")
    updated = _replace_marker_block(original, SEO_JSONLD_START, SEO_JSONLD_END, build_jsonld_block(projects))
    updated = _replace_marker_block(
        updated, SEO_CATALOG_START, SEO_CATALOG_END, build_static_catalog_html(projects)
    )
    if updated == original:
        return False
    index_path.write_text(updated, encoding="utf-8")
    return True


def update_projects_json(projects: list[dict[str, object]]) -> None:
    """ルート projects.json のプロジェクト一覧を更新する。"""
    payload = json.dumps(projects, ensure_ascii=False, indent=2) + "\n"
    PROJECTS_JSON_PATH.write_text(payload, encoding="utf-8")


def update_sitemap_xml(projects: list[dict[str, object]]) -> None:
    """ルート sitemap.xml を更新する。"""
    SITEMAP_XML_PATH.write_text(generate_sitemap_xml(projects), encoding="utf-8")


def main() -> None:
    normalized = normalize_projects()
    if normalized:
        for path in normalized:
            print(f"ファイル名を正規化しました: {path.relative_to(ROOT_DIR)}")
    projects = collect_projects()
    update_projects_json(projects)
    update_sitemap_xml(projects)
    seo_updated = inject_seo_into_index_html(projects)
    print(
        f"同期完了: 合計 {len(projects)} 件のプロジェクトを projects.json / sitemap.xml に反映しました"
        f"（index.html SEO更新: {'あり' if seo_updated else '変更なし'}）。"
    )


if __name__ == "__main__":
    main()
