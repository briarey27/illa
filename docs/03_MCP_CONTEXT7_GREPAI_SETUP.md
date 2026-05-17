# 03 — Подключение Context7 и grepai + local llama/Ollama

## Зачем это нужно

**Context7** даёт Codex актуальную документацию библиотек и API. Это снижает риск, что Codex напишет код по устаревшей памяти.

**grepai + local llama/Ollama** даёт Codex семантический поиск по локальному коду. Это снижает расход контекста и ускоряет понимание репозитория.

В вопросе указано `grepai+illama`. В этом документе используется нейтральная формулировка `local llama/Ollama runtime`. Если на твоей машине бинарь действительно называется `illama`, замени `ollama` на `illama` в проверочных командах или задай `OLLAMA_BIN=illama`.

## 1. Проверка локальных инструментов

```bash
./scripts/verify-local-tools.sh
```

Ручная проверка:

```bash
codex --version
grepai version || grepai --version
ollama --version || illama --version
node -v
npx -v
```

## 2. Настроить embedding model для grepai

Если используется Ollama:

```bash
ollama pull nomic-embed-text
```

Альтернативы:

```bash
ollama pull mxbai-embed-large
ollama pull bge-m3
```

Для MVP обычно достаточно `nomic-embed-text`.

## 3. Инициализировать grepai в проекте

```bash
cd <repo root>
grepai init
grepai watch --no-ui
```

Или через helper:

```bash
./scripts/grepai-index.sh
```

Проверка:

```bash
grepai status --no-ui
grepai search "telegram webhook handler" --json --compact
```

## 4. Подключить grepai к Codex через MCP

Project-level config уже лежит в:

```text
.codex/config.toml
```

Секция:

```toml
[mcp_servers.grepai]
command = "grepai"
args = ["mcp-serve"]
startup_timeout_sec = 20
tool_timeout_sec = 120
enabled = true
required = false
```

Если Codex не видит project config, добавь эту секцию в:

```text
~/.codex/config.toml
```

Проверка:

```bash
codex
/mcp
```

В списке должен быть `grepai`.

## 5. Подключить Context7 к Codex через MCP

В этом репозитории project-level `.codex/config.toml` оставлен только для `grepai`. `context7` подключается глобально в пользовательском конфиге:

```text
~/.codex/config.toml
```

Рекомендуемая секция:

```toml
[mcp_servers.context7]
type = "http"
url = "https://mcp.context7.com/mcp"

[mcp_servers.context7.http_headers]
CONTEXT7_API_KEY = "..."
```

Не коммить реальные ключи в репозиторий. Если используется shell env вместо HTTP header:

```bash
export CONTEXT7_API_KEY="..."
```

Добавь в shell profile:

```bash
# ~/.zshrc или ~/.bashrc
export CONTEXT7_API_KEY="..."
```

Проверка:

```bash
codex
/mcp
```

В списке должен быть `context7`.

## 6. Подключить MCP в WebStorm AI Assistant

Открой:

```text
Settings | Tools | AI Assistant | Model Context Protocol (MCP)
```

Нажми Add и вставь JSON:

```json
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp"]
    },
    "grepai": {
      "command": "grepai",
      "args": ["mcp-serve"]
    }
  }
}
```

Для `grepai` в поле Working directory укажи корень проекта.

## 7. Fallback, если MCP не работает

Context7 fallback:

```bash
ctx7 library fastify "request validation"
ctx7 docs /fastify/fastify "plugins hooks TypeScript"
```

grepai fallback:

```bash
grepai status --no-ui
grepai search "expense persistence" --json --compact
grepai trace callers "saveEntries" --json --compact
```

В prompt для Codex можно написать:

```text
MCP Context7 сейчас недоступен. Используй CLI fallback ctx7. MCP grepai недоступен. Используй grepai CLI через shell.
```

## 8. Диагностика

### Context7 не стартует

Проверь:

```bash
node -v
npx -v
npx -y @upstash/context7-mcp --help
```

Если нужен API key:

```bash
echo $CONTEXT7_API_KEY
```

### grepai не стартует

Проверь:

```bash
which grepai
grepai mcp-serve --help
grepai status --no-ui
```

Если индекс не готов:

```bash
grepai init
grepai watch --no-ui
```

`grepai status --no-ui` может показывать `Watcher: not running`, даже когда watcher запущен foreground-процессом в Codex/WebStorm terminal. В таком случае проверь, что индекс обновляется через `grepai search ...` или по выводу самого watcher.

### local llama/Ollama не отвечает

Проверь:

```bash
ollama list || illama list
ollama pull nomic-embed-text || illama pull nomic-embed-text
```

На macOS/Windows Ollama часто запускается как приложение. На Linux может требоваться service.

## 9. Правила для Codex

Добавляй в prompts:

```text
Перед изменением кода найди релевантные файлы через grepai. Для библиотечных/API деталей используй Context7. Если MCP недоступен, используй CLI fallback и явно укажи это в ответе.
```
