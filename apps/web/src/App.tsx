import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode
} from "react";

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
  authProvider?: string | null;
  authIdentities: AuthIdentitySummary[];
  firstName: string | null;
  id: string;
  telegramId: string | null;
};

type AuthIdentitySummary = {
  provider: string;
  providerUserId: string;
};

type TelegramLoginPayload = Record<string, number | string | undefined>;

type AuthSessionPayload = {
  authIdentities?: AuthIdentitySummary[];
  user: Omit<SessionUser, "authIdentities">;
};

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
            authIdentities: [
              {
                provider: "telegram",
                providerUserId: "70001"
              }
            ],
            authProvider: "telegram",
            firstName: "Slava",
            id: "user_demo",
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

      const payload = (await response.json()) as AuthSessionPayload;
      setSessionUser(createSessionUser(payload));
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
        const payload = (await response.json()) as AuthSessionPayload;
        onAuthenticated(createSessionUser(payload));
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
        {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
          <GoogleAuthTarget
            apiBaseUrl={apiBaseUrl}
            clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}
            onAuthenticated={onAuthenticated}
          />
        )}
        {error && <p className="auth-error">{error}</p>}
        <a className="secondary-link" href="https://t.me/nuqora_bot">
          Open @nuqora_bot
        </a>
      </section>
    </main>
  );
}

export function DashboardApp(props: {
  initialSettingsOpen?: boolean;
  mockMode?: boolean;
  sessionUser: SessionUser;
}) {
  const [activeTab, setActiveTab] = useState<Tab>("all");
  const [entries, setEntries] = useState<Entry[]>(demoEntries);
  const [finance, setFinance] = useState<FinanceSummary>(demoFinance);
  const [sessionUser, setSessionUser] = useState(props.sessionUser);
  const [isSettingsOpen, setIsSettingsOpen] = useState(
    Boolean(props.initialSettingsOpen)
  );
  const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

  const applyDashboardData = useCallback(
    (payload: { entries?: Entry[]; finance?: FinanceSummary }) => {
      if (payload.entries) {
        setEntries(payload.entries);
      }

      if (payload.finance) {
        setFinance(payload.finance);
      }
    },
    []
  );

  useEffect(() => {
    if (props.mockMode) {
      return;
    }

    let cancelled = false;

    void fetchDashboardData(apiBaseUrl)
      .then((payload) => {
        if (!cancelled) {
          applyDashboardData(payload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEntries(demoEntries);
          setFinance(demoFinance);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, applyDashboardData, props.mockMode]);

  const handleIntakeCreated = useCallback(
    (createdEntries?: Entry[]) => {
      if (props.mockMode && createdEntries?.length) {
        setEntries((currentEntries) => [...createdEntries, ...currentEntries]);
        return;
      }

      void fetchDashboardData(apiBaseUrl)
        .then(applyDashboardData)
        .catch(() => undefined);
    },
    [apiBaseUrl, applyDashboardData, props.mockMode]
  );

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
            {getUserDisplayName(sessionUser)}
          </div>
          <button
            aria-expanded={isSettingsOpen}
            aria-haspopup="dialog"
            className="settings-button"
            onClick={() => setIsSettingsOpen(true)}
            type="button"
          >
            Settings
          </button>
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
      <SettingsOverlay
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSessionUserChanged={setSessionUser}
        sessionUser={sessionUser}
      />

      <IntakeComposer
        apiBaseUrl={apiBaseUrl}
        mockMode={props.mockMode}
        onCreated={handleIntakeCreated}
      />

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

function IntakeComposer(props: {
  apiBaseUrl: string;
  mockMode?: boolean;
  onCreated: (entries?: Entry[]) => void;
}) {
  const { apiBaseUrl, mockMode, onCreated } = props;
  const [text, setText] = useState("");
  const [status, setStatus] = useState<"idle" | "recording" | "sending" | "sent" | "error" | "unsupported">("idle");
  const chunksRef = useRef<Blob[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStartedAtRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canRecord =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined";
  const isBusy = status === "recording" || status === "sending";

  const stopStreamTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const submitText = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();

      const trimmedText = text.trim();

      if (!trimmedText || isBusy) {
        return;
      }

      setStatus("sending");

      if (mockMode) {
        onCreated([createMockEntry(trimmedText)]);
        setText("");
        setStatus("sent");
        return;
      }

      try {
        const response = await fetch(`${apiBaseUrl}/api/intake`, {
          body: JSON.stringify({
            inputType: "text",
            text: trimmedText
          }),
          credentials: "include",
          headers: {
            "content-type": "application/json"
          },
          method: "POST"
        });

        if (!response.ok) {
          throw new Error("intake failed");
        }

        setText("");
        onCreated();
        setStatus("sent");
      } catch {
        setStatus("error");
      }
    },
    [apiBaseUrl, isBusy, mockMode, onCreated, text]
  );

  const submitAudioBlob = useCallback(
    async (blob: Blob, durationSec: number) => {
      setStatus("sending");

      if (mockMode) {
        onCreated([createMockEntry("voice note")]);
        setStatus("sent");
        return;
      }

      try {
        const response = await fetch(`${apiBaseUrl}/api/intake`, {
          body: JSON.stringify({
            audioBase64: await blobToBase64(blob),
            durationSec,
            inputType: "voice",
            mimeType: blob.type || "audio/webm"
          }),
          credentials: "include",
          headers: {
            "content-type": "application/json"
          },
          method: "POST"
        });

        if (!response.ok) {
          throw new Error("audio intake failed");
        }

        onCreated();
        setStatus("sent");
      } catch {
        setStatus("error");
      }
    },
    [apiBaseUrl, mockMode, onCreated]
  );

  const startRecording = useCallback(async () => {
    if (!canRecord || isBusy) {
      setStatus("unsupported");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });
      const recorder = new MediaRecorder(stream);

      chunksRef.current = [];
      streamRef.current = stream;
      recordingStartedAtRef.current = performance.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        stopStreamTracks();
        const durationMs =
          performance.now() - (recordingStartedAtRef.current ?? performance.now());
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm"
        });

        recordingStartedAtRef.current = null;
        mediaRecorderRef.current = null;
        void submitAudioBlob(blob, Math.max(1, Math.round(durationMs / 1000)));
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setStatus("recording");
    } catch {
      stopStreamTracks();
      setStatus("error");
    }
  }, [canRecord, isBusy, stopStreamTracks, submitAudioBlob]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;

    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
  }, []);

  return (
    <section className="intake-composer" aria-label="Text or voice intake">
      <form className="intake-form" onSubmit={submitText}>
        <textarea
          aria-label="Message text"
          disabled={status === "sending"}
          onChange={(event) => setText(event.currentTarget.value)}
          placeholder="Write anything: task, expense, reminder, note"
          rows={2}
          value={text}
        />
        <div className="intake-actions">
          <button disabled={!text.trim() || isBusy} type="submit">
            Send to Nuqora
          </button>
          <button
            aria-pressed={status === "recording"}
            disabled={status === "sending"}
            onClick={status === "recording" ? stopRecording : startRecording}
            type="button"
          >
            {status === "recording" ? "Stop" : "Record"}
          </button>
        </div>
      </form>
      {status !== "idle" && (
        <p className={`intake-status intake-status-${status}`}>
          {getIntakeStatusLabel(status)}
        </p>
      )}
    </section>
  );
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 8192;
  let binary = "";

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

