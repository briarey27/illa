# 08 — Security & Privacy

## Принцип

Пользователь будет отправлять личные идеи, расходы, планы и голосовые. Поэтому MVP должен быть приватным по умолчанию.

## Что нельзя логировать

```text
- raw private message text
- full transcript
- OpenAI API key
- Telegram bot token
- DATABASE_URL
- Telegram webhook secret
- raw audio file path with user ids
- payment/provider secrets
```

В debug можно логировать только redacted/sampled data локально.

## Что можно логировать

```text
- request id
- user id hash
- message type
- entity count
- classifier success/failure
- latency
- model name
- token usage
- estimated cost
- Telegram API error code без private text
```

## Raw audio

Правило MVP:

```text
Не сохранять raw audio постоянно.
Скачать временно или stream'ом.
Удалить после transcription.
Сохранять только transcript + metadata.
```

Если позже понадобится audio history, это должна быть отдельная настройка opt-in.

## Delete user data

Команда:

```text
/delete_me
```

Поведение:

```text
1. Спросить подтверждение.
2. Удалить RawMessage, Entry, ReminderDelivery, AiUsage, Corrections, Categories/Tags, User.
3. Отменить pending reminders.
4. Отправить финальное подтверждение.
```

## Webhook security

```text
- использовать Telegram secret token header
- проверять token на каждом webhook request
- idempotency по update_id/message_id
- rate limit per IP/user
- быстро отвечать 200 после постановки в обработку
```

## Web App auth

Для production:

```text
- валидировать Telegram Login Widget payload на backend
- проверять hash через TELEGRAM_BOT_TOKEN
- отклонять auth_date старше 24 часов
- не доверять user id с frontend
- session cookie выдавать только после успешной проверки Telegram payload
- cookie: HttpOnly, Secure, SameSite=Lax
- подписывать session через SESSION_SECRET
```

Для dev можно временно иметь dev auth, но с явным guard:

```text
NODE_ENV !== production
```

## OpenAI data minimization

В classifier отправлять только:

```text
- текст сообщения/transcript
- timezone
- default currency
- короткие user preferences
- current date/time
```

Не отправлять всю историю пользователя.

## Cost abuse protection

```text
- beta Telegram allowlist before rate limit/quota/AI/DB
- max voice duration per message
- max file size
- monthly voice minutes
- monthly messages
- retry limits
- per-user rate limit
```

## Secrets

```text
.env не коммитить
.env.example без реальных значений
production secrets только в provider dashboard
```

## Beta checklist

```text
[x] /delete_me работает
[x] webhook secret validation включён
[x] Telegram beta allowlist включается через TELEGRAM_ALLOWED_USER_IDS
[x] production Web App dashboard закрыт session auth
[ ] raw audio не сохраняется
[x] logs redacted
[x] rate limits есть
[x] quotas есть
[ ] backups Postgres включены
[ ] privacy text на лендинге/боте есть
```
