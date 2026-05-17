#!/usr/bin/env bash
set -euo pipefail

missing=0

check() {
  local name="$1"
  local cmd="$2"
  if command -v "$cmd" >/dev/null 2>&1; then
    echo "✅ $name: $($cmd --version 2>/dev/null | head -n 1 || echo installed)"
  else
    echo "❌ $name: command '$cmd' not found"
    missing=1
  fi
}

check_any() {
  local name="$1"
  shift
  for cmd in "$@"; do
    if command -v "$cmd" >/dev/null 2>&1; then
      echo "✅ $name: using '$cmd'"
      "$cmd" --version 2>/dev/null | head -n 1 || true
      return 0
    fi
  done
  echo "❌ $name: none found: $*"
  missing=1
}

echo "== Core tools =="
check "git" git
check "node" node
check "pnpm" pnpm
check "docker" docker
check "codex" codex

echo

echo "== MCP / AI helper tools =="
check "grepai" grepai
check_any "local llama/Ollama runtime" ollama illama
check_any "Context7 CLI or npx" ctx7 npx

echo

echo "== Optional tunnel tools =="
if command -v ngrok >/dev/null 2>&1; then echo "✅ ngrok"; else echo "⚪ ngrok not found"; fi
if command -v cloudflared >/dev/null 2>&1; then echo "✅ cloudflared"; else echo "⚪ cloudflared not found"; fi

echo

echo "== Env hints =="
[ -n "${OPENAI_API_KEY:-}" ] && echo "✅ OPENAI_API_KEY set" || echo "⚪ OPENAI_API_KEY not set in current shell"
[ -n "${TELEGRAM_BOT_TOKEN:-}" ] && echo "✅ TELEGRAM_BOT_TOKEN set" || echo "⚪ TELEGRAM_BOT_TOKEN not set in current shell"
[ -n "${CONTEXT7_API_KEY:-}" ] && echo "✅ CONTEXT7_API_KEY set" || echo "⚪ CONTEXT7_API_KEY not set; Context7 may still work with lower limits"

echo

echo "== grepai quick status =="
if command -v grepai >/dev/null 2>&1; then
  grepai status --no-ui 2>/dev/null || echo "⚪ grepai status failed; run: grepai init && grepai watch --no-ui"
fi

if [ "$missing" -eq 1 ]; then
  echo
  echo "Some required tools are missing. Install them before running Codex tasks."
  exit 1
fi

echo

echo "All required tools are present."
