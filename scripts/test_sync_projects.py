#!/usr/bin/env python3
"""scripts/sync_projects.py のユニットテスト。"""

from __future__ import annotations

import json
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import sync_projects


SAMPLE_PROJECTS = [
    {
        "id": "2026-12-16_lumiere-vecteur",
        "slug": "lumiere-vecteur",
        "date": "2026-12-16",
        "title": "Lumière & Vecteur",
        "description": "SVGベクター作画のインタラクティブツール",
        "tags": ["SVG", "Canvas"],
        "pagesUrl": "https://marukama2211.github.io/htmls/projects/2026-12-16_lumiere-vecteur/",
        "repoUrl": "https://github.com/marukama2211/htmls/tree/main/projects/2026-12-16_lumiere-vecteur",
        "readmeUrl": "https://github.com/marukama2211/htmls/tree/main/projects/2026-12-16_lumiere-vecteur/README.md",
        "relativePath": "projects/2026-12-16_lumiere-vecteur/index.html",
    },
    {
        "id": "2026-12-10_sample-tool",
        "slug": "sample-tool",
        "date": "2026-12-10",
        "title": "Sample <Tool> & Demo",
        "description": "ブラウザだけで動く無料ツール <!-- SEO_JSONLD_END --> <script>alert(1)</script>",
        "tags": [],
        "pagesUrl": "https://marukama2211.github.io/htmls/projects/2026-12-10_sample-tool/",
        "repoUrl": "https://github.com/marukama2211/htmls/tree/main/projects/2026-12-10_sample-tool",
        "readmeUrl": None,
        "relativePath": "projects/2026-12-10_sample-tool/index.html",
    },
]


class TestSyncProjectsSEO(unittest.TestCase):
    def test_clean_markdown_text_strips_emphasis_code_and_links(self) -> None:
        raw = "**Lumière** は `SVG` と *Canvas* を使う [無料ツール](https://example.com) です。"
        cleaned = sync_projects.clean_markdown_text(raw)
        self.assertEqual(cleaned, "Lumière は SVG と Canvas を使う 無料ツール です。")
        self.assertNotIn("**", cleaned)
        self.assertNotIn("`", cleaned)

    def test_extract_readme_summary_strips_markdown_bold(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            readme = Path(tmp) / "README.md"
            readme.write_text("# Title\n\n**強調タイトル** を含む説明文です。\n", encoding="utf-8")
            summary = sync_projects.extract_readme_summary(readme)
            self.assertEqual(summary, "強調タイトル を含む説明文です。")

    def test_metadata_parser_extracts_valid_x_category(self) -> None:
        parser = sync_projects.MetadataParser()
        parser.feed(
            '<html><head><title>Book</title><meta name="x-category" content="Learning"></head></html>'
        )
        self.assertEqual(parser.category, "learning")

        invalid_parser = sync_projects.MetadataParser()
        invalid_parser.feed('<html><head><meta name="x-category" content="unknown"></head></html>')
        self.assertIsNone(invalid_parser.category)

    def test_generate_sitemap_xml_valid_and_deterministic(self) -> None:
        xml_str = sync_projects.generate_sitemap_xml(SAMPLE_PROJECTS)
        root = ET.fromstring(xml_str)
        ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        urls = root.findall("sm:url", ns)
        self.assertEqual(len(urls), 3)
        locs = [u.findtext("sm:loc", default="", namespaces=ns) for u in urls]
        self.assertEqual(locs[0], sync_projects.BASE_PAGES_URL)
        self.assertIn(SAMPLE_PROJECTS[0]["pagesUrl"], locs)
        lastmods = [u.findtext("sm:lastmod", default="", namespaces=ns) for u in urls]
        self.assertEqual(lastmods[0], "2026-12-16")
        self.assertEqual(lastmods[1], "2026-12-16")
        self.assertEqual(xml_str, sync_projects.generate_sitemap_xml(SAMPLE_PROJECTS))

    def test_build_jsonld_block_escapes_all_lt_and_is_non_commercial(self) -> None:
        block = sync_projects.build_jsonld_block(SAMPLE_PROJECTS)
        self.assertIn('<script type="application/ld+json">', block)
        json_text = block.split('<script type="application/ld+json">', 1)[1].rsplit("</script>", 1)[0].strip()
        # 生の `<` が一切残らないこと（<!-- / <script / </script> / マーカー誤爆防止）
        self.assertNotIn("<", json_text)
        self.assertNotIn("<!--", json_text)
        self.assertNotIn("<script", json_text)
        self.assertIn("\\u003c", json_text)

        data = json.loads(json_text)
        self.assertEqual(data["@context"], "https://schema.org")
        graph = data["@graph"]
        types = {node["@type"] for node in graph}
        self.assertEqual(types, {"WebSite", "CollectionPage", "ItemList"})
        item_list = next(n for n in graph if n["@type"] == "ItemList")
        self.assertEqual(item_list["numberOfItems"], 2)
        first_item = item_list["itemListElement"][0]["item"]
        self.assertEqual(first_item["@type"], "SoftwareApplication")
        self.assertTrue(first_item["isAccessibleForFree"])
        self.assertEqual(first_item["license"], "https://opensource.org/licenses/MIT")
        # 商用スキーマが含まれないこと
        self.assertNotIn('"Offer"', json_text)
        self.assertNotIn('"price"', json_text)

    def test_inject_seo_into_index_html_is_idempotent_even_with_marker_in_description(self) -> None:
        template = (
            "<!doctype html><html><head>"
            "<!-- SEO_JSONLD_START --><!-- SEO_JSONLD_END -->"
            "</head><body><div id=\"root\">"
            "<!-- SEO_CATALOG_START --><!-- SEO_CATALOG_END -->"
            "</div></body></html>\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            index_path = Path(tmp) / "index.html"
            index_path.write_text(template, encoding="utf-8")

            changed1 = sync_projects.inject_seo_into_index_html(SAMPLE_PROJECTS, index_path)
            content1 = index_path.read_text(encoding="utf-8")
            self.assertTrue(changed1)
            self.assertIn("Sample &lt;Tool&gt; &amp; Demo", content1)
            self.assertIn("application/ld+json", content1)
            # マーカーが正確に1組ずつだけ存在すること
            self.assertEqual(content1.count(sync_projects.SEO_JSONLD_END), 1)

            # 2回目は完全冪等
            changed2 = sync_projects.inject_seo_into_index_html(SAMPLE_PROJECTS, index_path)
            content2 = index_path.read_text(encoding="utf-8")
            self.assertFalse(changed2)
            self.assertEqual(content1, content2)

    def test_inject_seo_raises_when_markers_missing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            index_path = Path(tmp) / "index.html"
            index_path.write_text("<!doctype html><html><body></body></html>", encoding="utf-8")
            with self.assertRaises(ValueError):
                sync_projects.inject_seo_into_index_html(SAMPLE_PROJECTS, index_path)


if __name__ == "__main__":
    unittest.main()
