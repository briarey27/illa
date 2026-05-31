# 07 — Архитектура Nuqora MVP

## Главная формула

```text
Telegram = вход и быстрые действия
Backend + Postgres = source of truth
Mini App/Web App = просмотр, таблицы, отчёты, редактирование
AI Parser = преобразование хаоса в строгие сущности
```

## Компоненты

```text
Telegram Bot
  - text intake
  - voice intake
  - confirmation messages
  - reminders
  - quick commands

API Backend
  - webhook endpoint
  - Telegram webhook auth/user resolution
  - Web App session auth
  - intake pipeline
  - entries API
  - finance summary API
  - settings API

AI Services
  - transcription service
  - structured classifier
  - correction interpreter

Database
  - users
  - auth identities
  - workspaces / workspace members
  - raw messages
  - entries
  - categories/tags
  - reminder deliveries
  - AI usage/cost
  - quotas
  - corrections

Worker
  - due reminders
  - retry failed sends
  - daily/weekly digest later

Mini App/Web App
  - Today
  - All Entries
  - Finance
  - Entry Detail
  - Settings
```

## RawMessage vs Entry

Один вход пользователя — это `RawMessage`.

Пример:

```text
Потратил 38 евро на продукты, завтра в 11 позвонить врачу, и добавь Arrival посмотреть.
```

Это один RawMessage, но три Entry:

```text
expense: 38 EUR, category food/groceries
reminder/task: позвонить врачу, dueAt tomorrow 11:00
watchlist: Arrival
```

Это ключевая архитектурная особенность продукта.

## Минимальные сущности

```text
User
- id
- telegramId
- timezone
- defaultCurrency
- language
- plan
- createdAt

AuthIdentity
- id
- userId
- provider: telegram/google/etc.
- providerUserId

Workspace
- id
- type: PERSONAL
- name
- ownerUserId

WorkspaceMember
- workspaceId
- userId
- role: OWNER/MEMBER

RawMessage
- id
- userId
- workspaceId
- createdById
- source: telegram/app
- telegramUpdateId
- telegramMessageId
- inputType: text/voice
- rawText
- transcribedText
- voiceDurationSec
- createdAt

Entry
- id
- userId
- workspaceId
- createdById
- rawMessageId
- type
- title
- description
- status
- occurredAt
- dueAt
- amount
- currency
- categoryId
- confidence
- needsConfirmation
- metadata JSON
- createdAt
- updatedAt

Category
- id
- userId
- workspaceId
- type
- name

Tag / EntryTag

ReminderDelivery
- id
- entryId
- userId
- recipientUserId
- status
- dueAt
- deliveredAt
- telegramMessageId
- error

AiUsage
- userId
- rawMessageId
- provider
- model
- operation: classify/transcribe/correction
- inputTokens
- cachedInputTokens
- outputTokens
- audioSeconds
- estimatedCostUsd

Correction
- userId
- entryId
- rawMessageId
- correctionText
- before JSON
- after JSON
```

## Intake pipeline

```text
Telegram update
  -> validate webhook secret
  -> idempotency check
  -> resolve/create user
  -> ensure telegram AuthIdentity
  -> ensure user's PERSONAL Workspace + OWNER membership
  -> apply per-user rate limit
  -> handle privacy commands like /delete_me before AI
  -> reserve monthly message/voice quota
  -> store RawMessage
  -> if voice: download + transcribe
  -> classify text/transcript via structured output
  -> validate JSON schema
  -> persist Entries
  -> schedule reminders if needed
  -> send confirmation
  -> log usage/cost
```

Текущий Task 04 implementation:

```text
POST /webhooks/telegram
  -> validate x-telegram-bot-api-secret-token
  -> ignore non-text updates with 202
  -> claim idempotency key as in-progress: telegram:{update_id}:{message_id}
  -> classify text through IntakeClassifier interface
  -> persist User + RawMessage + Entries through IntakePersistence interface
  -> send Telegram confirmation message
```

MVP ограничения текущего шага:

