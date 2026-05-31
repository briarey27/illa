import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App, DashboardApp } from "./App";
import { resolveApiBaseUrl } from "./config";
import {
  demoEntries,
  filterEntriesForTab,
  resolveDemoReviewEntry
} from "./dashboard-data";

describe("App", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders Web App tabs, entries, and finance summary", () => {
    const html = renderToStaticMarkup(
      <DashboardApp
        sessionUser={{
          authIdentities: [
            {
              provider: "telegram",
              providerUserId: "70001"
            }
          ],
          firstName: "Slava",
          id: "user_1",
          telegramId: "70001"
        }}
      />
    );

    expect(html).toContain("All");
    expect(html).toContain("Shopping");
    expect(html).toContain("Watchlist");
    expect(html).toContain("Finance");
    expect(html).toContain("подготовить вопросы к бухгалтеру");
    expect(html).toContain("паспорт у курьера до 18:00");
    expect(html).toContain("еженедельный digest");
    expect(html).toContain("https://platform.openai.com/docs");
    expect(html).toContain("Settings");
    expect(html).toContain("aria-haspopup=\"dialog\"");
    expect(html).not.toContain("Authentication links");
    expect(html).not.toContain("EUR");
    expect(html).toContain("type=\"checkbox\"");
    expect(html).toContain("Delete");
    expect(html).toContain("Move to");
    expect(html).toContain("Expense");
  });

  it("renders auth links inside the settings surface", () => {
    const html = renderToStaticMarkup(
      <DashboardApp
        initialSettingsOpen
        sessionUser={{
          authProvider: "telegram",
          authIdentities: [
            {
              provider: "telegram",
              providerUserId: "70001"
            }
          ],
          firstName: "Slava",
          id: "user_1",
          telegramId: "70001"
        }}
      />
    );

    expect(html).toContain("Authentication links");
    expect(html).toContain("Telegram");
    expect(html).toContain("Connected");
    expect(html).toContain("Google");
    expect(html).toContain("Not connected");
    expect(html).toContain("Current session");
    expect(html).toContain("Telegram sign-in");
  });

  it("renders text and voice intake controls in the Web App", () => {
    const html = renderToStaticMarkup(
      <DashboardApp
        sessionUser={{
          authProvider: "google",
          authIdentities: [
            {
              provider: "google",
              providerUserId: "google_123"
            }
          ],
          firstName: "Slava",
          id: "user_1",
          telegramId: null
        }}
      />
    );

    expect(html).toContain("aria-label=\"Text or voice intake\"");
    expect(html).toContain("placeholder=\"Write anything");
    expect(html).toContain("Send to Nuqora");
    expect(html).toContain("Record");
  });

  it("shows connected Google as unlinkable when another auth identity remains", () => {
    const html = renderToStaticMarkup(
      <DashboardApp
        initialSettingsOpen
        sessionUser={{
          authProvider: "google",
          authIdentities: [
            {
              provider: "telegram",
              providerUserId: "70001"
            },
            {
              provider: "google",
              providerUserId: "google_123"
            }
          ],
          firstName: "Slava",
          id: "user_1",
          telegramId: "70001"
        }}
      />
    );

    expect(html).toContain("Current session");
    expect(html).toContain("Google sign-in");
    expect(html).toContain("Unlink Google");
    expect(html).not.toContain("Unlink Telegram");
  });

  it("shows an enabled Google connection target when Google client id is configured", () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "google-client.apps.googleusercontent.com");

    const html = renderToStaticMarkup(
      <DashboardApp
        initialSettingsOpen
        sessionUser={{
          authIdentities: [
            {
              provider: "telegram",
              providerUserId: "70001"
            }
          ],
          firstName: "Slava",
          id: "user_1",
          telegramId: "70001"
        }}
      />
    );

    expect(html).toContain("google-auth-target");
    expect(html).not.toContain("Google auth unavailable");
  });

  it("uses Review for unknown entries and entries that need confirmation", () => {
    const reviewTitles = filterEntriesForTab(demoEntries, "review").map(
      (entry) => entry.title
    );

    expect(reviewTitles).toContain("уточнить: такси 38");
    expect(reviewTitles).not.toContain("Arrival");
    expect(reviewTitles).not.toContain("статья про embeddings");
  });

  it("resolves the taxi review mock into a finance expense", () => {
    const reviewEntry = demoEntries.find((entry) => entry.id === "demo-review-taxi");

    if (!reviewEntry) {
      throw new Error("expected demo-review-taxi mock entry");
    }

    expect(resolveDemoReviewEntry(reviewEntry, "expense")).toMatchObject({
      amount: "38.00",
      needsConfirmation: false,
      status: "done",
      title: "такси",
      type: "expense"
    });
  });

  it("renders a public landing page at the root route", () => {
    const html = renderToStaticMarkup(<App initialPath="/" />);

    expect(html).toContain("Nuqora");
    expect(html).toContain("Log in with Telegram");
    expect(html).toContain("Open bot");
  });

  it("renders the dashboard with mock data when frontend dev mocks are enabled", () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_DEV_MOCKS", "1");

    const html = renderToStaticMarkup(<App initialPath="/app" />);

    expect(html).toContain("Dev mock");
    expect(html).toContain("Slava");
    expect(html).toContain("молоко");
    expect(html).not.toContain("Checking session");
    expect(html).not.toContain("Dashboard access");
  });

  it("does not bypass auth outside dev mode even when mock flag is set", () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("VITE_DEV_MOCKS", "1");

    const html = renderToStaticMarkup(<App initialPath="/app" />);

    expect(html).toContain("Checking session");
    expect(html).not.toContain("Dev mock");
    expect(html).not.toContain("молоко");
  });

  it("uses same-origin API requests unless a separate API base URL is configured", () => {
    expect(resolveApiBaseUrl(undefined)).toBe("");
    expect(resolveApiBaseUrl("https://api.nuqora.example")).toBe(
      "https://api.nuqora.example"
    );
  });
});
