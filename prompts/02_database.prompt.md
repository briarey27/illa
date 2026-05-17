Выполни Task 02 из docs/06_CODEX_TASK_CARDS.md.

Перед работой:

- найди текущие Prisma/DB файлы через grepai;
- используй Context7 для актуальной Prisma документации.

Цель:

Создать Prisma schema и persistence layer для RawMessage, Entry, User, Category, Tag, ReminderDelivery, AiUsage, UserQuota, Correction.

Критично:

- RawMessage != Entry;
- одно RawMessage может создать много Entry;
- Decimal/string для amount;
- dueAt/occurredAt в UTC;
- timezone на User;
- не хранить raw audio.

После изменений:

```bash
pnpm prisma:generate
pnpm typecheck
pnpm test
```