```text
- processing is fire-and-forget by default, tests can await it explicitly
- idempotency store is in-memory and claims duplicate updates before async processing
- database unique constraints still protect RawMessage duplicates across process restarts/instances
- classifier uses OpenAI Responses API strict structured output when OPENAI_API_KEY is configured; intake contract schema_version is 1.1
- watchlist is currently the broad MVP bucket for content and places to consume later: books, articles, movies, series, videos, podcasts, restaurants, museums
- item metadata is strict but no longer empty: content_type, list_name, quantity, original_title are preserved through parser normalization and persisted into Entry.metadata
- parser normalizes common safe model drift before fallback: empty nullable strings become null, numeric amount becomes string, tags become string[], metadata is normalized to the declared keys, invalid status becomes null, non-finance amount/currency are ignored, confidence is clamped to 0..1, ISO datetimes with timezone offsets are accepted, and invalid relative date strings become null with needsConfirmation=true
- classifier applies deterministic sanity rules after model output for obvious Russian micro-phrases such as "Почитать \"100 лет одиночества\"", "Посмотреть \"Дюна 2\"", "Купить молоко", simple expenses/incomes, links, and ideas
- if normalized output remains uncertain (confidence < 0.75, unknown, or needs_confirmation=true), configured OpenAI classifier retries once with the fallback model (default gpt-5-mini; disable with OPENAI_CLASSIFIER_FALLBACK_MODEL=off)
- if OpenAI is not configured or still returns invalid output, backend stores manual-review unknown instead of guessing
- classifier emits sanitized diagnostics for parse failures and model-returned unknown items; diagnostics include model, output source, validation errors, item counts/types, and never include raw user text or raw Telegram id
- Prisma Client is loaded lazily and must be generated before DB-backed webhook processing
```

Текущий Task 05 implementation:

```text
POST /webhooks/telegram
  -> accepts Telegram text, voice, and video note messages
  -> voice/video note messages are limited before transcription: 120 seconds and 20 MB
  -> voice transcription is isolated behind VoiceTranscriptionService
  -> default adapter uses Telegram getFile + temporary in-memory download
  -> default adapter transcribes voice OGG and video note MP4 with OpenAI audio.transcriptions
  -> RawMessage stores transcript metadata: inputType=voice, transcribedText, voiceDurationSec
  -> raw audio/video is not persisted; downloaded bytes are discarded after transcription
```

Текущий Web App intake implementation:

```text
POST /api/intake
  -> требует nuqora_session
  -> принимает JSON text input или временный base64 audio blob
  -> для audio: лимит 120 секунд / 20 MB, mimeType должен быть audio/*
  -> audio транскрибируется через OpenAI audio.transcriptions
  -> raw audio не сохраняется; в RawMessage сохраняется transcript metadata
  -> classifier получает тот же текстовый вход, что и Telegram pipeline
  -> persistence создаёт RawMessage(source=app) + Entries
  -> owner берётся из session userId; User.telegramId не обязателен
  -> personal workspace создаётся по userId без создания Telegram AuthIdentity
```

Текущий Task 06 implementation:

```text
Intake persistence
  -> creates ReminderDelivery(status=pending) for reminder entries with dueAt

Reminder worker
  -> polling worker, no Redis/queue yet
  -> finds pending ReminderDelivery rows with dueAt <= now
  -> sends Telegram message: "Напоминание: <entry.title>"
  -> marks delivery sent with deliveredAt and telegramMessageId
  -> marks failed on Telegram/send errors
  -> does not send already sent/failed/cancelled deliveries again
```

Текущий Task 08 implementation:

```text
PATCH /api/entries/:id
  -> production auth uses signed session cookie
  -> dev auth can use telegramId query parameter only when explicitly allowed
  -> updates owned Entry fields: type, status, title, needsConfirmation
  -> writes Correction event with before/after snapshots
  -> returns 404 when entry does not belong to the Telegram user

Mini App
  -> provides quick "Mark income" correction for expense rows
  -> calls PATCH /api/entries/:id and updates local UI optimistically

Telegram correction
  -> detects simple correction phrases before classifier
  -> examples: "нет, это не расход, это доход", "отметь последнее как доход"
  -> applies rule-based patch to recent user entries
  -> writes the same Correction event through the entry correction repository
```

