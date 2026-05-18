export type SetWebhookConfig = {
  publicAppUrl: string;
  secretToken: string;
  telegramBotToken: string;
  dropPendingUpdates?: boolean;
};

export type SetWebhookRequest = {
  url: string;
  body: {
    allowed_updates: ["message"];
    drop_pending_updates: boolean;
    secret_token: string;
    url: string;
  };
};

export function buildSetWebhookRequest(config: SetWebhookConfig): SetWebhookRequest {
  const publicUrl = new URL(config.publicAppUrl);

  if (publicUrl.protocol !== "https:") {
    throw new Error("PUBLIC_APP_URL must be an HTTPS URL");
  }

  publicUrl.pathname = joinUrlPath(publicUrl.pathname, "/webhooks/telegram");
  publicUrl.search = "";
  publicUrl.hash = "";

  return {
    body: {
      allowed_updates: ["message"],
      drop_pending_updates: config.dropPendingUpdates ?? false,
      secret_token: config.secretToken,
      url: publicUrl.toString()
    },
    url: `https://api.telegram.org/bot${config.telegramBotToken}/setWebhook`
  };
}

async function main(): Promise<void> {
  const telegramBotToken = requireEnv("TELEGRAM_BOT_TOKEN");
  const secretToken = requireEnv("TELEGRAM_WEBHOOK_SECRET");
  const publicAppUrl = requireEnv("PUBLIC_APP_URL");
  const request = buildSetWebhookRequest({
    dropPendingUpdates: process.env.TELEGRAM_DROP_PENDING_UPDATES === "true",
    publicAppUrl,
    secretToken,
    telegramBotToken
  });
  const response = await fetch(request.url, {
    body: JSON.stringify(request.body),
    headers: {
      "content-type": "application/json"
    },
    method: "POST"
  });
  const responseBody = (await response.json()) as {
    ok?: boolean;
    description?: string;
  };

  if (!response.ok || responseBody.ok !== true) {
    throw new Error(
      `Telegram setWebhook failed: ${responseBody.description ?? response.statusText}`
    );
  }

  console.info("Telegram webhook configured", {
    url: request.body.url
  });
}

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is required`);
  }

  return value;
}

function joinUrlPath(basePath: string, suffix: string): string {
  const normalizedBasePath = basePath === "/" ? "" : basePath.replace(/\/+$/, "");

  return `${normalizedBasePath}${suffix}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
