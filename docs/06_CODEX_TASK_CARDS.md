# 06 — Task cards для Codex

Каждую карточку выполнять отдельно. Не объединять несколько больших задач в один prompt.

## Общее правило завершения task card

В конце каждой карточки Codex должен выполнить:

```bash
pnpm typecheck
pnpm test
pnpm lint
git status --short
git ls-files --others --exclude-standard
```

Если появились новые файлы, нужные для задачи, добавь их в git index. Если untracked files остаются намеренно, перечисли их в ответе.

## Task 00 — Проверка репозитория и инструментов

**Цель:** понять текущее состояние репозитория и готовность окружения.

Перед работой:

```text
Прочитай AGENTS.md, README.md, docs/01_CODEX_WORKFLOW.md, docs/03_MCP_CONTEXT7_GREPAI_SETUP.md.
Проверь grepai_index_status или выполни grepai status --no-ui.
Проверь /mcp, если работаешь в Codex UI.
```

Действия:

```bash
./scripts/verify-local-tools.sh
ls -la
find . -maxdepth 2 -type f | sort | head -200
```

Acceptance criteria:

```text
- Codex кратко описал структуру repo.
- Выявил, какие scripts/package files отсутствуют.
- Дал план следующих 3 задач.
- Ничего не изменил без необходимости.
```

Prompt:

```text
Выполни Task 00 из docs/06_CODEX_TASK_CARDS.md. Не меняй код, только проверь окружение, MCP, grepai и структуру репозитория. Верни список найденных проблем и план следующих шагов.
```

---

## Task 01 — Scaffold monorepo/app

**Цель:** создать минимальный TypeScript scaffold, если его ещё нет.

Рекомендуемый layout:

```text
apps/api
apps/web
packages/shared
prisma
contracts
prompts
scripts
```

Если пользователь хочет single app, допустимо:

```text
src/
web/
prisma/
```

Acceptance criteria:

```text
- package.json с pnpm scripts
- tsconfig
- apps/api или src backend entrypoint
- health endpoint
- базовые tests
- pnpm typecheck/test/lint работают
```

