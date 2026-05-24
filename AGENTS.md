# AGENTS.md — инструкции для Codex

## Контекст продукта

Проект: **Nuqora MVP**.

Пользователь отправляет любое текстовое или голосовое сообщение в Telegram. Система сама извлекает намерения и раскладывает их в строгие сущности: задачи, напоминания, расходы, доходы, идеи, заметки, списки “посмотреть/почитать/купить”, ссылки.

Главная продуктовая ценность: **минимально простой вход, максимально структурированный выход**.

## Обязательные документы перед работой

Перед существенными изменениями прочитай:

1. `docs/01_CODEX_WORKFLOW.md`
2. `docs/03_MCP_CONTEXT7_GREPAI_SETUP.md`
3. `docs/04_LOCAL_DEVELOPMENT.md`
4. `docs/06_CODEX_TASK_CARDS.md`
5. `docs/07_ARCHITECTURE.md`
6. `contracts/intake-output.schema.json`
7. `prompts/intake-classifier.system.md`

Если файла пока нет в репозитории, создай его по task card, но не выдумывай несовместимую архитектуру.

## Как использовать Context7

Используй Context7 каждый раз, когда задача зависит от актуального API или документации библиотеки:

- OpenAI Responses API / Structured Outputs / Speech-to-Text;
- Telegram Bot API / Telegram Mini Apps;
- Fastify;
- Prisma;
- Next.js / React;
- Zod;
- Docker / deploy provider SDK/CLI.

Правило: **не пиши код по памяти, если API мог измениться**. Сначала запроси документацию через Context7 MCP. Если MCP недоступен, явно сообщи пользователю и используй локальную документацию/официальные ссылки.

## Как использовать grepai + local llama/Ollama

Для поиска по коду сначала используй grepai, а не грубый `grep`, когда вопрос смысловой:

- “где обрабатываются входящие сообщения?”
- “где сохраняются записи?”
- “что вызывает classifier?”
- “где логика напоминаний?”

Если MCP grepai доступен, используй инструменты:

- `grepai_search`
- `grepai_trace_callers`
- `grepai_trace_callees`
- `grepai_index_status`

Если MCP недоступен, fallback через shell:

```bash
grepai status --no-ui
grepai search "telegram webhook intake" --json --compact
grepai trace callers "classifyMessage" --json --compact
```

Перед крупным изменением существующей функции найди её callers/callees через grepai.

## Технические правила

- Язык: TypeScript.
- Backend MVP: Fastify + Prisma + Postgres.
- Frontend MVP: Telegram Mini App/Web App на React/Next.js или Vite React. Если репозиторий уже выбран, не меняй стек без причины.
- AI: OpenAI transcription для voice notes и structured output для классификации.
- Telegram: webhook в production, long polling допустим только для временного локального debug.
- Входящие Telegram webhook должны отвечать быстро; тяжёлую обработку выноси в async pipeline/queue.
- Все AI-ответы валидируй через Zod/JSON Schema.
- Никогда не сохраняй raw audio по умолчанию. Сохраняй transcript и metadata.
- Не логируй OpenAI API key, Telegram token, DATABASE_URL, raw private messages.
- Не меняй схему Prisma без миграции.
- Для денежных сумм используй Decimal/строку, не float.
- Для дат всегда учитывай timezone пользователя. По умолчанию: `Europe/Amsterdam`.
- Сохраняй `confidence` и `needs_confirmation` для каждого извлечённого item.
- Все пользовательские исправления должны быть проще ручного ввода.

## Privacy и безопасность

- Не добавляй внешние аналитические SDK в MVP без явного согласования.
- Минимизируй хранение персональных данных.
- Добавь `/delete_me` и hard delete пользовательских данных.
- Для логов используй redaction.
- Секреты только через env vars; не коммить `.env`.

## Стиль разработки

- Делай маленькие PR-sized изменения.
- После изменения кода запускай:

```bash
pnpm typecheck
pnpm test
pnpm lint
```

Если команды пока не существуют, создай минимальные scripts в `package.json`.

В конце каждой задачи проверяй git-состояние:

```bash
git status --short
git diff --stat
git ls-files --others --exclude-standard
```

Все созданные файлы, которые должны попасть в PR, добавляй в git index. Если остаются untracked files, явно укажи, почему они не добавлены.

При добавлении endpoint обновляй `openapi.yaml` или соответствующий API contract.

При добавлении нового типа сущности обновляй:

```text
contracts/intake-output.schema.json
src/contracts/intake.schema.ts
docs/07_ARCHITECTURE.md
tests/classifier.fixtures.json
```

## Что не делать в MVP

- Не строить нативное мобильное приложение.
- Не добавлять банковские API.
- Не добавлять сложную web-auth до базовой валидации Telegram-first сценария.
- Не строить сложный knowledge graph.
- Не усложнять категории до появления correction data.
- Не использовать OpenAI web search для каждого фильма/книги/товара по умолчанию.

## Формат ответа Codex после выполнения задачи

Пиши кратко на русском:

```text
1. Что изменено.
2. Какие файлы затронуты.
3. Как проверить.
4. Риски/что осталось.
```
