import { useEffect, useMemo, useState } from "react";

import "./app.css";
import { resolveApiBaseUrl } from "./config";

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

export function App() {
  const [activeTab, setActiveTab] = useState<Tab>("today");
  const [entries, setEntries] = useState<Entry[]>(demoEntries);
  const [finance, setFinance] = useState<FinanceSummary>(demoFinance);
  const telegramId = "70001";
  const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

  useEffect(() => {
    async function loadData() {
      const [entriesResponse, financeResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/entries?telegramId=${telegramId}`),
        fetch(`${apiBaseUrl}/api/finance/summary?telegramId=${telegramId}`)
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
        <div className="sync-pill">dev user {telegramId}</div>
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
              void markIncome(entry, apiBaseUrl, telegramId, setEntries)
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
              void markIncome(entry, apiBaseUrl, telegramId, setEntries)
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
              void markIncome(entry, apiBaseUrl, telegramId, setEntries)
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
  telegramId: string,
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

  await fetch(`${apiBaseUrl}/api/entries/${entry.id}?telegramId=${telegramId}`, {
    body: JSON.stringify({
      correctionText: "Marked as income in Web App",
      needsConfirmation: false,
      type: "income"
    }),
    headers: {
      "content-type": "application/json"
    },
    method: "PATCH"
  });
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}
