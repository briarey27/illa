# 02 — Настройка WebStorm

## Цель

Сделать WebStorm основной средой разработки, где доступны:

- Codex Agent;
- терминал;
- pnpm scripts;
- Docker/Postgres;
- grepai indexing;
- MCP servers: Context7, grepai, опционально WebStorm MCP server.

## 1. Открыть проект

```text
File | Open | <repo root>
```

WebStorm должен видеть корень, где лежат:

```text
package.json
pnpm-lock.yaml или package-lock.json
AGENTS.md
.codex/config.toml
docs/
```

## 2. Node.js и package manager

```text
Settings | Languages & Frameworks | Node.js
```

Рекомендации:

```text
Node.js: LTS version
Package manager: pnpm
```

Проверка в terminal WebStorm:

```bash
node -v
pnpm -v
```

## 3. Codex в WebStorm

Вариант A — через JetBrains AI Assistant:

```text
1. Установить/обновить JetBrains AI Assistant plugin.
2. Открыть AI Chat.
3. Выбрать Codex в agent/model picker.
4. Выбрать режим Agent, не Full Access по умолчанию.
5. Проверить /status и /mcp.
```

Вариант B — через терминал WebStorm:

```bash
codex
/status
/mcp
```

## 4. Подключить MCP servers в WebStorm

Открой:

```text
Settings | Tools | AI Assistant | Model Context Protocol (MCP)
```

Добавь JSON из:

```text
mcp/webstorm-ai-assistant-mcp.json
```

Для `grepai` поставь Working directory = корень проекта.

После Apply проверь Status column. Если сервер не стартует, открой логи:

```text
Help | Show Log in Finder/Explorer | mcp/
```

## 5. Включить WebStorm MCP Server для внешнего Codex CLI

Это полезно, если Codex CLI запускается в терминале, но должен пользоваться возможностями IDE: inspections, run configurations, project dependencies.

```text
Settings | Tools | MCP Server
Enable MCP Server
Clients Auto-Configuration | Auto-Configure Codex
```

После этого перезапусти Codex CLI и проверь:

```bash
codex
/mcp
```

## 6. Shared run configurations

В пакете есть `.run/*.run.xml`. WebStorm обычно подхватывает их автоматически.

Рекомендуемые run configs:

```text
API Dev          -> pnpm dev
Prisma Studio    -> pnpm prisma:studio
Typecheck        -> pnpm typecheck
Tests            -> pnpm test
GrepAI Watch     -> ./scripts/grepai-index.sh
```

Если проект ещё не создан и scripts отсутствуют, Codex должен добавить их в одном из первых task cards.

## 7. Терминалы

Удобный набор терминалов в WebStorm:

```text
Terminal 1: docker compose up
Terminal 2: pnpm dev
Terminal 3: ./scripts/grepai-index.sh
Terminal 4: codex или ручные команды
```

## 8. Важные ограничения

- Не полагайся на `.aiignore` для секретов. Секреты вообще не должны лежать в репозитории.
- Не используй Agent Full Access без необходимости.
- Для команд установки и деплоя лучше требовать approval.
- Если работаешь в Windows, не запускай Codex через WSL в WebStorm, если интеграция IDE этого не поддерживает в текущей версии.
