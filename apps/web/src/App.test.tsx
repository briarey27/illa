import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { App } from "./App";

describe("App", () => {
  it("renders Mini App tabs, entries, and finance summary", () => {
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
});
