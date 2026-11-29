// Unit tests for lazy nested CLAUDE.md discovery on read_file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findNestedClaudeMd } from "../src/prompt.js";

function withTempTree(fn: (root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), "mc-nested-claude-"));
  try {
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("loads nested CLAUDE.md outer-to-inner, resolves @include, skips cwd root", () => {
  withTempTree((root) => {
    mkdirSync(join(root, "apps", "web", "src"), { recursive: true });
    writeFileSync(join(root, "CLAUDE.md"), "ROOT_RULE");
    writeFileSync(join(root, "apps", "CLAUDE.md"), "APPS_RULE");
    writeFileSync(join(root, "apps", "web", "extra.md"), "INCLUDED_WEB_RULE");
    writeFileSync(join(root, "apps", "web", "CLAUDE.md"), "WEB_RULE\n@./extra.md");
    writeFileSync(join(root, "apps", "web", "src", "btn.ts"), "export const x = 1;\n");

    const loaded = new Set<string>();
    const out = findNestedClaudeMd("apps/web/src/btn.ts", loaded, root);

    assert.ok(!out.includes("ROOT_RULE"), "cwd CLAUDE.md is already in startup reminder");
    assert.ok(out.includes("APPS_RULE"), "outer subdir CLAUDE.md must be loaded");
    assert.ok(out.includes("WEB_RULE"), "inner subdir CLAUDE.md must be loaded");
    assert.ok(out.includes("INCLUDED_WEB_RULE"), "@include inside nested CLAUDE.md must resolve");
    assert.ok(out.indexOf("APPS_RULE") < out.indexOf("WEB_RULE"), "outer CLAUDE.md must precede inner");
    assert.match(out, /<system-reminder>\nContents of .*CLAUDE\.md:/);
    assert.equal(loaded.size, 2);

    // Second read in the same subtree deduplicates cleanly
    writeFileSync(join(root, "apps", "web", "src", "other.ts"), "export const y = 2;\n");
    assert.equal(findNestedClaudeMd("apps/web/src/other.ts", loaded, root), "");

    // Clearing loaded set (e.g. after /clear or compact) allows reloading
    loaded.clear();
    assert.ok(findNestedClaudeMd("apps/web/src/other.ts", loaded, root).includes("WEB_RULE"));
  });
});

test("skips self-echo when reading CLAUDE.md directly and marks it loaded", () => {
  withTempTree((root) => {
    mkdirSync(join(root, "pkg", "sub"), { recursive: true });
    writeFileSync(join(root, "pkg", "CLAUDE.md"), "PKG_RULE");
    writeFileSync(join(root, "pkg", "sub", "CLAUDE.md"), "SUB_RULE");
    writeFileSync(join(root, "pkg", "sub", "a.ts"), "a");

    const loaded = new Set<string>();
    // Reading sub/CLAUDE.md directly should inject parent pkg/CLAUDE.md, NOT echo sub/CLAUDE.md
    const out = findNestedClaudeMd("pkg/sub/CLAUDE.md", loaded, root);
    assert.ok(out.includes("PKG_RULE"));
    assert.ok(!out.includes("SUB_RULE"));
    // Subsequent read in pkg/sub should not re-inject sub/CLAUDE.md since it was explicitly read
    assert.equal(findNestedClaudeMd("pkg/sub/a.ts", loaded, root), "");
  });
});

test("returns empty for files directly in cwd or outside cwd", () => {
  withTempTree((outer) => {
    const root = join(outer, "repo");
    mkdirSync(root, { recursive: true });
    writeFileSync(join(outer, "CLAUDE.md"), "OUTER_RULE");
    writeFileSync(join(outer, "outside.txt"), "hi");
    writeFileSync(join(root, "CLAUDE.md"), "ROOT_RULE");
    writeFileSync(join(root, "README.md"), "readme");

    const loaded = new Set<string>();
    assert.equal(findNestedClaudeMd("README.md", loaded, root), "");
    assert.equal(findNestedClaudeMd(join(outer, "outside.txt"), loaded, root), "");
    assert.equal(loaded.size, 0);
  });
});
