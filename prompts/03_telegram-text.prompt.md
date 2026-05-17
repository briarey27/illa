Выполни Task 04 из docs/06_CODEX_TASK_CARDS.md.

Перед работой:

- используй Context7 для Telegram Bot API webhook и sendMessage;
- найди текущие backend routes через grepai.

Цель:

Реализовать Telegram webhook для текстовых сообщений.

Acceptance criteria:

- secret token validation;
- idempotency по update_id/message_id;
- User + RawMessage persistence;
- classifier call через интерфейс;
- Entry persistence;
- confirmation message;
- tests.

Не реализуй voice intake в этой задаче.
