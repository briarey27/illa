import {
  type CreateRawMessageWithEntriesInput,
  type CreateRawMessageWithEntriesResult,
  type EntryCreateInput,
  type PersistedEntry,
  type PersistedRawMessage,
  type PersistedUser,
  type RawMessageCreateInput,
  type ReminderDeliveryCreateInput
} from "./types.js";

type UserUpsertArgs = {
  where: {
    telegramId: string;
  };
  create: {
    telegramId: string;
    timezone: string;
    defaultCurrency: string;
    language?: string;
  };
  update: {
    timezone?: string;
    defaultCurrency?: string;
    language?: string;
  };
};

type RawMessageCreateArgs = {
  data: RawMessageCreateInput & {
    userId: string;
  };
};

type EntryCreateArgs = {
  data: EntryCreateInput & {
    userId: string;
    rawMessageId: string;
  };
};

type ReminderDeliveryCreateArgs = {
  data: ReminderDeliveryCreateInput;
};

export type IntakeTransactionClient = {
  user: {
    upsert(args: UserUpsertArgs): Promise<PersistedUser>;
  };
  rawMessage: {
    create(args: RawMessageCreateArgs): Promise<PersistedRawMessage>;
  };
  entry: {
    create(args: EntryCreateArgs): Promise<PersistedEntry>;
  };
  reminderDelivery: {
    create(args: ReminderDeliveryCreateArgs): Promise<unknown>;
  };
};

export type IntakeDatabaseClient = {
  $transaction<T>(
    callback: (transaction: IntakeTransactionClient) => Promise<T>
  ): Promise<T>;
};

export class PrismaIntakeRepository {
  constructor(private readonly database: IntakeDatabaseClient) {}

  async createRawMessageWithEntries(
    input: CreateRawMessageWithEntriesInput
  ): Promise<CreateRawMessageWithEntriesResult> {
    if (input.entries.length === 0) {
      throw new Error("At least one entry is required");
    }

    return this.database.$transaction(async (transaction) => {
      const user = await transaction.user.upsert({
        where: {
          telegramId: input.user.telegramId
        },
        create: {
          telegramId: input.user.telegramId,
          timezone: input.user.timezone ?? "Europe/Amsterdam",
          defaultCurrency: input.user.defaultCurrency ?? "EUR",
          language: input.user.language
        },
        update: {
          timezone: input.user.timezone,
          defaultCurrency: input.user.defaultCurrency,
          language: input.user.language
        }
      });

      const rawMessage = await transaction.rawMessage.create({
        data: {
          ...input.rawMessage,
          userId: user.id
        }
      });

      const entries = await Promise.all(
        input.entries.map((entry) =>
          this.createEntry(transaction, user.id, rawMessage.id, entry)
        )
      );

      return {
        user,
        rawMessage,
        entries
      };
    });
  }

  private async createEntry(
    transaction: IntakeTransactionClient,
    userId: string,
    rawMessageId: string,
    entry: EntryCreateInput
  ): Promise<PersistedEntry> {
    const persistedEntry = await transaction.entry.create({
      data: {
        ...entry,
        userId,
        rawMessageId
      }
    });

    if (entry.type === "reminder" && entry.dueAt) {
      await transaction.reminderDelivery.create({
        data: {
          dueAt: entry.dueAt,
          entryId: persistedEntry.id,
          status: "pending",
          userId
        }
      });
    }

    return persistedEntry;
  }
}
