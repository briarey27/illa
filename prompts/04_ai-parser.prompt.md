Выполни Task 03 из docs/06_CODEX_TASK_CARDS.md.

Перед работой:

- используй Context7 для OpenAI structured output и Zod/JSON Schema;
- проверь существующие contracts через grepai.

Цель:

Создать строгий intake output contract и classifier service.

Добавь fixtures:

1. Расход + напоминание + watchlist в одном сообщении.
2. Только заметка.
3. Неоднозначная запись с needs_confirmation.
4. Исправление категории.

Unit tests не должны вызывать реальный OpenAI API.
