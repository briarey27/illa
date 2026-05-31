import { useEffect, useMemo, useState } from "react";

import "./app.css";
import { resolveApiBaseUrl } from "./config";
import {
  demoEntries,
  demoFinance,
  filterEntriesForTab,
  isReviewEntry,
  resolveDemoReviewEntry,
  reviewTargetOptions,
  tabs,
  type Entry,
  type EntryStatus,
  type FinanceSummary,
  type ReviewTargetType,
  type Tab
} from "./dashboard-data";

type SessionUser = {
  firstName: string | null;
  telegramId: string;
};

type TelegramLoginPayload = Record<string, number | string | undefined>;

type AppProps = {
  initialPath?: string;
};

export function App(props: AppProps) {
  const path = props.initialPath ?? getCurrentPath();

  if (path.startsWith("/app")) {
    if (isDevMockMode()) {
      return (
        <DashboardApp
          mockMode
          sessionUser={{
            firstName: "Slava",
            telegramId: "70001"
          }}
        />
      );
    }

    return <DashboardAuthGate />;
  }

  return <LandingPage />;
}

function LandingPage() {
  return (
    <main className="landing-shell">
      <header className="landing-header">
        <strong>Nuqora</strong>
        <a href="/app">Log in</a>
      </header>

      <section className="landing-hero" aria-label="Nuqora">
        <div className="landing-copy">
          <p className="eyebrow">Telegram-first personal operations</p>
          <h1>Nuqora</h1>
          <p>
            Capture tasks, reminders, expenses, notes, links, ideas and watchlists
            from plain Telegram messages.
          </p>
          <div className="landing-actions">
            <a className="primary-link" href="/app">
              Log in with Telegram
            </a>
            <a className="secondary-link" href="https://t.me/nuqora_bot">
              Open bot
            </a>
          </div>
        </div>

        <div className="landing-preview" aria-label="Structured output preview">
          <div>
            <span>Inbox</span>
            <strong>потратил 12 евро на кофе</strong>
          </div>
          <div>
            <span>Entry</span>
            <strong>expense · 12</strong>
          </div>
          <div>
            <span>Review</span>
            <strong>needs confirmation</strong>
          </div>
        </div>
      </section>
    </main>
  );
}

function DashboardAuthGate() {
  const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<"checking" | "anonymous" | "authenticated">(
    "checking"
  );

  useEffect(() => {
    async function loadSession() {
      const response = await fetch(`${apiBaseUrl}/api/auth/me`, {
        credentials: "include"
      });

      if (!response.ok) {
        setStatus("anonymous");
        return;
      }

      const payload = (await response.json()) as { user: SessionUser };
      setSessionUser(payload.user);
      setStatus("authenticated");
    }

    void loadSession().catch(() => {
      setStatus("anonymous");
    });
  }, [apiBaseUrl]);

  if (status === "checking") {
    return (
      <main className="auth-shell">
        <p className="eyebrow">Nuqora</p>
        <h1>Checking session</h1>
      </main>
    );
  }

  if (!sessionUser) {
    return (
      <LoginPanel
        onAuthenticated={(user) => {
          setSessionUser(user);
          setStatus("authenticated");
        }}
      />
    );
  }

  return <DashboardApp sessionUser={sessionUser} />;
}

