"""Unit tests for .mcp.json ${VAR} / ${VAR:-default} expansion (Python mirror)."""
import asyncio
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

_PYTHON_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_PYTHON_DIR))

from mini_claude.mcp_client import McpManager, expand_mcp_vars  # noqa: E402


class TestMcpVars(unittest.TestCase):
    def test_expand_mcp_vars(self):
        env = {"UV_BIN": "/custom/uv", "EMPTY_VAR": ""}
        self.assertEqual(expand_mcp_vars("${UV_BIN:-/fallback/uv}", env), "/custom/uv")
        self.assertEqual(expand_mcp_vars("${MISSING_VAR:-/fallback/uv}", env), "/fallback/uv")
        self.assertEqual(expand_mcp_vars("${EMPTY_VAR:-/fallback/uv}", env), "/fallback/uv")
        self.assertEqual(expand_mcp_vars("${MISSING_VAR}/bin", env), "/bin")
        self.assertEqual(expand_mcp_vars("${UV_BIN}/run", env), "/custom/uv/run")

    def test_enoent_fails_fast(self):
        prev_cwd = os.getcwd()
        prev_home = os.environ.get("HOME")
        with tempfile.TemporaryDirectory(prefix="mc-mcp-enoent-") as tmp:
            try:
                os.environ["HOME"] = tmp
                Path(tmp, ".mcp.json").write_text(
                    json.dumps({
                        "mcpServers": {
                            "bad": {"command": "${NO_SUCH_VAR:-/nonexistent/binary/that/never/exists}"}
                        }
                    })
                )
                os.chdir(tmp)
                t0 = time.monotonic()
                mgr = McpManager()
                asyncio.run(mgr.load_and_connect())
                elapsed = time.monotonic() - t0
                self.assertLess(elapsed, 3.0)
                self.assertEqual(mgr.get_status(), [])
            finally:
                os.chdir(prev_cwd)
                if prev_home is not None:
                    os.environ["HOME"] = prev_home


if __name__ == "__main__":
    unittest.main()
