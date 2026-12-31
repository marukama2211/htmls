#!/usr/bin/env python3
"""
package.json に build スクリプトを持つプロジェクトおよび portal/ を検出してビルドし、
成果物を所定ルートへ配置するスクリプト（sync_projects.py の前段階）。

規約:
- ビルド対象プロジェクトはソースをサブディレクトリ（例: src/）に置き、
  プロジェクトルートの index.html はコミットしない（CI が成果物から生成する）。
- 成果物ディレクトリは dist/ または build/。配置後に削除される。
- portal/ は portal/package-lock.json を必須として `npm ci` で再現ビルドし、
  portal/dist/ をルート index.html と assets/portal/ へ配置後に portal/dist/ を削除する。
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
PROJECTS_DIR = ROOT_DIR / "projects"
PORTAL_DIR = ROOT_DIR / "portal"
PORTAL_DIST_DIR = PORTAL_DIR / "dist"
PORTAL_ASSETS_DIR = ROOT_DIR / "assets" / "portal"
OUTPUT_DIR_NAMES = ("dist", "build")


def has_build_script(project_dir: Path) -> bool:
    pkg_path = project_dir / "package.json"
    if not pkg_path.is_file():
        return False
    try:
        pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as e:
        print(f"[skip] {project_dir.name}: package.json を読めません ({e})")
        return False
    scripts = pkg.get("scripts") or {}
    return isinstance(scripts.get("build"), str)


def run(cmd: list[str], cwd: Path) -> None:
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if result.returncode != 0:
        sys.stderr.write(result.stdout)
        sys.stderr.write(result.stderr)
        raise RuntimeError(f"{' '.join(cmd)} が失敗しました (exit {result.returncode})")


def clean_previous_output(project_dir: Path, output_dir: Path) -> None:
    """前回のCIがコミットした成果物を掃除する。"""
    removed = False
    for entry in output_dir.iterdir():
        stale = project_dir / entry.name
        if stale.is_dir() and not entry.is_file():
            shutil.rmtree(stale)
            removed = True
        elif stale.is_file() or stale.is_symlink():
            stale.unlink()
            removed = True
    if removed:
        print(f"[clean] {project_dir.name}: 前回の成果物を削除しました")


def build_project(project_dir: Path) -> None:
    if (project_dir / "package-lock.json").is_file():
        run(["npm", "ci", "--no-audit", "--no-fund"], project_dir)
    else:
        run(["npm", "install", "--no-audit", "--no-fund"], project_dir)
    run(["npm", "run", "build"], project_dir)

    output_dir = next(
        (project_dir / name for name in OUTPUT_DIR_NAMES if (project_dir / name).is_dir()),
        None,
    )
    if output_dir is None:
        raise RuntimeError("ビルド成果物ディレクトリ（dist/ または build/）が見つかりません")
    if not (output_dir / "index.html").is_file():
        raise RuntimeError(f"{output_dir.name}/index.html が存在しません（出力先の設定を確認してください）")

    clean_previous_output(project_dir, output_dir)
    shutil.copytree(output_dir, project_dir, dirs_exist_ok=True)
    shutil.rmtree(output_dir)
    print(f"[build] {project_dir.name}: 成果物をプロジェクトルートへ配置しました")


def build_portal() -> None:
    """portal/（React + Tealmac UI）を `npm ci` で再現ビルドし、ルート index.html と assets/portal/ を更新する。"""
    if not has_build_script(PORTAL_DIR):
        return
    if not (PORTAL_DIR / "package-lock.json").is_file():
        raise RuntimeError("portal/package-lock.json が存在しません（再現性確保のため npm ci 必須）")

    print("[build] portal: ビルドを開始")
    run(["npm", "ci", "--no-audit", "--no-fund"], PORTAL_DIR)
    run(["npm", "run", "build"], PORTAL_DIR)

    dist_index = PORTAL_DIST_DIR / "index.html"
    dist_assets = PORTAL_DIST_DIR / "assets" / "portal"
    if not dist_index.is_file():
        raise RuntimeError("portal/dist/index.html が生成されませんでした")

    if PORTAL_ASSETS_DIR.is_dir():
        shutil.rmtree(PORTAL_ASSETS_DIR)
    if dist_assets.is_dir():
        shutil.copytree(dist_assets, PORTAL_ASSETS_DIR)
    shutil.copy2(dist_index, ROOT_DIR / "index.html")
    shutil.rmtree(PORTAL_DIST_DIR)
    print("[build] portal: portal/dist からルート index.html と assets/portal/ を更新しました")


def main() -> None:
    failures: list[str] = []

    if PORTAL_DIR.is_dir():
        try:
            build_portal()
        except Exception as e:
            print(f"[error] portal: {e}", file=sys.stderr)
            failures.append("portal")

    if PROJECTS_DIR.exists():
        for project_dir in sorted(PROJECTS_DIR.iterdir(), key=lambda p: p.name.lower()):
            if not project_dir.is_dir() or project_dir.name.startswith("."):
                continue
            if not has_build_script(project_dir):
                continue
            print(f"[build] {project_dir.name}: ビルドを開始")
            try:
                build_project(project_dir)
            except Exception as e:
                print(f"[error] {project_dir.name}: {e}", file=sys.stderr)
                failures.append(project_dir.name)

    if failures:
        raise SystemExit("ビルドに失敗したプロジェクトがあります: " + ", ".join(failures))


if __name__ == "__main__":
    main()
