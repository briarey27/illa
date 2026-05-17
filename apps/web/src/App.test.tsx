import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { App } from "./App";

describe("App", () => {
  it("renders the MVP shell", () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain("Illa MVP");
    expect(html).toContain("Today");
    expect(html).toContain("Finance");
  });
});
