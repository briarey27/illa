import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { App } from "./App";
import { resolveApiBaseUrl } from "./config";

describe("App", () => {
  it("renders Web App tabs, entries, and finance summary", () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain("Today");
    expect(html).toContain("All Entries");
    expect(html).toContain("Today");
    expect(html).toContain("Finance");
    expect(html).toContain("позвонить врачу");
    expect(html).toContain("продукты");
    expect(html).toContain("Mark income");
    expect(html).toContain("Net");
  });

  it("uses same-origin API requests unless a separate API base URL is configured", () => {
    expect(resolveApiBaseUrl(undefined)).toBe("");
    expect(resolveApiBaseUrl("https://api.nuqora.example")).toBe(
      "https://api.nuqora.example"
    );
  });
});
