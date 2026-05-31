import {
  type IntakeItem,
  type IntakeItemMetadata,
  type IntakeItemMetadataContentType,
  type IntakeOutput
} from "./intake.js";

type SanityRuleMatch = Partial<
  Pick<
    IntakeItem,
    | "amount"
    | "category"
    | "confidence"
    | "currency"
    | "needs_confirmation"
    | "source_span"
    | "status"
    | "tags"
    | "title"
    | "type"
  >
> & {
  clearClarifyingQuestion?: boolean;
  metadata?: Partial<IntakeItemMetadata>;
};

const amountPattern = "(\\d+(?:[.,]\\d+)?)";

function hasLikelyMultipleIntents(text: string): boolean {
  const withoutQuotedTitles = text.replace(/["«].+?["»]/gu, "\"\"");

  return /[,;]\s|\s+и\s+/iu.test(withoutQuotedTitles);
}

export function applyClassificationSanityRules(
  inputText: string,
  output: IntakeOutput
): IntakeOutput {
  const text = inputText.trim();

  if (!text || output.items.length === 0) {
    return output;
  }

  if (output.items.length > 1 && hasLikelyMultipleIntents(text)) {
    return output;
  }

  const item = output.items[0];

  if (!item) {
    return output;
  }

  const match = matchRussianSanityRule(text, item);

  if (!match) {
    return output;
  }

  const {
    clearClarifyingQuestion,
    metadata: metadataPatch,
    tags: tagPatch,
    ...itemPatch
  } = match;

  return {
    ...output,
    items: [
      {
        ...item,
        ...itemPatch,
        tags: uniqueTags([...(item.tags ?? []), ...(tagPatch ?? [])]),
        metadata: normalizeMetadata({
          ...item.metadata,
          ...metadataPatch
        })
      }
    ],
    clarifying_question: clearClarifyingQuestion ? null : output.clarifying_question
  };
}

function matchRussianSanityRule(
  text: string,
  item: IntakeItem
): SanityRuleMatch | null {
  return (
    matchLink(text) ??
    matchIdea(text) ??
    matchReminder(text, item) ??
    matchExpense(text, item) ??
    matchIncome(text, item) ??
    matchShopping(text, item) ??
    matchTaskOverride(text, item) ??
    matchContentToConsume(text)
  );
}

function matchLink(text: string): SanityRuleMatch | null {
  const url = text.match(/https?:\/\/\S+/iu)?.[0];

  if (!url) {
    return null;
  }

  return {
    type: "link",
    title: url,
    confidence: 0.95,
    needs_confirmation: false,
    source_span: text,
    status: "open",
    clearClarifyingQuestion: true
  };
}

function matchIdea(text: string): SanityRuleMatch | null {
  const match = text.match(/^идея\s*:\s*(.+)$/iu);

  if (!match?.[1]) {
    return null;
  }

  return {
    type: "idea",
    title: match[1].trim(),
    confidence: 0.95,
    needs_confirmation: false,
    source_span: text,
    status: "open",
    clearClarifyingQuestion: true
  };
}

function matchReminder(text: string, item: IntakeItem): SanityRuleMatch | null {
  if (!/^напомни(?=\s|$)/iu.test(text)) {
    return null;
  }

  const title = text
    .replace(/^напомни\s+/iu, "")
    .replace(/^(?:сегодня|завтра|послезавтра)\s*/iu, "")
    .replace(/^в\s+\d{1,2}(?::\d{2})?\s*/iu, "")
    .trim();

  return {
    type: "reminder",
    title: title || item.title,
    confidence: Math.max(item.confidence, 0.86),
    needs_confirmation: item.due_at === null,
    source_span: text,
    status: item.due_at ? "scheduled" : "open"
  };
}

function matchExpense(text: string, item: IntakeItem): SanityRuleMatch | null {
  const spentOn = new RegExp(
    `^потратил[аи]?\\s+${amountPattern}\\s*([^\\s\\d]+)?\\s+на\\s+(.+)$`,
    "iu"
  ).exec(text);

  if (spentOn?.[1] && spentOn[3]) {
    return buildFinancialMatch({
      amount: spentOn[1],
      categoryText: spentOn[3],
      currencyText: spentOn[2],
      fallbackCurrency: item.currency,
      sourceSpan: text,
      title: spentOn[3],
      type: "expense"
    });
  }

  const boughtFor = new RegExp(
    `^купил[аи]?\\s+(.+?)\\s+${amountPattern}\\s*([^\\s\\d]+)?$`,
    "iu"
  ).exec(text);

  if (boughtFor?.[1] && boughtFor[2]) {
    return buildFinancialMatch({
      amount: boughtFor[2],
      categoryText: boughtFor[1],
      currencyText: boughtFor[3],
      fallbackCurrency: item.currency,
      sourceSpan: text,
      title: boughtFor[1],
      type: "expense"
    });
  }

  return null;
}