Текущий Task 09 implementation:

```text
Usage quotas
  -> reserves one monthly message per processable Telegram text/voice update
  -> reserves voice seconds before transcription, so quota failures do not call AI
  -> default monthly limits: free 500 messages / 600 voice seconds, pro 10000 messages / 36000 voice seconds
  -> sends clear Telegram messages when message or voice quota is exceeded

AI usage logging
  -> writes AiUsage rows for classify, transcribe, and rule-based correction operations
  -> records provider/model/operation plus optional token/audio/cost fields
  -> OpenAI classifier logs the configured classifier model
  -> current classifier/transcriber adapters do not yet expose exact OpenAI token/cost metadata, so webhook logs null estimated cost and null token counts

Usage summary
  -> dev CLI: pnpm usage:summary <telegramId>
  -> returns current monthly quota counters and AI operation totals
```

Текущий Task 10 implementation:

```text
Security/privacy hardening
  -> /delete_me asks for explicit confirmation before deletion
  -> /delete_me confirm hard-deletes the Telegram user; database cascade removes RawMessage, Entry, ReminderDelivery, AiUsage, Correction, Category, Tag data
  -> Telegram beta allowlist rejects non-invited Telegram user ids before rate limit, quota, AI, transcription, or persistence
  -> Telegram webhook applies a per-user in-memory rate limit before quota, AI, transcription, or persistence work
  -> Fastify logger defaults can redact Telegram webhook secret, auth/cookie headers, private message text/voice payloads, and known secret env names
  -> dev telegramId auth for entries API is disabled when allowDevAuth=false; default is disabled in NODE_ENV=production
  -> Web App auth uses Telegram signed login payload and Secure HttpOnly SameSite=Lax session cookie
```

Текущий public surface:

```text
/                      -> публичный landing
/app                   -> auth-only dashboard route
/api/auth/telegram     -> verifies Telegram Login Widget payload and issues session cookie
/api/auth/me           -> returns current session user
/api/auth/logout       -> clears session cookie
/api/entries           -> production user comes from session cookie
/api/finance/summary   -> production user comes from session cookie
/webhooks/telegram     -> protected by Telegram secret token + beta allowlist
Telegram bot username  -> публичен, но не-allowlisted users не доходят до AI/DB
```

Текущий web auth:

```text
Landing /
  -> public product explanation
  -> "Log in with Telegram"

POST /api/auth/telegram
  -> verify Telegram signed auth payload on backend with bot token
  -> reject stale auth_date older than 24 hours
  -> resolve/create User + AuthIdentity(provider=telegram)
  -> issue Secure HttpOnly SameSite=Lax session cookie

/app
  -> dashboard shell
  -> calls /api/auth/me and authenticated /api/entries without telegramId query
```

Текущий Task 11 implementation:

```text
Deploy preparation
  -> root Dockerfile builds the monorepo, generates Prisma Client, runs production build, applies migrations on container start, and exposes /health as Docker HEALTHCHECK
  -> root deploy:start script runs pnpm prisma:migrate:deploy && pnpm start
  -> telegram:set-webhook script calls Telegram setWebhook with PUBLIC_APP_URL/webhooks/telegram and TELEGRAM_WEBHOOK_SECRET as secret_token
  -> Render/Railway/Fly examples use deploy:start and document required env vars
```

Текущий workspace foundation:

```text
Ownership model
  -> existing personal MVP behavior is preserved
  -> every Telegram user gets one PERSONAL workspace
  -> every personal workspace gets OWNER WorkspaceMember for the user
  -> AuthIdentity stores provider/providerUserId separately from User.telegramId
  -> RawMessage and Entry keep deprecated userId for compatibility
  -> RawMessage.workspaceId and Entry.workspaceId are the new ownership scope
  -> RawMessage.createdById and Entry.createdById record actor/creator
  -> Category is scoped by workspaceId
  -> ReminderDelivery keeps userId for compatibility and adds recipientUserId
  -> reminder worker sends to recipientUserId, not necessarily creator userId

Implemented before MVP deploy
  -> AuthIdentity
  -> Workspace
  -> WorkspaceMember
  -> Entry.workspaceId
  -> Entry.createdById
  -> RawMessage.workspaceId
  -> RawMessage.createdById
  -> Category.workspaceId
  -> ReminderDelivery.recipientUserId

Migration policy
  -> create one PERSONAL workspace per existing User
  -> create OWNER WorkspaceMember for the user
  -> backfill Entry.workspaceId from the user's personal workspace
  -> backfill Entry.createdById from Entry.userId
  -> backfill RawMessage.workspaceId from the user's personal workspace
  -> backfill RawMessage.createdById from RawMessage.userId
  -> backfill Category.workspaceId from the user's personal workspace
  -> backfill ReminderDelivery.recipientUserId from ReminderDelivery.userId
  -> keep old userId fields for one or two releases as compatibility fields
  -> treat workspaceId and createdById as the new source of truth for ownership

Roadmap before shared beta
  -> Invite model
  -> List / ListItem for shared lists
  -> Entry visibility
  -> assignedToId
  -> shared workspace switcher in Mini App

Later roadmap
  -> Calendar / CalendarEvent
  -> Google Calendar integration
  -> Telegram group chat integration
  -> fine-grained permissions
  -> audit log
```

## Workspace model rationale

MVP remains Telegram-first and personal by default. The important structural
change is that the product no longer depends only on `User -> Entries`.
The forward-compatible ownership path is:

```text
User -> WorkspaceMember -> Workspace -> Entries
```

Authentication identity is separate from the user profile:

```text
User -> AuthIdentity
```

This keeps the current single-user Telegram flow unchanged while making these
future scenarios additive instead of architectural rewrites:

```text
multi-auth
family accounts
team workspaces
shared shopping lists
shared calendars
shared tasks and reminders
"Семья"
"Команда"
"Общий список покупок"
"Напомнить всем"
"Назначить задачу Маше"
"Показать семейные расходы за месяц"
```

Do not add enterprise RBAC in the MVP. The current foundation is intentionally
minimal: personal workspace, owner membership, workspace-scoped records, creator
tracking, and reminder recipient tracking.

## Время и timezone

Правило:

```text
dueAt/occurredAt в базе хранить UTC.
Относительные даты парсить в timezone пользователя.
В UI показывать в timezone пользователя.
```

Default timezone:

```text
Europe/Amsterdam
```

## Финансы

Для MVP это не бухгалтерия и не банковский трекер. Это быстрый personal expense capture.

```text
expense/income amount должен быть Decimal/string
currency default из User.defaultCurrency
category может быть AI suggested
user correction запоминается как rule/preference
```

Текущее MVP-ограничение для отчётов:

```text
Finance summary считается только в EUR.
Записи в других валютах сохраняются и показываются в списке Entries со своей валютой.
До появления FX/multi-currency отчётов не-EUR суммы не смешиваются с EUR summary и не меняют валюту всего приложения.
```

## Telegram Bot commands

```text
/start
/help
/today
/expenses
/lists
/settings
/delete_me
```

## Mini App screens

```text
Today
- reminders due today
- tasks today
- latest expenses
- unconfirmed items

All Entries
- filter by type/status/date/category
- search

Finance
- month summary
- categories
- operations table
- CSV export

Entry Detail
- fields
- source message
- edit/delete

Settings
- timezone
- currency
- plan/quota
- delete data
```

## Error strategy

```text
Classifier invalid JSON -> ask user to retry or save as note with needsConfirmation.
Low confidence -> create entry with needsConfirmation=true.
Telegram send failed -> retry worker, then mark failed.
Transcription failed -> tell user and do not create fake entry.
Quota exceeded -> explain limit and show upgrade/wait option.
```

## MVP non-goals

```text
- perfect personal finance app
- bank sync
- native mobile app
- team collaboration
- large knowledge graph
- arbitrary chatbot memory
```