Команды проверки:

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm lint
```

Prompt:

```text
Выполни Task 01. Создай минимальный TypeScript scaffold для Nuqora MVP. Используй Fastify для API и React/Next/Vite для web, если repo пустой. Не добавляй лишних фич. Перед выбором актуальных API проверь Context7. После изменений запусти typecheck/test/lint или объясни, почему команда пока недоступна.
```

---

## Task 02 — Prisma schema и database layer

**Цель:** создать модель данных MVP.

Сущности:

```text
User
RawMessage
Entry
Category
Tag
EntryTag
ReminderDelivery
AiUsage
UserQuota
Correction
```

Ключевые правила:

```text
RawMessage != Entry
одно RawMessage может создать много Entry
amount хранить Decimal/string
dueAt/occurredAt хранить UTC
timezone на User
```

Acceptance criteria:

```text
- prisma/schema.prisma создан/обновлён
- migration создана
- Prisma client генерируется
- базовый repository/service для Entry есть
- tests на создание RawMessage -> Entries
```

Prompt:

```text
Выполни Task 02. Перед изменением проверь текущую схему через grepai. Используй Context7 для актуальных Prisma details. Создай Prisma schema для MVP, миграции и минимальный persistence layer. Не храни raw audio. Добавь tests для создания RawMessage и нескольких Entry из одного сообщения.
```

---

## Task 03 — Intake contract и AI parser schema

**Цель:** строгий контракт structured output.

Файлы:

```text
contracts/intake-output.schema.json
src/contracts/intake.schema.ts или packages/shared/src/intake.ts
prompts/intake-classifier.system.md
tests/classifier.fixtures.json
tests/intake-golden.ru.json
```

Типы item:

```text
reminder
task
expense
income
note
idea
watchlist
shopping_item
link
unknown
```

Acceptance criteria:

```text
- JSON Schema валидна
- Zod schema соответствует JSON Schema
- schema_version 1.1 содержит strict metadata: content_type, list_name, quantity, original_title
- fixtures покрывают multi-intent message
- golden-набор покрывает русские бытовые фразы "почитать/посмотреть/послушать/купить/потратил/получил"
- parser service валидирует ответ модели
- invalid output не сохраняется без fallback
```

Prompt:

```text
Выполни Task 03. Создай строгий контракт AI structured output для Nuqora. Используй Context7 для актуального OpenAI structured output подхода и Zod/JSON Schema. Добавь fixtures: текст с расходом+напоминанием+watchlist, только заметка, неоднозначная запись. Не делай реальный OpenAI call в unit tests.
```

---

## Task 04 — Telegram webhook text intake

**Цель:** принимать текстовые сообщения Telegram и создавать записи.

Endpoints:

```text
POST /webhooks/telegram
GET /health
```

Acceptance criteria:

```text
- webhook проверяет secret token
- idempotency по update_id/message_id
- user создаётся/обновляется
- RawMessage сохраняется
- classifier вызывается
- Entry сохраняются
- бот отправляет confirmation message
```

Prompt:

```text
Выполни Task 04. Реализуй Telegram webhook для текстовых сообщений. Перед кодом проверь Telegram Bot API через Context7. Найди существующие routes через grepai. Сделай fast response или чёткий MVP fire-and-forget с TODO queue. Добавь tests на idempotency и secret validation.
```

---

## Task 05 — Voice intake и transcription

**Цель:** принимать voice notes, скачивать файл Telegram, транскрибировать, сохранять transcript.

Acceptance criteria:

```text
- поддержан Telegram voice message
- file duration и size лимитируются
- audio скачивается временно/stream'ом
- OpenAI transcription service изолирован интерфейсом
- raw audio не сохраняется постоянно
- transcript сохраняется в RawMessage
- дальше идёт тот же classifier pipeline
```

Prompt:

```text
Выполни Task 05. Реализуй voice intake. Используй Context7 для Telegram file API и OpenAI speech-to-text. Не сохраняй raw audio по умолчанию. Добавь лимиты duration/file size и tests с mock transcription service.
```

---

## Task 06 — Reminder worker

**Цель:** отправлять напоминания в Telegram в нужное время.

Acceptance criteria:

```text
- worker ищет due reminders
- отправляет Telegram message
- сохраняет deliveredAt/status
- не отправляет повторно
- учитывает timezone при создании dueAt
- есть tests на due/not-due/delivered
```

Prompt:

```text
Выполни Task 06. Реализуй reminder worker для MVP. Если Redis/queue ещё нет, сделай простой polling worker с понятным интерфейсом, чтобы позже заменить. Добавь tests и команды worker:dev/worker:start.
```

---

## Task 07 — Mini App/Web App базовый UI

**Цель:** пользователь видит, где “оказываются” записи.

Экраны MVP:

```text
Today
All Entries
Finance
Entry Detail
Settings
```

Acceptance criteria:

```text
- API endpoints для чтения entries
- UI показывает записи по типам
- Finance summary за месяц
- Entry detail позволяет удалить/изменить статус/категорию
- production session auth через проверенный Telegram Login Widget payload; dev auth только за guard'ом
```

Prompt:

```text
Выполни Task 07. Сделай минимальный Mini App/Web App интерфейс. Перед кодом проверь Telegram Mini Apps и выбранный frontend framework через Context7. Главное — Today, All Entries, Finance, Entry Detail. Не делай сложный дизайн. Добавь API tests и хотя бы smoke tests UI, если стек поддерживает.
```

---

## Task 08 — Corrections UX

**Цель:** пользователь может исправлять ошибки AI одной фразой или через UI.

Acceptance criteria:

```text
- команда/сообщение "нет, это не расход, это доход" обрабатывается
- last entries context ограничен и безопасен
- Correction сохраняется
- category correction влияет на future preference, хотя бы простым rule
- UI edit сохраняет correction metadata
```

Prompt:

```text
Выполни Task 08. Реализуй базовый corrections UX: исправление последней записи в Telegram и редактирование в UI. Сохраняй Correction events. Не строь сложное обучение модели, достаточно user preference rules.
```

---

## Task 09 — Usage, quotas, cost logging

**Цель:** контролировать OpenAI cost и лимиты подписок.

Acceptance criteria:

```text
- AiUsage пишет model/input/output/cached/estimatedCost
- UserQuota считает messages/month и voice seconds/month
- Free/Pro limits в config
- превышение лимита возвращает понятное сообщение
- admin/dev endpoint или script показывает usage summary
```

Prompt:

```text
Выполни Task 09. Добавь usage/cost logging и quotas. Не добавляй платежи пока. Лимитируй voice duration, monthly messages, monthly voice minutes. Добавь tests на quota exceeded.
```

---

## Task 10 — Security/privacy hardening

**Цель:** безопасный MVP перед beta.

Acceptance criteria:

```text
- /delete_me удаляет пользователя и данные
- secrets redaction в logs
- webhook secret validation
- rate limit на webhook/user
- no raw private text in error logs
- privacy checklist пройден
```

Prompt:

```text
Выполни Task 10. Проведи security/privacy hardening для beta. Используй docs/08_SECURITY_PRIVACY.md. Найди логирование через grepai. Добавь /delete_me, redaction, rate limits и tests.
```

---

## Task 11 — Deploy preparation

**Цель:** подготовить production deploy.

Acceptance criteria:

```text
- Dockerfile или provider config
- render.yaml/railway/fly docs обновлены
- migration deploy command
- healthcheck
- telegram:set-webhook script
- deploy checklist в docs актуален
```

Prompt:

```text
Выполни Task 11. Подготовь проект к деплою. Используй docs/05_DEPLOYMENT.md. Добавь production build/start scripts, migration deploy command, healthcheck и set webhook script. Не добавляй реальные секреты. Проверь команды локально насколько возможно.
```
