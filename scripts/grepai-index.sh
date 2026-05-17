#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)"

echo "== grepai index bootstrap =="

if ! command -v grepai >/dev/null 2>&1; then
  echo "grepai not found in PATH"
  exit 1
fi

LLAMA_BIN="${OLLAMA_BIN:-}"
if [ -z "$LLAMA_BIN" ]; then
  if command -v ollama >/dev/null 2>&1; then
    LLAMA_BIN="ollama"
  elif command -v illama >/dev/null 2>&1; then
    LLAMA_BIN="illama"
  fi
fi

if [ -n "$LLAMA_BIN" ]; then
  echo "Using local llama runtime: $LLAMA_BIN"
  "$LLAMA_BIN" list >/dev/null 2>&1 || true
  "$LLAMA_BIN" pull nomic-embed-text || true
else
  echo "No ollama/illama binary found. grepai may use another configured embedder."
fi

if [ ! -d ".grepai" ]; then
  echo "Initializing grepai project..."
  grepai init
fi

echo "Starting grepai watch daemon. Keep this process running in a WebStorm terminal."
grepai watch --no-ui