function createMockEntry(text: string): Entry {
  return {
    amount: null,
    createdAt: new Date().toISOString(),
    currency: null,
    dueAt: null,
    id: `mock-app-${Date.now()}`,
    needsConfirmation: false,
    status: "open",
    title: text,
    type: guessMockEntryType(text)
  };
}

function guessMockEntryType(text: string): Entry["type"] {
  const normalizedText = text.toLowerCase();

  if (normalizedText.includes("купить")) {
    return "shopping_item";
  }

  if (normalizedText.includes("иде")) {
    return "idea";
  }

  return "note";
}

function getIntakeStatusLabel(
  status: "idle" | "recording" | "sending" | "sent" | "error" | "unsupported"
): string {
  switch (status) {
    case "recording":
      return "Recording";
    case "sending":
      return "Sending";
    case "sent":
      return "Saved";
    case "unsupported":
      return "Recording unavailable";
    case "error":
      return "Could not save";
    default:
      return "";
  }
}

async function fetchDashboardData(
  apiBaseUrl: string
): Promise<{ entries?: Entry[]; finance?: FinanceSummary }> {
  const [entriesResponse, financeResponse] = await Promise.all([
    fetch(`${apiBaseUrl}/api/entries`, {
      credentials: "include"
    }),
    fetch(`${apiBaseUrl}/api/finance/summary`, {
      credentials: "include"
    })
  ]);
  const payload: { entries?: Entry[]; finance?: FinanceSummary } = {};

  if (entriesResponse.ok) {
    payload.entries = ((await entriesResponse.json()) as { entries: Entry[] }).entries;
  }

  if (financeResponse.ok) {
    payload.finance = (await financeResponse.json()) as FinanceSummary;
  }

  return payload;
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

function SettingsOverlay(props: {
  isOpen: boolean;
  onClose: () => void;
  onSessionUserChanged: (user: SessionUser) => void;
  sessionUser: SessionUser;
}) {
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  const [unlinkingProvider, setUnlinkingProvider] = useState<string | null>(null);

  if (!props.isOpen) {
    return null;
  }

  const providers = new Set(
    props.sessionUser.authIdentities.map((identity) => identity.provider)
  );
  const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const isGoogleConnected = providers.has("google");
  const currentAuthLabel = getAuthProviderLabel(
    props.sessionUser.authProvider ?? inferAuthProvider(props.sessionUser)
  );
  const canUnlinkGoogle =
    isGoogleConnected && props.sessionUser.authIdentities.length > 1;

  async function handleUnlinkProvider(provider: string) {
    setUnlinkError(null);
    setUnlinkingProvider(provider);

    try {
      props.onSessionUserChanged(await unlinkAuthIdentity(apiBaseUrl, provider));
    } catch {
      setUnlinkError("Could not unlink this sign-in method");
    } finally {
      setUnlinkingProvider(null);
    }
  }

  return (
    <div className="settings-backdrop" onClick={props.onClose}>
      <section
        aria-label="Settings"
        aria-modal="true"
        className="settings-panel"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <header className="settings-header">
          <div>
            <p className="eyebrow">Settings</p>
            <h2>Authentication links</h2>
          </div>
          <button
            className="settings-close"
            onClick={props.onClose}
            type="button"
          >
            Close
          </button>
        </header>

        <section className="current-auth-card" aria-label="Current session">
          <span>Current session</span>
          <strong>{currentAuthLabel} sign-in</strong>
        </section>

        <div className="auth-link-list">
          <AuthLinkRow
            action={
              props.sessionUser.telegramId ? (
                <a href="https://t.me/nuqora_bot">Open bot</a>
              ) : (
                <a href="https://t.me/nuqora_bot">Connect</a>
              )
            }
            label="Telegram"
            meta={props.sessionUser.telegramId ?? "Not linked"}
            status={providers.has("telegram") ? "Connected" : "Not connected"}
          />
          <AuthLinkRow
            action={
              isGoogleConnected ? (
                <button
                  aria-label="Unlink Google"
                  disabled={!canUnlinkGoogle || unlinkingProvider === "google"}
                  onClick={() => void handleUnlinkProvider("google")}
                  type="button"
                >
                  {unlinkingProvider === "google" ? "Unlinking" : "Unlink Google"}
                </button>
              ) : googleClientId ? (
                <GoogleAuthTarget
                  apiBaseUrl={apiBaseUrl}
                  clientId={googleClientId}
                  onAuthenticated={props.onSessionUserChanged}
                />
              ) : (
                <button disabled type="button">
                  Google auth unavailable
                </button>
              )
            }
            label="Google"
            meta="google.com"
            status={isGoogleConnected ? "Connected" : "Not connected"}
          />
          <AuthLinkRow
            action={
              <button disabled type="button">
                Add
              </button>
            }
            label="Passkey"
            meta="Device unlock"
            status={providers.has("passkey") ? "Connected" : "Not connected"}
          />
        </div>
        {unlinkError && <p className="auth-error">{unlinkError}</p>}
      </section>
    </div>
  );
}

function AuthLinkRow(props: {
  action: ReactNode;
  label: string;
  meta: string;
  status: "Connected" | "Not connected";
}) {
  return (
    <article className="auth-link-row">
      <div>
        <strong>{props.label}</strong>
        <span>{props.meta}</span>
      </div>
      <div>
        <span className={props.status === "Connected" ? "is-linked" : "is-muted"}>
          {props.status}
        </span>
        {props.action}
      </div>
    </article>
  );
}

function GoogleAuthTarget(props: {
  apiBaseUrl: string;
  clientId: string;
  onAuthenticated: (user: SessionUser) => void;
}) {
  const targetRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"idle" | "error">("idle");

  useEffect(() => {
    const targetElement = targetRef.current;

    if (!targetElement) {
      return;
    }

    let cancelled = false;

    async function mountGoogleButton(element: HTMLDivElement) {
      await loadGoogleIdentityScript();

      if (cancelled || !window.google) {
        return;
      }

      window.google.accounts.id.initialize({
        callback: (response) => {
          void authenticateWithGoogle(
            props.apiBaseUrl,
            response,
            props.onAuthenticated,
            setStatus
          );
        },
        client_id: props.clientId
      });
      element.innerHTML = "";
      window.google.accounts.id.renderButton(element, {
        size: "large",
        text: "continue_with",
        theme: "outline",
        width: 184
      });
    }

    void mountGoogleButton(targetElement).catch(() => setStatus("error"));

    return () => {
      cancelled = true;
    };
  }, [props.apiBaseUrl, props.clientId, props.onAuthenticated]);

  return (
    <div className="google-auth-box">
      <div className="google-auth-target" ref={targetRef} />
      {status === "error" && <span>Google auth unavailable</span>}
    </div>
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

async function authenticateWithGoogle(
  apiBaseUrl: string,
  response: GoogleCredentialResponse,
  onAuthenticated: (user: SessionUser) => void,
  setStatus: (status: "idle" | "error") => void
): Promise<void> {
  if (!response.credential) {
    setStatus("error");
    return;
  }

  const authResponse = await fetch(`${apiBaseUrl}/api/auth/google`, {
    body: JSON.stringify({
      credential: response.credential
    }),
    credentials: "include",
    headers: {
      "content-type": "application/json"
    },
    method: "POST"
  });

  if (!authResponse.ok) {
    setStatus("error");
    return;
  }

  const payload = (await authResponse.json()) as AuthSessionPayload;
  onAuthenticated(createSessionUser(payload));
  setStatus("idle");
}

async function unlinkAuthIdentity(
  apiBaseUrl: string,
  provider: string
): Promise<SessionUser> {
  const response = await fetch(
    `${apiBaseUrl}/api/auth/identities/${encodeURIComponent(provider)}`,
    {
      credentials: "include",
      method: "DELETE"
    }
  );

  if (!response.ok) {
    throw new Error("unlink failed");
  }

  return createSessionUser((await response.json()) as AuthSessionPayload);
}

let googleIdentityScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (window.google) {
    return Promise.resolve();
  }

  googleIdentityScriptPromise ??= new Promise((resolve, reject) => {
    const existingScript = document.getElementById("google-identity-services");

    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(), {
        once: true
      });
      existingScript.addEventListener("error", () => reject(new Error("load failed")), {
        once: true
      });
      return;
    }

    const script = document.createElement("script");
    script.async = true;
    script.defer = true;
    script.id = "google-identity-services";
    script.src = "https://accounts.google.com/gsi/client";
    script.addEventListener("load", () => resolve(), {
      once: true
    });
    script.addEventListener("error", () => reject(new Error("load failed")), {
      once: true
    });
    document.head.append(script);
  });

  return googleIdentityScriptPromise;
}

