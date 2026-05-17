# MCP configs для Codex и WebStorm

В этой папке лежат примеры подключения:

```text
mcp/codex-user-config.example.toml     # пример ~/.codex/config.toml
mcp/webstorm-ai-assistant-mcp.json     # JSON для WebStorm AI Assistant MCP settings
```

## Codex CLI / Codex project config

Основной проектный конфиг уже лежит здесь:

```text
.codex/config.toml
```

Если Codex не видит project config, добавь MCP servers в пользовательский конфиг:

```bash
mkdir -p ~/.codex
nano ~/.codex/config.toml
```

Скопируй секции `[mcp_servers.context7]` и `[mcp_servers.grepai]` из `mcp/codex-user-config.example.toml`.

Проверка в Codex CLI:

```bash
codex
/mcp
```

## WebStorm AI Assistant

Открой:

```text
Settings | Tools | AI Assistant | Model Context Protocol (MCP)
```

Нажми **Add** и вставь JSON из:

```text
mcp/webstorm-ai-assistant-mcp.json
```

Для `grepai` в диалоге укажи **Working directory** = корень проекта.

Если Context7 использует `CONTEXT7_API_KEY`, убедись, что WebStorm запущен из окружения, где эта переменная доступна, либо добавь её в настройки запуска/системные environment variables.

## WebStorm как MCP server для внешнего Codex CLI

Чтобы Codex CLI мог использовать контекст IDE:

```text
Settings | Tools | MCP Server | Enable MCP Server | Auto-Configure Codex
```

После этого перезапусти Codex CLI и проверь `/mcp`.