function matchIncome(text: string, item: IntakeItem): SanityRuleMatch | null {
  const received = new RegExp(
    `^получил[аи]?\\s+${amountPattern}\\s*([^\\s\\d]+)?\\s+(?:от\\s+)?(.+)$`,
    "iu"
  ).exec(text);

  if (!received?.[1] || !received[3]) {
    return null;
  }

  return buildFinancialMatch({
    amount: received[1],
    categoryText: received[3],
    currencyText: received[2],
    fallbackCurrency: item.currency,
    sourceSpan: text,
    title: received[3],
    type: "income"
  });
}

function matchShopping(text: string, item: IntakeItem): SanityRuleMatch | null {
  const buy = text.match(/^купить\s+(.+)$/iu);

  if (buy?.[1]) {
    const rawTitle = buy[1].trim();

    if (hasDateOrDeadline(rawTitle)) {
      return {
        type: "reminder",
        title: `купить ${removeDateTail(rawTitle)}`.trim(),
        confidence: Math.max(item.confidence, 0.86),
        needs_confirmation: item.due_at === null,
        source_span: text,
        status: item.due_at ? "scheduled" : "open"
      };
    }

    const quantity =
      rawTitle.match(
        /\b(\d+\s*(?:литр(?:а|ов)?|л|кг|шт(?:ук[аи]?)?))$/iu
      )?.[1] ?? null;
    const title = quantity
      ? rawTitle.slice(0, -quantity.length).trim()
      : rawTitle;

    return {
      type: "shopping_item",
      title,
      confidence: 0.9,
      needs_confirmation: false,
      source_span: text,
      status: "open",
      clearClarifyingQuestion: true,
      metadata: {
        quantity
      }
    };
  }

  if (isBareGroceryList(text)) {
    return {
      type: "shopping_item",
      title: text,
      confidence: 0.82,
      needs_confirmation: false,
      source_span: text,
      status: "open",
      clearClarifyingQuestion: true
    };
  }

  return null;
}

function matchTaskOverride(
  text: string,
  item: IntakeItem
): SanityRuleMatch | null {
  if (!isWorkOrObligationText(text)) {
    return null;
  }

  const isReminder =
    /^купить(?=\s|$)/iu.test(text) || /^напомни(?=\s|$)/iu.test(text);

  return {
    type: isReminder ? "reminder" : "task",
    title: item.title,
    category: item.category,
    confidence: Math.max(item.confidence, 0.84),
    needs_confirmation: item.needs_confirmation,
    source_span: text,
    status: item.status ?? "open"
  };
}

function matchContentToConsume(text: string): SanityRuleMatch | null {
  const quotedTitle = extractQuotedTitle(text);
  const articleFromLater = text.match(/^на потом\s+(стать[яю]\s+.+)$/iu)?.[1];
  const savedArticle = text.match(
    /^сохранить\s+(стать[яю]\s+.+?)\s+почитать$/iu
  )?.[1];
  const readLater = text.match(/^добавь в почитать\s+(.+)$/iu)?.[1];
  const readAction = text.match(/^(?:почитать|прочитать|читать)\s+(.+)$/iu)?.[1];

  if (articleFromLater || savedArticle || readLater || readAction) {
    const rawTitle =
      quotedTitle ?? articleFromLater ?? savedArticle ?? readLater ?? readAction;
    const title = normalizeReadingTitle(rawTitle ?? "");
    const isArticle = /^стать[яю](?=\s|$)/iu.test(rawTitle ?? "");

    return buildContentMatch({
      category: isArticle ? "article" : "book",
      contentType: isArticle ? "article" : "book",
      listName: "reading",
      sourceSpan: text,
      tags: ["reading"],
      title
    });
  }

  const watchSeries = text.match(/^посмотреть\s+сериал\s+(.+)$/iu)?.[1];
  const watchFilm = text.match(/^посмотреть\s+фильм\s+(.+)$/iu)?.[1];
  const watchQuoted = /^посмотреть(?=\s|$)/iu.test(text) ? quotedTitle : null;
  const videoLater = text.match(/^на потом\s+(видео\s+.+)$/iu)?.[1];

  if (watchSeries || watchFilm || watchQuoted || videoLater) {
    const rawTitle = watchSeries ?? watchFilm ?? watchQuoted ?? videoLater ?? "";
    const isSeries = Boolean(watchSeries);
    const isVideo = Boolean(videoLater);

    return buildContentMatch({
      category: isSeries ? "series" : isVideo ? "video" : "movie",
      contentType: isSeries ? "series" : isVideo ? "video" : "movie",
      listName: "watching",
      sourceSpan: text,
      tags: ["watching"],
      title: unquote(rawTitle)
    });
  }

  const listen = text.match(/^послушать\s+((?:подкаст|выпуск)\s+.+)$/iu)?.[1];

  if (listen) {
    return buildContentMatch({
      category: "podcast",
      contentType: "podcast",
      listName: "listening",
      sourceSpan: text,
      tags: ["listening"],
      title: listen.trim()
    });
  }

  const placeToTry = text.match(/^попробовать\s+(.+)$/iu)?.[1];

  if (placeToTry) {
    return buildContentMatch({
      category: "place",
      contentType: "place",
      listName: "places",
      sourceSpan: text,
      tags: ["try"],
      title: placeToTry.trim()
    });
  }

  const placeToVisit = text.match(/^сходить\s+в\s+(.+)$/iu)?.[1];

  if (placeToVisit) {
    return buildContentMatch({
      category: "place",
      contentType: "place",
      listName: "places",
      sourceSpan: text,
      tags: ["visit"],
      title: placeToVisit.trim()
    });
  }

  return null;
}