function createSessionUser(payload: AuthSessionPayload): SessionUser {
  return {
    ...payload.user,
    authIdentities: payload.authIdentities ?? []
  };
}

function getUserDisplayName(user: SessionUser): string {
  return user.firstName ?? user.telegramId ?? "Nuqora user";
}

function inferAuthProvider(user: SessionUser): string | null {
  if (user.authIdentities.length === 1) {
    return user.authIdentities[0]?.provider ?? null;
  }

  return user.authIdentities.some((identity) => identity.provider === "telegram")
    ? "telegram"
    : user.authIdentities[0]?.provider ?? null;
}

function getAuthProviderLabel(provider: string | null): string {
  switch (provider) {
    case "google":
      return "Google";
    case "telegram":
      return "Telegram";
    case "passkey":
      return "Passkey";
    default:
      return "Unknown";
  }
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
  type GoogleCredentialResponse = {
    credential?: string;
  };

  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            callback: (response: GoogleCredentialResponse) => void;
            client_id: string;
          }): void;
          renderButton(
            parent: HTMLElement,
            options: {
              size: "large";
              text: "continue_with";
              theme: "outline";
              width: number;
            }
          ): void;
        };
      };
    };
    onNuqoraTelegramAuth?: (
      telegramUser: TelegramLoginPayload
    ) => Promise<void>;
  }
}
