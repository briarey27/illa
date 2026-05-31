import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../../..");

describe("deploy configuration", () => {
  it("provides a production Dockerfile with healthcheck and migration-aware start command", () => {
    const dockerfile = readFileSync(resolve(repoRoot, "Dockerfile"), "utf8");

    expect(dockerfile).toContain("HEALTHCHECK");
    expect(dockerfile).toContain("ARG VITE_GOOGLE_CLIENT_ID");
    expect(dockerfile).toContain(
      "ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID"
    );
    expect(dockerfile).toContain("pnpm prisma:migrate:deploy");
    expect(dockerfile).toContain("pnpm start");
    expect(dockerfile).toContain("USER node");
    expect(dockerfile).not.toContain("pnpm prune --prod");
  });

  it("exposes root scripts required by deployment providers", () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(repoRoot, "package.json"), "utf8")
    ) as {
      dependencies: Record<string, string>;
      scripts: Record<string, string>;
    };

    expect(packageJson.scripts["deploy:start"]).toBe(
      "pnpm prisma:migrate:deploy && pnpm start"
    );
    expect(packageJson.scripts["telegram:set-webhook"]).toBe(
      "pnpm --filter @nuqora/api exec tsx src/telegram/set-webhook.ts"
    );
  });

  it("keeps Prisma CLI available in the runtime image", () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(repoRoot, "package.json"), "utf8")
    ) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(packageJson.dependencies.prisma).toBeDefined();
    expect(packageJson.devDependencies.prisma).toBeUndefined();
  });

  it("defines a VM production compose stack with web, api, worker, and postgres", () => {
    const compose = readFileSync(
      resolve(repoRoot, "docker-compose.prod.yml"),
      "utf8"
    );

    expect(compose).toContain("web:");
    expect(compose).toContain("api:");
    expect(compose).toContain("worker:");
    expect(compose).toContain("postgres:");
    expect(compose).toContain("target: web");
    expect(compose).toContain("target: runner");
    expect(compose).toContain("VITE_GOOGLE_CLIENT_ID: ${VITE_GOOGLE_CLIENT_ID}");
    expect(compose).toContain("pnpm worker:start");
    expect(compose).toContain("80:80");
    expect(compose).toContain("443:443");
  });

  it("routes the production web domain to static assets and API endpoints", () => {
    const caddyfile = readFileSync(resolve(repoRoot, "deploy/Caddyfile"), "utf8");

    expect(caddyfile).toContain("{$NUQORA_SITE_ADDRESS}");
    expect(caddyfile).toContain("handle /api/*");
    expect(caddyfile).toContain("handle /webhooks/telegram");
    expect(caddyfile).toContain("handle /health");
    expect(caddyfile).toContain("root * /srv");
    expect(caddyfile).toContain("try_files {path} /index.html");
    expect(caddyfile).toContain("reverse_proxy api:3000");
    expect(caddyfile).toContain("/webhooks/telegram");
  });

  it("documents required VM production environment variables", () => {
    const envExample = readFileSync(
      resolve(repoRoot, ".env.production.example"),
      "utf8"
    );

    expect(envExample).toContain("NUQORA_SITE_ADDRESS=");
    expect(envExample).toContain("DATABASE_URL=");
    expect(envExample).toContain("POSTGRES_PASSWORD=");
    expect(envExample).toContain("SESSION_SECRET=");
    expect(envExample).toContain("GOOGLE_CLIENT_ID=");
    expect(envExample).toContain("VITE_GOOGLE_CLIENT_ID=");
    expect(envExample).toContain("OPENAI_API_KEY=");
    expect(envExample).toContain("TELEGRAM_BOT_TOKEN=");
    expect(envExample).toContain("TELEGRAM_WEBHOOK_SECRET=");
    expect(envExample).toContain("TELEGRAM_ALLOWED_USER_IDS=");
  });
});