function buildContentMatch(input: {
  category: string;
  contentType: IntakeItemMetadataContentType;
  listName: string;
  sourceSpan: string;
  tags: string[];
  title: string;
}): SanityRuleMatch {
  const title = input.title.trim();

  return {
    type: "watchlist",
    title,
    category: input.category,
    tags: input.tags,
    confidence: 0.95,
    needs_confirmation: false,
    source_span: input.sourceSpan,
    status: "open",
    clearClarifyingQuestion: true,
    metadata: {
      content_type: input.contentType,
      list_name: input.listName,
      original_title: title
    }
  };
}

function buildFinancialMatch(input: {
  amount: string;
  categoryText: string;
  currencyText: string | undefined;
  fallbackCurrency: string | null;
  sourceSpan: string;
  title: string;
  type: "expense" | "income";
}): SanityRuleMatch {
  const title = input.title.trim();

  return {
    type: input.type,
    title,
    amount: input.amount.replace(",", "."),
    currency: normalizeCurrencyWord(input.currencyText) ?? input.fallbackCurrency,
    category: guessFinancialCategory(input.categoryText, input.type),
    confidence: 0.92,
    needs_confirmation: false,
    source_span: input.sourceSpan,
    status: input.type === "expense" ? "done" : "open",
    clearClarifyingQuestion: true
  };
}

function normalizeReadingTitle(value: string): string {
  return unquote(value).replace(/^статью(?=\s|$)/iu, "статья").trim();
}

function extractQuotedTitle(text: string): string | null {
  return text.match(/["«](.+?)["»]/u)?.[1]?.trim() ?? null;
}

function unquote(value: string): string {
  return value.trim().replace(/^["«]\s*/u, "").replace(/\s*["»]$/u, "");
}

function uniqueTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
}

function normalizeMetadata(value: Partial<IntakeItemMetadata>): IntakeItemMetadata {
  return {
    content_type: value.content_type ?? null,
    list_name: normalizeNullableString(value.list_name),
    quantity: normalizeNullableString(value.quantity),
    original_title: normalizeNullableString(value.original_title)
  };
}

function normalizeNullableString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

function hasDateOrDeadline(text: string): boolean {
  return /(?:^|\s)(?:сегодня|завтра|послезавтра|до\s+\S+|в\s+\d{1,2}(?::\d{2})?)(?:\s|$)/iu.test(
    text
  );
}

function removeDateTail(text: string): string {
  return text
    .replace(/\s+(?:сегодня|завтра|послезавтра)\b.*$/iu, "")
    .replace(/\s+до\s+\S+.*$/iu, "")
    .trim();
}

function isBareGroceryList(text: string): boolean {
  const words = text.toLowerCase().split(/\s+/u);
  const groceryWords = new Set([
    "молоко",
    "яйца",
    "хлеб",
    "сыр",
    "масло",
    "кефир",
    "творог",
    "кофе",
    "чай",
    "яблоки",
    "бананы"
  ]);

  return words.length >= 2 && words.every((word) => groceryWords.has(word));
}

function isWorkOrObligationText(text: string): boolean {
  return (
    /(?:договор|отч[её]т|презентаци[яю]|клиент|инвойс|сч[её]т)/iu.test(
      text
    ) || /(?:^|\s)до\s+\S+/iu.test(text)
  );
}

function normalizeCurrencyWord(value: string | undefined): string | null {
  const normalized = normalizeNullableString(value)?.toLowerCase();

  if (!normalized) {
    return null;
  }

  if (/^(?:евро|eur|€)$/iu.test(normalized)) {
    return "EUR";
  }

  if (/^(?:руб(?:лей|ля|ль)?|₽|rub)$/iu.test(normalized)) {
    return "RUB";
  }

  if (/^(?:usd|\$|доллар(?:ов|а)?)$/iu.test(normalized)) {
    return "USD";
  }

  return normalized.toUpperCase();
}

function guessFinancialCategory(
  value: string,
  type: "expense" | "income"
): string | null {
  const normalized = value.toLowerCase();

  if (/(?:такси|uber|яндекс)/iu.test(normalized)) {
    return "transport";
  }

  if (/(?:продукт|молоко|яйца|хлеб)/iu.test(normalized)) {
    return "groceries";
  }

  if (/(?:кофе|кафе)/iu.test(normalized)) {
    return "coffee";
  }

  if (/клиент/iu.test(normalized)) {
    return "client";
  }

  if (/приз/iu.test(normalized)) {
    return "prize";
  }

  return type === "expense" ? "general" : "income";
}
