# 05 — Деплой MVP

## Цель

Развернуть production MVP:

```text
Backend API + webhook + reminder worker
Postgres
Redis/queue, если используется
Mini App/Web App
HTTPS domain
Telegram webhook
```

## Рекомендуемый простой production stack

Для первого запуска:

```text
Backend: Render / Railway / Fly.io
Database: managed Postgres
Queue/cache: managed Redis или встроенный cron без Redis на самом первом этапе
Frontend/Mini App: Vercel / Render static / тот же backend
Domain: app.yourdomain.com
Telegram webhook: https://api.yourdomain.com/webhooks/telegram
```

## Production env vars

Минимум:

```env
NODE_ENV=production
APP_ENV=production
APP_BASE_URL=https://api.yourdomain.com
PUBLIC_APP_URL=https://app.yourdomain.com
DATABASE_URL=
REDIS_URL=
OPENAI_API_KEY=
OPENAI_CLASSIFIER_MODEL=gpt-5-nano
OPENAI_TRANSCRIBE_MODEL=gpt-4o-mini-transcribe
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
DEFAULT_TIMEZONE=Europe/Amsterdam
DEFAULT_CURRENCY=EUR
LOG_LEVEL=info
```

Секреты задаются только в dashboard провайдера, не в git.

## Deploy checklist

```text
[ ] production env vars заданы
[ ] DATABASE_URL ведёт в managed Postgres
[x] миграции применяются на deploy через `pnpm deploy:start`
[x] /health отвечает 200 в API и используется как healthcheck
[x] webhook secret проверяется
[ ] Telegram webhook установлен на production URL
[ ] reminder worker запущен
[x] logs без raw private messages
[x] /delete_me работает
[ ] backup Postgres включён
```

## Вариант A — Render

Файл `deploy/render.yaml` содержит пример Blueprint.

Порядок:

```text
1. Создать PostgreSQL в Render.
2. Создать Web Service из GitHub repo.
3. Указать build command: pnpm install --frozen-lockfile && pnpm prisma:generate && pnpm build
4. Указать start command: pnpm deploy:start
5. Создать Background Worker для reminders, если worker отдельный.
6. Задать env vars.
7. Проверить /health.
8. Установить Telegram webhook.
```

Команда webhook:

```bash
PUBLIC_APP_URL=https://api.yourdomain.com pnpm telegram:set-webhook
```

## Вариант B — Railway

Порядок:

```text
1. New Project -> Deploy from GitHub.
2. Add PostgreSQL.
3. Add Redis, если queue включена.
4. Variables: вставить env vars.
5. Build command: pnpm install --frozen-lockfile && pnpm prisma:generate && pnpm build
6. Start command: pnpm deploy:start
7. Добавить отдельный service для worker или process command.
8. Проверить public domain.
9. Установить Telegram webhook.
```

## Вариант C — Fly.io

Порядок:

```bash
fly launch
fly postgres create
fly postgres attach <postgres-app>
fly secrets set OPENAI_API_KEY=... TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=...
fly deploy
```

Если worker отдельный, добавь process group в `fly.toml`.

## Frontend / Mini App деплой

Если frontend отдельный:

```text
Vercel project
Framework: Next.js или Vite
Env: NEXT_PUBLIC_API_BASE_URL / VITE_API_BASE_URL
Domain: app.yourdomain.com
```

Если frontend отдаётся backend'ом:

```text
build frontend
copy dist into backend public
serve /app
```

Для MVP проще один домен:

```text
https://app.yourdomain.com/api/...
https://app.yourdomain.com/webhooks/telegram
https://app.yourdomain.com/app
```

## Telegram production setup

Установить webhook:

```bash
pnpm telegram:set-webhook
```

Webhook URL:

```text
https://api.yourdomain.com/webhooks/telegram
```

Обязательно:

```text
- secret token validation
- fast 200 response
- idempotency by telegram update_id/message_id
- no duplicate entries on retry
```

## Миграции

Production deploy должен выполнять:

```bash
pnpm prisma:migrate:deploy
```

Не использовать `prisma migrate dev` в production.

## Docker image

Корневой `Dockerfile` собирает production image:

```bash
docker build -t nuqora-api .
docker run --rm -p 3000:3000 --env-file .env nuqora-api
```

Контейнер:

```text
- устанавливает зависимости через pnpm lockfile
- генерирует Prisma Client
- выполняет production build
- сохраняет workspace package links для monorepo runtime
- запускается не от root пользователя
- перед стартом API применяет pnpm prisma:migrate:deploy
- проверяет /health через Docker HEALTHCHECK
```

## Telegram webhook script

Скрипт:

```bash
PUBLIC_APP_URL=https://api.yourdomain.com pnpm telegram:set-webhook
```

Использует:

```text
TELEGRAM_BOT_TOKEN
TELEGRAM_WEBHOOK_SECRET
PUBLIC_APP_URL
```

И отправляет Telegram `setWebhook` с:

```text
url = PUBLIC_APP_URL + /webhooks/telegram
secret_token = TELEGRAM_WEBHOOK_SECRET
allowed_updates = ["message"]
```

## Rollback

Минимальный rollback plan:

```text
1. Вернуть предыдущий deploy/release.
2. Не откатывать миграцию автоматически, если она разрушительная.
3. Для breaking migrations использовать expand-contract strategy.
4. Telegram webhook можно временно снять или перевести на maintenance endpoint.
```

## Observability

Минимум:

```text
- structured logs
- request id
- user id hash, не raw telegram id в публичных логах
- AI token/cost usage
- webhook latency
- classifier error rate
- reminder delivery error rate
```

## Cost guardrails

В production обязательно лимитировать:

```text
- max voice duration per message
- monthly voice minutes
- monthly processed messages
- max transcription file size
- retry count
- OpenAI model fallback rules
```
