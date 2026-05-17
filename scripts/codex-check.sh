#!/usr/bin/env bash
set -euo pipefail

echo "== Codex config quick check =="
if ! command -v codex >/dev/null 2>&1; then
  echo "codex not found"
  exit 1
fi

codex --version || true

echo

echo "Project .codex/config.toml:"
if [ -f .codex/config.toml ]; then
  sed -n '1,220p' .codex/config.toml
else
  echo "No project .codex/config.toml"
fi

echo

echo "User ~/.codex/config.toml exists?"
[ -f "$HOME/.codex/config.toml" ] && echo "yes" || echo "no"

echo

echo "Git status:"
git status --short || true

echo

echo "Untracked files:"
git ls-files --others --exclude-standard || true

echo

echo "To inspect MCP inside Codex, run: codex then /mcp"
