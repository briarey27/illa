# 05 — Деплой MVP

## Цель

Развернуть production MVP:

```text
Backend API + webhook + reminder worker
Postgres
Redis/queue, если используется
Web App
HTTPS domain
Telegram webhook
```

## Рекомендуемый простой production stack

Для первого запуска:

```text
Backend: Docker container на VM
Worker: отдельный Docker container на той же VM
Database: Postgres container на VM или managed Postgres
Frontend/Web App: статический Vite build через Caddy
Domain: nuqora.com или app.nuqora.com
Telegram webhook: https://nuqora.com/webhooks/telegram
```

## Production env vars

Минимум:

```env
NODE_ENV=production
APP_ENV=production
NUQORA_SITE_ADDRESS=https://nuqora.com
SESSION_SECRET=
APP_BASE_URL=https://nuqora.com
PUBLIC_APP_URL=https://nuqora.com
DATABASE_URL=
OPENAI_API_KEY=
OPENAI_CLASSIFIER_MODEL=gpt-5-nano
OPENAI_CLASSIFIER_FALLBACK_MODEL=gpt-5-mini
OPENAI_CLASSIFIER_FALLBACK_CONFIDENCE_THRESHOLD=0.75
OPENAI_TRANSCRIBE_MODEL=gpt-4o-mini-transcribe
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_ALLOWED_USER_IDS=
DEFAULT_TIMEZONE=Europe/Amsterdam
DEFAULT_CURRENCY=EUR
LOG_LEVEL=info
```

Секреты задаются только в dashboard провайдера, не в git.

Если `OPENAI_API_KEY` задан, Telegram text intake использует OpenAI Responses API
со strict structured output schema из `contracts/intake-output.schema.json`.
Telegram voice/video note intake использует тот же `OPENAI_API_KEY`,
`OPENAI_TRANSCRIBE_MODEL` и `TELEGRAM_BOT_TOKEN`: backend скачивает media-файл
через Telegram `getFile`, транскрибирует его через OpenAI и не сохраняет raw
audio/video на диск или в БД.
Если ключ не задан или model output не проходит валидацию, backend сохраняет
manual-review fallback item вместо падения webhook.
Перед fallback parser принимает безопасные отклонения model output: ISO datetime
с timezone offset, пустые nullable strings, numeric amount, tags/null,
metadata extra fields, confidence вне 0..1 и не-finance amount/currency.
Schema version 1.1 сохраняет strict metadata keys: `content_type`, `list_name`,
`quantity`, `original_title`.
Это снижает ложные `Needs manual review` на production.
После успешного parse classifier применяет deterministic sanity rules для
очевидных русских фраз про чтение/просмотр/прослушивание, покупки,
расходы/доходы, ссылки и идеи. Если результат всё ещё uncertain
(`confidence < 0.75`, `unknown` или `needs_confirmation=true`), classifier
делает один retry на fallback model. Default: `gpt-5-mini`; отключение:
`OPENAI_CLASSIFIER_FALLBACK_MODEL=off`.
OpenAI classifier пишет sanitized diagnostics для parse failures и валидных
unknown items: model, output source, validation errors, item counts/types.
Raw private text и raw Telegram id в эти diagnostics не попадают.

## Deploy checklist

```text
[ ] production env vars заданы
[ ] SESSION_SECRET задан длинным случайным значением
[ ] OPENAI_API_KEY задан, если нужен реальный classifier flow
[ ] DATABASE_URL ведёт в managed Postgres
[x] миграции применяются на deploy через `pnpm deploy:start`
[x] /health отвечает 200 в API и используется как healthcheck
[x] webhook secret проверяется
[x] Telegram beta allowlist доступен через `TELEGRAM_ALLOWED_USER_IDS`
[x] /app закрыт Telegram session auth
[ ] Telegram webhook установлен на production URL
[ ] reminder worker запущен
[x] logs без raw private messages
[x] /delete_me работает
[ ] backup Postgres включён
```

