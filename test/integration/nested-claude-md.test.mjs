// End-to-end integration test for lazy nested CLAUDE.md loading on read_file,
// across both backends (openai, anthropic) and both runtimes (Node + Python).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, isAbsolute } from "node:path";
import { existsSync } from "node:fs";
import { runRepl, toolResultTexts } from "./harness.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const VENV_PY = join(REPO, ".venv", "bin", "python");
const PY = process.env.INTEG_PYTHON
  ? (isAbsolute(process.env.INTEG_PYTHON) ? process.env.INTEG_PYTHON : join(REPO, process.env.INTEG_PYTHON))
  : (existsSync(VENV_PY) ? VENV_PY : "python3");
const PY_HAS_DEPS = spawnSync(PY, ["-c", "import anthropic, openai"], { stdio: "ignore" }).status === 0;

const SANDBOX_FILES = {
  "CLAUDE.md": "ROOT_STARTUP_RULE\n",
  "sub/CLAUDE.md": "OUTER_SUB_RULE\n",
  "sub/pkg/CLAUDE.md": "INNER_PKG_RULE\n",
  "sub/pkg/a.txt": "alpha\n",
  "sub/pkg/b.txt": "beta\n",
};

const SCRIPT = {
  main: [
    { tool_calls: [{ name: "read_file", arguments: { file_path: "sub/pkg/a.txt" } }] },
    { tool_calls: [{ name: "read_file", arguments: { file_path: "sub/pkg/b.txt" } }] },
    { content: "NESTED_DONE" },
  ],
};

function assertNestedBehavior(servedLog, stdout, code) {
  assert.equal(code, 0, `exit (stdout: ${stdout})`);
  assert.match(stdout, /NESTED_DONE/);
  const results = toolResultTexts(servedLog);
  const firstRead = results.find((t) => t.includes("alpha"));
  const secondRead = results.find((t) => t.includes("beta"));
  assert.ok(firstRead, "first read_file tool_result must contain alpha");
  assert.ok(secondRead, "second read_file tool_result must contain beta");

  // First read injects outer then inner CLAUDE.md wrapped in <system-reminder>, without duplicating root
  assert.ok(firstRead.includes("<system-reminder>"), "first read must wrap nested CLAUDE.md in <system-reminder>");
  assert.ok(firstRead.includes("OUTER_SUB_RULE"), "first read must include outer sub/CLAUDE.md");
  assert.ok(firstRead.includes("INNER_PKG_RULE"), "first read must include inner sub/pkg/CLAUDE.md");
  assert.ok(firstRead.indexOf("OUTER_SUB_RULE") < firstRead.indexOf("INNER_PKG_RULE"), "outer rule must precede inner rule");
  assert.ok(!firstRead.includes("ROOT_STARTUP_RULE"), "root CLAUDE.md must not be duplicated into tool_result");

  // Second read in the same subtree must NOT re-inject already-loaded CLAUDE.md
  assert.ok(!secondRead.includes("OUTER_SUB_RULE"), "second read must deduplicate outer CLAUDE.md");
  assert.ok(!secondRead.includes("INNER_PKG_RULE"), "second read must deduplicate inner CLAUDE.md");
}

for (const backend of ["openai", "anthropic"]) {
  test(`[node/${backend}] read_file lazily injects nested CLAUDE.md once`, async () => {
    const { stdout, code, servedLog } = await runRepl({
      backend,
      sandboxFiles: SANDBOX_FILES,
      stdin: ["read both files"],
      script: SCRIPT,
      timeoutMs: 20000,
    });
    assertNestedBehavior(servedLog, stdout, code);
  });

  test(`[python/${backend}] read_file lazily injects nested CLAUDE.md once`, PY_HAS_DEPS ? {} : { skip: `python (${PY}) lacks anthropic/openai` }, async () => {
    const { stdout, code, servedLog } = await runRepl({
      backend,
      python: true,
      pythonBin: PY,
      sandboxFiles: SANDBOX_FILES,
      stdin: ["read both files"],
      script: SCRIPT,
      timeoutMs: 20000,
    });
    assertNestedBehavior(servedLog, stdout, code);
  });
}
