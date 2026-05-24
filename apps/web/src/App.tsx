import { useEffect, useMemo, useState } from "react";

import "./app.css";
import { resolveApiBaseUrl } from "./config";

type SessionUser = {
  firstName: string | null;
  telegramId: string;
};

type TelegramLoginPayload = Record<string, number | string | undefined>;

type EntryType =
  | "reminder"
  | "task"
  | "expense"
  | "income"
  | "note"
  | "idea"
  | "watchlist"
  | "shopping_item"
  | "link"
  | "unknown";

type EntryStatus = "open" | "done" | "scheduled" | "archived";

type Entry = {
  id: string;
  type: EntryType;
  title: string;
  status: EntryStatus;
  dueAt: string | null;
  amount: string | null;
  currency: string | null;
  needsConfirmation: boolean;
  createdAt: string;
};

type FinanceSummary = {
  currency: string;
  expense: string;
  income: string;
  net: string;
};

type Tab = "today" | "all" | "finance" | "settings";

const tabs: Array<{ id: Tab; label: string }> = [
  { id: "today", label: "Today" },
  { id: "all", label: "All Entries" },
  { id: "finance", label: "Finance" },
  { id: "settings", label: "Settings" }
];

const demoEntries: Entry[] = [
  {
    amount: null,
    createdAt: "2026-05-18T09:00:00.000Z",
    currency: null,
    dueAt: "2026-05-18T12:00:00.000Z",
    id: "demo-reminder",
    needsConfirmation: false,
    status: "scheduled",
    title: "позвонить врачу",
    type: "reminder"
  },
  {
    amount: "38.00",
    createdAt: "2026-05-18T08:30:00.000Z",
    currency: "EUR",
    dueAt: null,
    id: "demo-expense",
    needsConfirmation: false,
    status: "done",
    title: "продукты",
    type: "expense"
  },
  {
    amount: null,
    createdAt: "2026-05-18T08:00:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-watch",
    needsConfirmation: true,
    status: "open",
    title: "Arrival",
    type: "watchlist"
  }
];

const demoFinance: FinanceSummary = {
  currency: "EUR",
  expense: "38.00",
  income: "1200.00",
  net: "1162.00"
};

type AppProps = {
  initialPath?: string;
};

export function App(props: AppProps) {
  const path = props.initialPath ?? getCurrentPath();

  if (path.startsWith("/app")) {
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
            <strong>expense · 12 EUR</strong>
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

function DashboardApp(props: { sessionUser: SessionUser }) {
  const [activeTab, setActiveTab] = useState<Tab>("today");
  const [entries, setEntries] = useState<Entry[]>(demoEntries);
  const [finance, setFinance] = useState<FinanceSummary>(demoFinance);
  const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

  useEffect(() => {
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
  }, [apiBaseUrl]);

  const todayEntries = useMemo(
    () =>
      entries.filter(
        (entry) =>
          entry.type === "reminder" ||
          entry.type === "task" ||
          entry.type === "expense" ||
          entry.needsConfirmation
      ),
    [entries]
  );

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Nuqora</p>
          <h1>Inbox, structured</h1>
        </div>
        <div className="app-header-controls">
          <div className="sync-pill">
            {props.sessionUser.firstName ?? props.sessionUser.telegramId}
          </div>
          <button
            className="logout-button"
            onClick={() => void logout(apiBaseUrl)}
            type="button"
          >
            Sign out
          </button>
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

      {activeTab === "today" && (
        <section className="workspace" aria-label="Today">
          <SummaryStrip finance={finance} items={todayEntries.length} />
          <EntryList
            entries={todayEntries}
            onMarkIncome={(entry) =>
              void markIncome(entry, apiBaseUrl, setEntries)
            }
            title="Today"
          />
        </section>
      )}

      {activeTab === "all" && (
        <section className="workspace" aria-label="All Entries">
          <EntryList
            entries={entries}
            onMarkIncome={(entry) =>
              void markIncome(entry, apiBaseUrl, setEntries)
            }
            title="All Entries"
          />
        </section>
      )}

      {activeTab === "finance" && (
        <section className="workspace" aria-label="Finance">
          <FinancePanel finance={finance} />
          <EntryList
            entries={entries.filter(
              (entry) => entry.type === "expense" || entry.type === "income"
            )}
            onMarkIncome={(entry) =>
              void markIncome(entry, apiBaseUrl, setEntries)
            }
            title="Operations"
          />
        </section>
      )}

      {activeTab === "settings" && (
        <section className="workspace settings-panel" aria-label="Settings">
          <h2>Settings</h2>
          <dl>
            <div>
              <dt>Timezone</dt>
              <dd>Europe/Amsterdam</dd>
            </div>
            <div>
              <dt>Currency</dt>
              <dd>EUR</dd>
            </div>
          </dl>
        </section>
      )}
    </main>
  );
}

function SummaryStrip(props: { finance: FinanceSummary; items: number }) {
  return (
    <section className="summary-strip" aria-label="Today summary">
      <Metric label="Due and review" value={String(props.items)} />
      <Metric label="Spent" value={`${props.finance.expense} ${props.finance.currency}`} />
      <Metric label="Net" value={`${props.finance.net} ${props.finance.currency}`} />
    </section>
  );
}

function FinancePanel(props: { finance: FinanceSummary }) {
  return (
    <section className="finance-grid" aria-label="Monthly finance">
      <Metric label="Income" value={`${props.finance.income} ${props.finance.currency}`} />
      <Metric label="Expense" value={`${props.finance.expense} ${props.finance.currency}`} />
      <Metric label="Net" value={`${props.finance.net} ${props.finance.currency}`} />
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
  onMarkIncome?: (entry: Entry) => void;
  title: string;
}) {
  return (
    <section className="entry-section">
      <h2>{props.title}</h2>
      <div className="entry-list">
        {props.entries.map((entry) => (
          <article className="entry-row" key={entry.id}>
            <div className={`type-dot type-${entry.type}`} />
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
                  {entry.amount} {entry.currency}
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
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

async function markIncome(
  entry: Entry,
  apiBaseUrl: string,
  setEntries: (updater: (entries: Entry[]) => Entry[]) => void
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
