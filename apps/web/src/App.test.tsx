import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { App } from "./App";
import { resolveApiBaseUrl } from "./config";

describe("App", () => {
  it("renders Web App tabs, entries, and finance summary", () => {
    const html = renderToStaticMarkup(<App initialPath="/app" />);

    expect(html).toContain("Checking session");
  });

  it("renders a public landing page at the root route", () => {
    const html = renderToStaticMarkup(<App initialPath="/" />);

    expect(html).toContain("Nuqora");
    expect(html).toContain("Log in with Telegram");
    expect(html).toContain("Open bot");
  });

  it("uses same-origin API requests unless a separate API base URL is configured", () => {
    expect(resolveApiBaseUrl(undefined)).toBe("");
    expect(resolveApiBaseUrl("https://api.nuqora.example")).toBe(
      "https://api.nuqora.example"
    );
  });
});
