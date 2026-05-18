# Railway deploy notes

## Services

```text
API service
PostgreSQL
Redis optional
Worker service optional
```

## Build command

```bash
pnpm install --frozen-lockfile && pnpm prisma:generate && pnpm build
```

## Start command API

```bash
pnpm deploy:start
```

## Start command Worker

```bash
pnpm worker:start
```

## Variables

```env
NODE_ENV=production
APP_ENV=production
APP_BASE_URL=https://<api-domain>
PUBLIC_APP_URL=https://<app-domain>
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
OPENAI_API_KEY=
OPENAI_CLASSIFIER_MODEL=gpt-5-nano
OPENAI_TRANSCRIBE_MODEL=gpt-4o-mini-transcribe
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
DEFAULT_TIMEZONE=Europe/Amsterdam
DEFAULT_CURRENCY=EUR
```

## After deploy

```bash
curl https://<api-domain>/health
PUBLIC_APP_URL=https://<api-domain> pnpm telegram:set-webhook
```
