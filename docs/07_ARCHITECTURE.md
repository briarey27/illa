# 07 — Архитектура Illa MVP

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
  - auth/user resolution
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

RawMessage
- id
- userId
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
- type
- name

Tag / EntryTag

ReminderDelivery
- id
- entryId
- userId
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
  -> idempotency key: telegram:{update_id}:{message_id}
  -> classify text through IntakeClassifier interface
  -> persist User + RawMessage + Entries through IntakePersistence interface
  -> send Telegram confirmation message
```

MVP ограничения текущего шага:

```text
- processing is fire-and-forget by default, tests can await it explicitly
- idempotency store is in-memory; database unique constraints still protect RawMessage duplicates
- classifier implementation is a fallback stub until real OpenAI structured output integration
- Prisma Client is loaded lazily and must be generated before DB-backed webhook processing
```

Текущий Task 05 implementation:

```text
POST /webhooks/telegram
  -> accepts Telegram text and voice messages
  -> voice messages are limited before transcription: 120 seconds and 20 MB
  -> voice transcription is isolated behind VoiceTranscriptionService
  -> MVP tests use mock transcription; real Telegram file download/OpenAI transcription is a later adapter
  -> RawMessage stores transcript metadata: inputType=voice, transcribedText, voiceDurationSec
  -> raw audio is not persisted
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
  -> dev auth by telegramId query parameter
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
  -> current classifier/transcriber adapters do not yet expose exact OpenAI token/cost metadata, so webhook logs null estimated cost and unknown model where needed

Usage summary
  -> dev CLI: pnpm usage:summary <telegramId>
  -> returns current monthly quota counters and AI operation totals
```

Текущий Task 10 implementation:

```text
Security/privacy hardening
  -> /delete_me asks for explicit confirmation before deletion
  -> /delete_me confirm hard-deletes the Telegram user; database cascade removes RawMessage, Entry, ReminderDelivery, AiUsage, Correction, Category, Tag data
  -> Telegram webhook applies a per-user in-memory rate limit before quota, AI, transcription, or persistence work
  -> Fastify logger defaults can redact Telegram webhook secret, auth/cookie headers, private message text/voice payloads, and known secret env names
  -> dev telegramId auth for entries API is disabled when allowDevAuth=false; default is disabled in NODE_ENV=production
```

Текущий Task 11 implementation:

```text
Deploy preparation
  -> root Dockerfile builds the monorepo, generates Prisma Client, runs production build, applies migrations on container start, and exposes /health as Docker HEALTHCHECK
  -> root deploy:start script runs pnpm prisma:migrate:deploy && pnpm start
  -> telegram:set-webhook script calls Telegram setWebhook with PUBLIC_APP_URL/webhooks/telegram and TELEGRAM_WEBHOOK_SECRET as secret_token
  -> Render/Railway/Fly examples use deploy:start and document required env vars
```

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
