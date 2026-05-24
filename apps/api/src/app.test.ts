import { describe, expect, it } from "vitest";

import { buildApp } from "./app.js";

describe("GET /health", () => {
  it("returns service health", async () => {
    const app = buildApp();

    const response = await app.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      service: "nuqora-api",
      status: "ok"
    });

    await app.close();
  });
});
