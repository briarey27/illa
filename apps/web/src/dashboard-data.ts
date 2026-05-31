export type EntryType =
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

export type EntryStatus = "open" | "done" | "scheduled" | "archived";

export type Entry = {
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

export type FinanceSummary = {
  currency: string;
  expense: string;
  income: string;
  net: string;
};

export type Tab =
  | "all"
  | "finance"
  | "review"
  | "reminder"
  | "task"
  | "shopping_item"
  | "watchlist"
  | "note"
  | "idea"
  | "link"
  | "unknown";

export type ReviewTargetType = Exclude<EntryType, "unknown">;

export const tabs: Array<{ id: Tab; label: string }> = [
  { id: "all", label: "All" },
  { id: "task", label: "Tasks" },
  { id: "reminder", label: "Reminders" },
  { id: "shopping_item", label: "Shopping" },
  { id: "watchlist", label: "Watchlist" },
  { id: "finance", label: "Finance" },
  { id: "note", label: "Notes" },
  { id: "idea", label: "Ideas" },
  { id: "link", label: "Links" },
  { id: "review", label: "Review" }
];

export const reviewTargetOptions: Array<{
  id: ReviewTargetType;
  label: string;
}> = [
  { id: "task", label: "Task" },
  { id: "reminder", label: "Reminder" },
  { id: "expense", label: "Expense" },
  { id: "income", label: "Income" },
  { id: "shopping_item", label: "Shopping" },
  { id: "watchlist", label: "Watchlist" },
  { id: "note", label: "Note" },
  { id: "idea", label: "Idea" },
  { id: "link", label: "Link" }
];

export const demoEntries: Entry[] = [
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
    createdAt: "2026-05-18T08:10:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-shopping",
    needsConfirmation: false,
    status: "open",
    title: "молоко",
    type: "shopping_item"
  },
  {
    amount: null,
    createdAt: "2026-05-18T08:00:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-watch",
    needsConfirmation: false,
    status: "open",
    title: "Arrival",
    type: "watchlist"
  },
  {
    amount: null,
    createdAt: "2026-05-18T07:50:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-reading",
    needsConfirmation: false,
    status: "open",
    title: "статья про embeddings",
    type: "watchlist"
  },
  {
    amount: null,
    createdAt: "2026-05-18T07:40:00.000Z",
    currency: null,
    dueAt: "2026-05-20T10:00:00.000Z",
    id: "demo-task-questions",
    needsConfirmation: false,
    status: "open",
    title: "подготовить вопросы к бухгалтеру",
    type: "task"
  },
  {
    amount: null,
    createdAt: "2026-05-18T07:35:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-task-passport",
    needsConfirmation: false,
    status: "done",
    title: "паспорт у курьера до 18:00",
    type: "task"
  },
  {
    amount: null,
    createdAt: "2026-05-18T07:25:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-note-courier",
    needsConfirmation: false,
    status: "open",
    title: "курьер обычно приезжает после 16:00",
    type: "note"
  },
  {
    amount: null,
    createdAt: "2026-05-18T07:20:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-note-coffee",
    needsConfirmation: false,
    status: "open",
    title: "Нина пьет кофе без сахара",
    type: "note"
  },
  {
    amount: null,
    createdAt: "2026-05-18T07:10:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-idea-digest",
    needsConfirmation: false,
    status: "open",
    title: "еженедельный digest",
    type: "idea"
  },
  {
    amount: null,
    createdAt: "2026-05-18T07:05:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-idea-corrections",
    needsConfirmation: false,
    status: "open",
    title: "быстрые исправления из Telegram",
    type: "idea"
  },
  {
    amount: null,
    createdAt: "2026-05-18T06:55:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-link-openai",
    needsConfirmation: false,
    status: "open",
    title: "https://platform.openai.com/docs",
    type: "link"
  },
  {
    amount: null,
    createdAt: "2026-05-18T06:50:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-link-telegram",
    needsConfirmation: false,
    status: "open",
    title: "https://core.telegram.org/bots/webapps",
    type: "link"
  },
  {
    amount: null,
    createdAt: "2026-05-18T06:45:00.000Z",
    currency: null,
    dueAt: null,
    id: "demo-review-taxi",
    needsConfirmation: true,
    status: "open",
    title: "уточнить: такси 38",
    type: "unknown"
  }
];

export const demoFinance: FinanceSummary = {
  currency: "EUR",
  expense: "38.00",
  income: "1200.00",
  net: "1162.00"
};

export function filterEntriesForTab(entries: Entry[], tab: Tab): Entry[] {
  if (tab === "all") {
    return entries;
  }

  if (tab === "finance") {
    return entries.filter(
      (entry) => entry.type === "expense" || entry.type === "income"
    );
  }

  if (tab === "review") {
    return entries.filter(isReviewEntry);
  }

  return entries.filter((entry) => entry.type === tab);
}

export function isReviewEntry(entry: Entry): boolean {
  return entry.needsConfirmation || entry.type === "unknown";
}

export function resolveDemoReviewEntry(
  entry: Entry,
  targetType: ReviewTargetType
): Entry {
  if (entry.id === "demo-review-taxi" && targetType === "expense") {
    return {
      ...entry,
      amount: "38.00",
      currency: "EUR",
      needsConfirmation: false,
      status: "done",
      title: "такси",
      type: "expense"
    };
  }

  return {
    ...entry,
    amount: targetType === "expense" || targetType === "income" ? entry.amount : null,
    currency:
      targetType === "expense" || targetType === "income" ? entry.currency : null,
    needsConfirmation: false,
    status: defaultStatusForReviewTarget(targetType),
    title: entry.title.replace(/^уточнить:\s*/iu, "").trim() || entry.title,
    type: targetType
  };
}

function defaultStatusForReviewTarget(targetType: ReviewTargetType): EntryStatus {
  if (targetType === "reminder") {
    return "scheduled";
  }

  if (targetType === "expense" || targetType === "income") {
    return "done";
  }

  return "open";
}