## Вариант VM — Docker Compose + Caddy

Для текущего MVP это основной путь: один домен отдаёт веб-приложение,
проксирует API и принимает Telegram webhook.

Файлы:

```text
docker-compose.prod.yml
deploy/Caddyfile
.env.production.example
```

Порядок на VM:

```bash
git clone <repo-url> nuqora
cd nuqora
cp .env.production.example .env.production
```

Заполни `.env.production`:

```text
NUQORA_SITE_ADDRESS=https://<your-domain>
CADDY_EMAIL=<ops-email>
SESSION_SECRET=<long-random-session-secret>
POSTGRES_PASSWORD=<long-random-password>
DATABASE_URL=postgresql://nuqora:<same-password>@postgres:5432/nuqora?schema=public
OPENAI_API_KEY=<secret>
OPENAI_CLASSIFIER_MODEL=gpt-5-nano
OPENAI_CLASSIFIER_FALLBACK_MODEL=gpt-5-mini
OPENAI_CLASSIFIER_FALLBACK_CONFIDENCE_THRESHOLD=0.75
TELEGRAM_BOT_TOKEN=<secret>
TELEGRAM_WEBHOOK_SECRET=<long-random-secret>
TELEGRAM_ALLOWED_USER_IDS=<your-telegram-id>[,<tester-telegram-id>]
APP_BASE_URL=https://<your-domain>
PUBLIC_APP_URL=https://<your-domain>
```

Сгенерировать `SESSION_SECRET` можно так:

```bash
openssl rand -hex 32
```

В production пустой `TELEGRAM_ALLOWED_USER_IDS` закрывает Telegram intake для
всех пользователей. Для первого beta-теста укажи свой numeric Telegram user id.
Если ты уже писал боту до включения allowlist, его можно посмотреть в БД:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec postgres \
  psql -U nuqora -d nuqora -c 'select "telegramId", "createdAt" from users order by "createdAt" desc limit 10;'
```

После изменения `.env.production` перезапусти API и worker:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build api worker
```

Запуск:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production ps
curl -i https://<your-domain>/health
```

Сервисы:

```text
web
  -> Caddy
  -> HTTPS
  -> serves apps/web/dist
  -> serves public landing on /
  -> serves authenticated Web App shell on /app
  -> proxies /api/*, /webhooks/telegram, /health to api:3000

api
  -> runs pnpm prisma:migrate:deploy && pnpm start
  -> exposes internal port 3000 only to compose network

worker
  -> runs pnpm worker:start
  -> sends due reminder deliveries

postgres
  -> stores production data in nuqora_pg volume
```

После проверки `/health` установи webhook:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec api pnpm telegram:set-webhook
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

## Frontend / Web App деплой

Текущий MVP разворачивает веб-приложение, не Telegram Mini App.
В VM-варианте `web` service собирает `apps/web/dist` и Caddy отдаёт его с
основного домена.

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
https://nuqora.com/
https://nuqora.com/app
https://nuqora.com/api/...
https://nuqora.com/webhooks/telegram
```

## Telegram production setup

Установить webhook:

```bash
pnpm telegram:set-webhook
```

Webhook URL:

```text
https://nuqora.com/webhooks/telegram
```

Обязательно:

```text
- secret token validation
- fast 200 response
- idempotency by telegram update_id/message_id
- no duplicate entries on retry
```

Для Web App login через Telegram Login Widget в BotFather должен быть привязан домен:

```text
/setdomain
@nuqora_bot
nuqora.com
```

Для текущего production-домена используй `nuqora.app`.

## Миграции

Production deploy должен выполнять:

```bash
pnpm prisma:migrate:deploy
```

Не использовать `prisma migrate dev` в production.

## Docker image

Корневой `Dockerfile` собирает production image:

```bash
docker build --target runner -t nuqora-api .
docker build --target web -t nuqora-web .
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
