# 09 — QA checklist

## Smoke test локально

```bash
pnpm typecheck
pnpm test
pnpm lint
curl http://localhost:3000/health
```

## Telegram text cases

Перед позитивными production cases проверь, что твой Telegram user id есть в:

```text
TELEGRAM_ALLOWED_USER_IDS
```

Отправить боту:

```text
Потратил 18 евро на обед
```

Ожидается:

```text
expense entry, amount 18, currency EUR, category food/lunch
confirmation message
type не должен быть unknown при доступном OPENAI_API_KEY
```

Отправить:

```text
Завтра в 10 напомни отправить договор
```

Ожидается:

```text
reminder/task, dueAt tomorrow 10:00 user timezone
scheduled delivery
type не должен быть unknown при доступном OPENAI_API_KEY
```

Отправить:

```text
позвонить завтра на работу в 8 утра
```

Ожидается:

```text
reminder/task, title содержит "позвонить на работу"
type не должен быть unknown
```

Отправить:

```text
классный фильм "Ворон" посмотреть
```

Ожидается:

```text
watchlist entry, title "Ворон", category movie
type не должен быть unknown
```

Отправить:

```text
Почитать "100 лет одиночества"
```

Ожидается:

```text
watchlist entry, title "100 лет одиночества", category book
metadata.content_type book, metadata.list_name reading
type не должен быть task
```

Отправить:

```text
Потратил 38 евро на продукты, завтра в 11 позвонить врачу, добавь Arrival посмотреть
```

Ожидается:

```text
3 entries from 1 RawMessage
```

Отправить:

```text
Потратил 5 долларов на кофе
```

Ожидается:

```text
expense entry, amount 5, currency USD
Finance summary остаётся в EUR и не прибавляет USD amount к EUR totals
```

Отправить:

```text
Получил 71000000 рублей приз
```

Ожидается:

```text
income entry, amount 71000000, currency RUB
type не должен быть unknown
```

## Voice cases

```text
voice note до 30 секунд
voice note с расходом и напоминанием
video note / кружок с задачей или расходом
voice note выше лимита
```

Ожидается:

```text
transcript saved
entries created
oversized voice rejected politely
raw audio/video deleted
```

## Web App cases

```text
- open / and see public landing
- open /app without session -> Telegram login screen
- login with Telegram account that is also in TELEGRAM_ALLOWED_USER_IDS
- /app shows Today, All Entries, Finance, Settings
- /api/entries without session cookie returns 401 in production mode
- Sign out clears session and returns to /app login
- Mark income correction works from authenticated dashboard
- Finance summary currency stays EUR after non-EUR entries
```

## Reminder cases

```text
- reminder due in 2 minutes
- delivered only once
- failed send retry
- completed reminder not delivered again
```

## Privacy cases

```text
/delete_me
confirm delete
check DB has no user rows
```

## Quota cases

```text
- user отсутствует в TELEGRAM_ALLOWED_USER_IDS -> получает invite-only ответ, AI/DB не вызываются
- exceed free messages limit
- exceed free voice minutes limit
- long voice note rejected
```

## Production preflight

```text
[ ] .env.production создан из .env.production.example
[ ] SESSION_SECRET задан и не совпадает с example value
[ ] OPENAI_API_KEY задан, OPENAI_CLASSIFIER_MODEL=gpt-5-nano, OPENAI_CLASSIFIER_FALLBACK_MODEL=gpt-5-mini
[ ] TELEGRAM_ALLOWED_USER_IDS содержит только текущих beta-тестеров
[ ] BotFather /setdomain указывает на production domain
[ ] docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build отработал
[ ] healthcheck 200
[ ] migrations applied
[ ] landing opens at production domain /
[ ] dashboard opens at production domain /app only after Telegram login
[ ] webhook points to production
[ ] reminder worker running
[ ] logs redacted
[ ] backups enabled
[ ] error alerts configured
[ ] test user can create expense/task/watchlist
```

## Classifier diagnostics

```text
- если запись стала Needs manual review, проверить logs api на "OpenAI intake classifier diagnostic"
- event=openai_intake_unknown_items означает, что модель вернула валидный unknown
- event=openai_intake_parse_failed означает, что backend откинул output по validation errors
- diagnostics не должны содержать raw private text или raw Telegram id
```
