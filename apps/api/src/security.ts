export function createRedactedLoggerOptions(): {
  redact: {
    paths: string[];
    censor: string;
  };
} {
  return {
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers[\"x-telegram-bot-api-secret-token\"]",
        "req.body.message.text",
        "req.body.message.voice",
        "body.message.text",
        "body.message.voice",
        "TELEGRAM_BOT_TOKEN",
        "TELEGRAM_WEBHOOK_SECRET",
        "OPENAI_API_KEY",
        "DATABASE_URL"
      ],
      censor: "[Redacted]"
    }
  };
}