function LoginPanel(props: { onAuthenticated: (user: SessionUser) => void }) {
  const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
  const [error, setError] = useState<string | null>(null);
  const { onAuthenticated } = props;

  useEffect(() => {
    const botUsername = import.meta.env.VITE_TELEGRAM_BOT_USERNAME ?? "nuqora_bot";
    const script = document.createElement("script");

    window.onNuqoraTelegramAuth = async (telegramUser: TelegramLoginPayload) => {
      setError(null);
      const response = await fetch(`${apiBaseUrl}/api/auth/telegram`, {
        body: JSON.stringify(telegramUser),
        credentials: "include",
        headers: {
          "content-type": "application/json"
        },
        method: "POST"
      });

      if (response.ok) {
        const payload = (await response.json()) as { user: SessionUser };
        onAuthenticated(payload.user);
        return;
      }

      setError("Telegram login failed");
    };

    script.async = true;
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.dataset.onauth = "onNuqoraTelegramAuth(user)";
    script.dataset.requestAccess = "write";
    script.dataset.size = "large";
    script.dataset.telegramLogin = botUsername;

    const target = document.getElementById("telegram-login-target");
    target?.append(script);

    return () => {
      script.remove();
      delete window.onNuqoraTelegramAuth;
    };
  }, [apiBaseUrl, onAuthenticated]);

  return (
    <main className="auth-shell">
      <a className="back-link" href="/">
        Nuqora
      </a>
      <section className="auth-panel" aria-label="Login">
        <p className="eyebrow">Private beta</p>
        <h1>Dashboard access</h1>
        <p>Use the Telegram account you use with the Nuqora bot.</p>
        <div id="telegram-login-target" className="telegram-login-target" />
        {error && <p className="auth-error">{error}</p>}
        <a className="secondary-link" href="https://t.me/nuqora_bot">
          Open @nuqora_bot
        </a>
      </section>
    </main>
  );
}

