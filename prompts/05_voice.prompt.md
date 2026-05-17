Выполни Task 05 из docs/06_CODEX_TASK_CARDS.md.

Перед работой:

- используй Context7 для Telegram file API и OpenAI speech-to-text;
- найди intake pipeline через grepai.

Цель:

Добавить voice intake:

- Telegram voice message;
- download file;
- transcribe;
- сохранить transcript;
- удалить raw audio;
- отправить transcript в общий classifier pipeline;
- quotas/limits на duration и file size.

Tests с mock transcription service.
