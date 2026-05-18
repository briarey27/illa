import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../../..");

describe("deploy configuration", () => {
  it("provides a production Dockerfile with healthcheck and migration-aware start command", () => {
    const dockerfile = readFileSync(resolve(repoRoot, "Dockerfile"), "utf8");

    expect(dockerfile).toContain("HEALTHCHECK");
    expect(dockerfile).toContain("pnpm prisma:migrate:deploy");
    expect(dockerfile).toContain("pnpm start");
    expect(dockerfile).toContain("USER node");
  });

  it("exposes root scripts required by deployment providers", () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(repoRoot, "package.json"), "utf8")
    ) as {
      scripts: Record<string, string>;
    };

    expect(packageJson.scripts["deploy:start"]).toBe(
      "pnpm prisma:migrate:deploy && pnpm start"
    );
    expect(packageJson.scripts["telegram:set-webhook"]).toBe(
      "pnpm --filter @illa/api exec tsx src/telegram/set-webhook.ts"
    );
  });
});
