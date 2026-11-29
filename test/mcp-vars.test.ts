// Unit tests for .mcp.json ${VAR} / ${VAR:-default} expansion and fast spawn-error rejection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expandMcpVars, McpManager } from "../src/mcp.js";

test("expandMcpVars expands ${VAR} and ${VAR:-default}", () => {
  const env = { UV_BIN: "/custom/uv", EMPTY_VAR: "" };
  assert.equal(expandMcpVars("${UV_BIN:-/fallback/uv}", env), "/custom/uv");
  assert.equal(expandMcpVars("${MISSING_VAR:-/fallback/uv}", env), "/fallback/uv");
  assert.equal(expandMcpVars("${EMPTY_VAR:-/fallback/uv}", env), "/fallback/uv");
  assert.equal(expandMcpVars("${MISSING_VAR}/bin", env), "/bin");
  assert.equal(expandMcpVars("${UV_BIN}/run", env), "/custom/uv/run");
});

test("McpManager fails fast (<< 15s timeout) when command ENOENTs", async () => {
  const prevCwd = process.cwd();
  const prevHome = process.env.HOME;
  const dir = mkdtempSync(join(tmpdir(), "mc-mcp-enoent-"));
  try {
    process.env.HOME = dir;
    writeFileSync(
      join(dir, ".mcp.json"),
      JSON.stringify({
        mcpServers: {
          bad: { command: "${NO_SUCH_VAR:-/nonexistent/binary/that/never/exists}" },
        },
      })
    );
    process.chdir(dir);
    const t0 = Date.now();
    const mgr = new McpManager();
    await mgr.loadAndConnect();
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 3000, `must fail fast on ENOENT, took ${elapsed}ms`);
    assert.deepEqual(mgr.getStatus(), []);
  } finally {
    process.chdir(prevCwd);
    if (prevHome !== undefined) process.env.HOME = prevHome;
    rmSync(dir, { recursive: true, force: true });
  }
});
