"""Unit tests for lazy nested CLAUDE.md discovery on read_file (Python mirror)."""
import sys
import tempfile
import unittest
from pathlib import Path

_PYTHON_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_PYTHON_DIR))

from mini_claude.prompt import find_nested_claude_md  # noqa: E402


class TestNestedClaudeMd(unittest.TestCase):
    def test_outer_to_inner_with_includes_and_dedup(self):
        with tempfile.TemporaryDirectory(prefix="mc-nested-claude-") as tmp:
            root = Path(tmp)
            (root / "apps" / "web" / "src").mkdir(parents=True)
            (root / "CLAUDE.md").write_text("ROOT_RULE")
            (root / "apps" / "CLAUDE.md").write_text("APPS_RULE")
            (root / "apps" / "web" / "extra.md").write_text("INCLUDED_WEB_RULE")
            (root / "apps" / "web" / "CLAUDE.md").write_text("WEB_RULE\n@./extra.md")
            (root / "apps" / "web" / "src" / "btn.ts").write_text("export const x = 1;\n")
            (root / "apps" / "web" / "src" / "other.ts").write_text("export const y = 2;\n")

            loaded: set[str] = set()
            out = find_nested_claude_md("apps/web/src/btn.ts", loaded, root)

            self.assertNotIn("ROOT_RULE", out)
            self.assertIn("APPS_RULE", out)
            self.assertIn("WEB_RULE", out)
            self.assertIn("INCLUDED_WEB_RULE", out)
            self.assertLess(out.index("APPS_RULE"), out.index("WEB_RULE"))
            self.assertIn("<system-reminder>\nContents of ", out)
            self.assertEqual(len(loaded), 2)

            # Second read in same subtree deduplicates
            self.assertEqual(find_nested_claude_md("apps/web/src/other.ts", loaded, root), "")

            # Clearing set (after /clear or compact) reloads cleanly
            loaded.clear()
            self.assertIn("WEB_RULE", find_nested_claude_md("apps/web/src/other.ts", loaded, root))

    def test_skips_self_echo_and_marks_loaded(self):
        with tempfile.TemporaryDirectory(prefix="mc-nested-claude-") as tmp:
            root = Path(tmp)
            (root / "pkg" / "sub").mkdir(parents=True)
            (root / "pkg" / "CLAUDE.md").write_text("PKG_RULE")
            (root / "pkg" / "sub" / "CLAUDE.md").write_text("SUB_RULE")
            (root / "pkg" / "sub" / "a.ts").write_text("a")

            loaded: set[str] = set()
            out = find_nested_claude_md("pkg/sub/CLAUDE.md", loaded, root)
            self.assertIn("PKG_RULE", out)
            self.assertNotIn("SUB_RULE", out)
            self.assertEqual(find_nested_claude_md("pkg/sub/a.ts", loaded, root), "")

    def test_ignores_cwd_root_and_outside_files(self):
        with tempfile.TemporaryDirectory(prefix="mc-nested-claude-") as tmp:
            outer = Path(tmp)
            root = outer / "repo"
            root.mkdir()
            (outer / "CLAUDE.md").write_text("OUTER_RULE")
            (outer / "outside.txt").write_text("hi")
            (root / "CLAUDE.md").write_text("ROOT_RULE")
            (root / "README.md").write_text("readme")

            loaded: set[str] = set()
            self.assertEqual(find_nested_claude_md("README.md", loaded, root), "")
            self.assertEqual(find_nested_claude_md(str(outer / "outside.txt"), loaded, root), "")
            self.assertEqual(len(loaded), 0)


if __name__ == "__main__":
    unittest.main()