export function DashboardApp(props: {
  mockMode?: boolean;
  sessionUser: SessionUser;
}) {
  const [activeTab, setActiveTab] = useState<Tab>("all");
  const [entries, setEntries] = useState<Entry[]>(demoEntries);
  const [finance, setFinance] = useState<FinanceSummary>(demoFinance);
  const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

  useEffect(() => {
    if (props.mockMode) {
      return;
    }

    async function loadData() {
      const [entriesResponse, financeResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/entries`, {
          credentials: "include"
        }),
        fetch(`${apiBaseUrl}/api/finance/summary`, {
          credentials: "include"
        })
      ]);

      if (entriesResponse.ok) {
        const payload = (await entriesResponse.json()) as { entries: Entry[] };
        setEntries(payload.entries);
      }

      if (financeResponse.ok) {
        setFinance((await financeResponse.json()) as FinanceSummary);
      }
    }

    void loadData().catch(() => {
      setEntries(demoEntries);
      setFinance(demoFinance);
    });
  }, [apiBaseUrl, props.mockMode]);

  const visibleEntries = useMemo(
    () => filterEntriesForTab(entries, activeTab),
    [activeTab, entries]
  );
  const activeTabLabel = tabs.find((tab) => tab.id === activeTab)?.label ?? "All";

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Nuqora</p>
          <h1>Inbox, structured</h1>
        </div>
        <div className="app-header-controls">
          <div className="sync-pill">
            {props.mockMode ? "Dev mock · " : ""}
            {props.sessionUser.firstName ?? props.sessionUser.telegramId}
          </div>
          {!props.mockMode && (
            <button
              className="logout-button"
              onClick={() => void logout(apiBaseUrl)}
              type="button"
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      <nav className="tabs" aria-label="Web App sections">
        {tabs.map((tab) => (
          <button
            aria-current={activeTab === tab.id ? "page" : undefined}
            className="tab-button"
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab !== "finance" && (
        <section className="workspace" aria-label="All Entries">
          <SummaryStrip finance={finance} items={visibleEntries.length} />
          <EntryList
            entries={visibleEntries}
            onDelete={(entry) =>
              void deleteEntry(entry, apiBaseUrl, setEntries, props.mockMode)
            }
            onMarkIncome={(entry) =>
              void markIncome(entry, apiBaseUrl, setEntries, props.mockMode)
            }
            onToggleStatus={(entry) =>
              void toggleEntryStatus(entry, apiBaseUrl, setEntries, props.mockMode)
            }
            onResolveReview={(entry, targetType) =>
              void resolveReviewEntry(
                entry,
                targetType,
                apiBaseUrl,
                setEntries,
                props.mockMode
              )
            }
            title={activeTabLabel}
          />
        </section>
      )}

      {activeTab === "finance" && (
        <section className="workspace" aria-label="Finance">
          <FinancePanel finance={finance} />
          <EntryList
            entries={visibleEntries}
            onDelete={(entry) =>
              void deleteEntry(entry, apiBaseUrl, setEntries, props.mockMode)
            }
            onMarkIncome={(entry) =>
              void markIncome(entry, apiBaseUrl, setEntries, props.mockMode)
            }
            onToggleStatus={(entry) =>
              void toggleEntryStatus(entry, apiBaseUrl, setEntries, props.mockMode)
            }
            onResolveReview={(entry, targetType) =>
              void resolveReviewEntry(
                entry,
                targetType,
                apiBaseUrl,
                setEntries,
                props.mockMode
              )
            }
            title="Operations"
          />
        </section>
      )}
    </main>
  );
}

function SummaryStrip(props: { finance: FinanceSummary; items: number }) {
  return (
    <section className="summary-strip" aria-label="Today summary">
      <Metric label="Due and review" value={String(props.items)} />
      <Metric label="Spent" value={props.finance.expense} />
      <Metric label="Net" value={props.finance.net} />
    </section>
  );
}

function FinancePanel(props: { finance: FinanceSummary }) {
  return (
    <section className="finance-grid" aria-label="Monthly finance">
      <Metric label="Income" value={props.finance.income} />
      <Metric label="Expense" value={props.finance.expense} />
      <Metric label="Net" value={props.finance.net} />
    </section>
  );
}

function Metric(props: { label: string; value: string }) {
  return (
    <article className="metric">
      <p>{props.label}</p>
      <strong>{props.value}</strong>
    </article>
  );
}

function EntryList(props: {
  entries: Entry[];
  onDelete?: (entry: Entry) => void;
  onMarkIncome?: (entry: Entry) => void;
  onResolveReview?: (entry: Entry, targetType: ReviewTargetType) => void;
  onToggleStatus?: (entry: Entry) => void;
  title: string;
}) {
  return (
    <section className="entry-section">
      <h2>{props.title}</h2>
      <ul className="entry-list">
        {props.entries.map((entry) => (
          <li className="entry-row" key={entry.id}>
            <div className={`type-dot type-${entry.type}`} />
            {isChecklistEntry(entry) && props.onToggleStatus ? (
              <input
                aria-label={`Mark ${entry.title} as done`}
                checked={entry.status === "done"}
                className="entry-check"
                onChange={() => props.onToggleStatus?.(entry)}
                type="checkbox"
              />
            ) : (
              <span className="entry-check-placeholder" />
            )}
            <div className="entry-main">
              <div className="entry-title-line">
                <h3>{entry.title}</h3>
                {entry.needsConfirmation && <span>Review</span>}
              </div>
              <p>
                {entry.type} · {entry.status}
                {entry.dueAt ? ` · ${formatTime(entry.dueAt)}` : ""}
              </p>
            </div>
            <div className="entry-side">
              {entry.amount && (
                <strong className="entry-amount">
                  {entry.amount}
                </strong>
              )}
              {entry.type === "expense" && props.onMarkIncome && (
                <button
                  className="entry-action"
                  onClick={() => props.onMarkIncome?.(entry)}
                  type="button"
                >
                  Mark income
                </button>
              )}
              {isReviewEntry(entry) && props.onResolveReview && (
                <label className="entry-resolve">
                  <span>Move to</span>
                  <select
                    aria-label={`Move ${entry.title} to rubric`}
                    defaultValue=""
                    onChange={(event) => {
                      const targetType = event.currentTarget
                        .value as ReviewTargetType;

                      if (targetType) {
                        props.onResolveReview?.(entry, targetType);
                      }
                    }}
                  >
                    <option disabled value="">
                      Rubric
                    </option>
                    {reviewTargetOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {props.onDelete && (
                <button
                  aria-label={`Delete ${entry.title}`}
                  className="entry-delete"
                  onClick={() => props.onDelete?.(entry)}
                  type="button"
                >
                  Delete
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function isChecklistEntry(entry: Entry): boolean {
  return (
    entry.type === "shopping_item" ||
    entry.type === "watchlist" ||
    entry.type === "task" ||
    entry.type === "reminder"
  );
}

async function toggleEntryStatus(
  entry: Entry,
  apiBaseUrl: string,
  setEntries: (updater: (entries: Entry[]) => Entry[]) => void,
  mockMode = false
): Promise<void> {
  const nextStatus: EntryStatus = entry.status === "done" ? "open" : "done";
  let previousEntries: Entry[] = [];

  setEntries((entries) => {
    previousEntries = entries;

    return entries.map((item) =>
      item.id === entry.id
        ? {
            ...item,
            status: nextStatus
          }
        : item
    );
  });

  if (mockMode) {
    return;
  }

  try {
    const response = await fetch(`${apiBaseUrl}/api/entries/${entry.id}`, {
      body: JSON.stringify({
        correctionText:
          nextStatus === "done"
            ? "Checked off in Web App"
            : "Reopened in Web App",
        status: nextStatus
      }),
      credentials: "include",
      headers: {
        "content-type": "application/json"
      },
      method: "PATCH"
    });

    if (response.ok) {
      return;
    }

    setEntries(() => previousEntries);
  } catch {
    setEntries(() => previousEntries);
  }
}

async function deleteEntry(
  entry: Entry,
  apiBaseUrl: string,
  setEntries: (updater: (entries: Entry[]) => Entry[]) => void,
  mockMode = false
): Promise<void> {
  let previousEntries: Entry[] = [];

  setEntries((entries) => {
    previousEntries = entries;

    return entries.filter((item) => item.id !== entry.id);
  });

  if (mockMode) {
    return;
  }

  try {
    const response = await fetch(`${apiBaseUrl}/api/entries/${entry.id}`, {
      credentials: "include",
      method: "DELETE"
    });

    if (response.ok) {
      return;
    }

    setEntries(() => previousEntries);
  } catch {
    setEntries(() => previousEntries);
  }
}

async function markIncome(
  entry: Entry,
  apiBaseUrl: string,
  setEntries: (updater: (entries: Entry[]) => Entry[]) => void,
  mockMode = false
): Promise<void> {
  setEntries((entries) =>
    entries.map((item) =>
      item.id === entry.id
        ? {
            ...item,
            needsConfirmation: false,
            type: "income"
          }
        : item
    )
  );

  if (mockMode) {
    return;
  }

  await fetch(`${apiBaseUrl}/api/entries/${entry.id}`, {
    body: JSON.stringify({
      correctionText: "Marked as income in Web App",
      needsConfirmation: false,
      type: "income"
    }),
    credentials: "include",
    headers: {
      "content-type": "application/json"
    },
    method: "PATCH"
  });
}

async function resolveReviewEntry(
  entry: Entry,
  targetType: ReviewTargetType,
  apiBaseUrl: string,
  setEntries: (updater: (entries: Entry[]) => Entry[]) => void,
  mockMode = false
): Promise<void> {
  if (mockMode) {
    setEntries((entries) =>
      entries.map((item) =>
        item.id === entry.id ? resolveDemoReviewEntry(item, targetType) : item
      )
    );
    return;
  }

  const response = await fetch(`${apiBaseUrl}/api/entries/${entry.id}/resolve`, {
    body: JSON.stringify({
      targetType
    }),
    credentials: "include",
    headers: {
      "content-type": "application/json"
    },
    method: "POST"
  });

  if (!response.ok) {
    return;
  }

  const payload = (await response.json()) as { entry: Entry };

  setEntries((entries) =>
    entries.map((item) => (item.id === entry.id ? payload.entry : item))
  );
}

async function logout(apiBaseUrl: string): Promise<void> {
  await fetch(`${apiBaseUrl}/api/auth/logout`, {
    credentials: "include",
    method: "POST"
  });
  window.location.href = "/app";
}

function getCurrentPath(): string {
  return window.location.pathname;
}

function isDevMockMode(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_DEV_MOCKS === "1";
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

declare global {
  interface Window {
    onNuqoraTelegramAuth?: (
      telegramUser: TelegramLoginPayload
    ) => Promise<void>;
  }
}
