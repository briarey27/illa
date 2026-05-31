import { describe, expect, it } from "vitest";

import {
  type IntakeDatabaseClient,
  type IntakeTransactionClient,
  PrismaIntakeRepository
} from "./intake-repository.js";
import {
  type CreateRawMessageWithEntriesInput,
  type EntryCreateInput,
  type PersistedEntry,
  type ReminderDeliveryCreateInput,
  type PersistedRawMessage,
  type PersistedUser
} from "./types.js";

type FakeWorkspace = {
  id: string;
  name: string;
  ownerUserId: string;
  type: "PERSONAL";
};

type FakeWorkspaceMember = {
  role: "OWNER";
  userId: string;
  workspaceId: string;
};

type FakeAuthIdentity = {
  provider: string;
  providerUserId: string;
  userId: string;
};

type FakeRawMessage = PersistedRawMessage & {
  createdById?: string;
  workspaceId?: string;
};

type FakeEntry = PersistedEntry & {
  createdById?: string;
  workspaceId?: string;
};

function createFakeDatabase(): {
  authIdentities: FakeAuthIdentity[];
  database: IntakeDatabaseClient;
  entries: FakeEntry[];
  rawMessages: FakeRawMessage[];
  reminderDeliveries: ReminderDeliveryCreateInput[];
  users: PersistedUser[];
  workspaceMembers: FakeWorkspaceMember[];
  workspaces: FakeWorkspace[];
} {
  const users: PersistedUser[] = [];
  const rawMessages: FakeRawMessage[] = [];
  const entries: FakeEntry[] = [];
  const reminderDeliveries: ReminderDeliveryCreateInput[] = [];
  const workspaces: FakeWorkspace[] = [];
  const workspaceMembers: FakeWorkspaceMember[] = [];
  const authIdentities: FakeAuthIdentity[] = [];

  const transaction = {
    authIdentity: {
      async upsert(args: {
        create: FakeAuthIdentity;
        update: Record<string, never>;
        where: {
          provider_providerUserId: {
            provider: string;
            providerUserId: string;
          };
        };
      }) {
        const existingIdentity = authIdentities.find(
          (identity) =>
            identity.provider === args.where.provider_providerUserId.provider &&
            identity.providerUserId ===
              args.where.provider_providerUserId.providerUserId
        );

        if (existingIdentity) {
          return existingIdentity;
        }

        authIdentities.push(args.create);
        return args.create;
      }
    },
    user: {
      async findUnique(args: {
        where: {
          id: string;
        };
      }) {
        return users.find((user) => user.id === args.where.id) ?? null;
      },
      async upsert(args: {
        create: {
          defaultCurrency: string;
          language?: string;
          telegramId: string;
          timezone: string;
        };
        update: {
          defaultCurrency?: string;
          language?: string;
          timezone?: string;
        };
        where: {
          telegramId: string;
        };
      }) {
        const existingUser = users.find(
          (user) => user.telegramId === args.where.telegramId
        );

        if (existingUser) {
          return existingUser;
        }

        const user = {
          id: `user_${users.length + 1}`,
          telegramId: args.create.telegramId
        };
        users.push(user);
        return user;
      }
    },
    rawMessage: {
      async create(args: {
        data: CreateRawMessageWithEntriesInput["rawMessage"] & {
          createdById: string;
          userId: string;
          workspaceId: string;
        };
      }) {
        const rawMessage = {
          ...args.data,
          createdById: args.data.createdById,
          id: `raw_${rawMessages.length + 1}`,
          userId: args.data.userId,
          workspaceId: args.data.workspaceId
        };
        rawMessages.push(rawMessage);
        return rawMessage;
      }
    },
    entry: {
      async create(args: {
        data: EntryCreateInput & {
          createdById: string;
          rawMessageId: string;
          userId: string;
          workspaceId: string;
        };
      }) {
        const entry = {
          createdById: args.data.createdById,
          id: `entry_${entries.length + 1}`,
          rawMessageId: args.data.rawMessageId,
          title: args.data.title,
          type: args.data.type,
          userId: args.data.userId,
          workspaceId: args.data.workspaceId
        };
        entries.push(entry);
        return entry;
      }
    },
    reminderDelivery: {
      async create(args: {
        data: ReminderDeliveryCreateInput;
      }) {
        reminderDeliveries.push(args.data);
        return {
          id: `delivery_${reminderDeliveries.length}`,
          ...args.data
        };
      }
    },
    workspace: {
      async upsert(args: {
        create: {
          name: string;
          ownerUserId: string;
          type: "PERSONAL";
        };
        update: Record<string, never>;
        where: {
          ownerUserId_type: {
            ownerUserId: string;
            type: "PERSONAL";
          };
        };
      }) {
        const existingWorkspace = workspaces.find(
          (workspace) =>
            workspace.ownerUserId === args.where.ownerUserId_type.ownerUserId &&
            workspace.type === args.where.ownerUserId_type.type
        );

        if (existingWorkspace) {
          return existingWorkspace;
        }

        const workspace = {
          id: `workspace_${workspaces.length + 1}`,
          ...args.create
        };
        workspaces.push(workspace);
        return workspace;
      }
    },
    workspaceMember: {
      async upsert(args: {
        create: FakeWorkspaceMember;
        update: Record<string, never>;
        where: {
          workspaceId_userId: {
            userId: string;
            workspaceId: string;
          };
        };
      }) {
        const existingMembership = workspaceMembers.find(
          (membership) =>
            membership.userId === args.where.workspaceId_userId.userId &&
            membership.workspaceId === args.where.workspaceId_userId.workspaceId
        );

        if (existingMembership) {
          return existingMembership;
        }

        workspaceMembers.push(args.create);
        return args.create;
      }
    }
  };

  return {
    authIdentities,
    database: {
      async $transaction(callback) {
        return callback(transaction as unknown as IntakeTransactionClient);
      }
    },
    entries,
    rawMessages,
    reminderDeliveries,
    users,
    workspaceMembers,
    workspaces
  };
}

describe("PrismaIntakeRepository", () => {
  it("creates one RawMessage and several Entries in one intake operation", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaIntakeRepository(fake.database);

    const result = await repository.createRawMessageWithEntries({
      user: {
        telegramId: "123456",
        timezone: "Europe/Amsterdam",
        defaultCurrency: "EUR",
        language: "ru"
      },
      rawMessage: {
        source: "telegram",
        telegramUpdateId: "9001",
        telegramMessageId: "42",
        inputType: "text",
        rawText:
          "Потратил 38 евро на продукты, завтра в 11 позвонить врачу и посмотреть Arrival"
      },
      entries: [
        {
          amount: "38.00",
          confidence: 0.94,
          currency: "EUR",
          needsConfirmation: false,
          title: "продукты",
          type: "expense"
        },
        {
          confidence: 0.86,
          dueAt: new Date("2026-05-19T09:00:00.000Z"),
          needsConfirmation: false,
          status: "scheduled",
          title: "позвонить врачу",
          type: "reminder"
        },
        {
          confidence: 0.9,
          needsConfirmation: false,
          title: "Arrival",
          type: "watchlist"
        }
      ]
    });

    expect(result.rawMessage.userId).toBe(result.user.id);
    expect(result.entries).toHaveLength(3);
    expect(fake.rawMessages).toHaveLength(1);
    expect(fake.entries.map((entry) => entry.rawMessageId)).toEqual([
      result.rawMessage.id,
      result.rawMessage.id,
      result.rawMessage.id
    ]);
    expect(fake.entries.map((entry) => entry.type)).toEqual([
      "expense",
      "reminder",
      "watchlist"
    ]);
    expect(fake.workspaces).toEqual([
      {
        id: "workspace_1",
        name: "123456's Space",
        ownerUserId: result.user.id,
        type: "PERSONAL"
      }
    ]);
    expect(fake.workspaceMembers).toEqual([
      {
        role: "OWNER",
        userId: result.user.id,
        workspaceId: "workspace_1"
      }
    ]);
    expect(fake.authIdentities).toEqual([
      {
        provider: "telegram",
        providerUserId: "123456",
        userId: result.user.id
      }
    ]);
    expect(result.rawMessage).toMatchObject({
      createdById: result.user.id,
      workspaceId: "workspace_1"
    });
    expect(result.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          createdById: result.user.id,
          workspaceId: "workspace_1"
        })
      ])
    );
    expect(fake.reminderDeliveries).toEqual([
      {
        dueAt: new Date("2026-05-19T09:00:00.000Z"),
        entryId: "entry_2",
        recipientUserId: result.user.id,
        status: "pending",
        userId: result.user.id
      }
    ]);
  });

  it("reuses the existing personal workspace for later intake operations", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaIntakeRepository(fake.database);
    const input = {
      entries: [
        {
          confidence: 0.9,
          needsConfirmation: false,
          title: "заметка",
          type: "note"
        } satisfies EntryCreateInput
      ],
      rawMessage: {
        inputType: "text",
        rawText: "заметка",
        source: "telegram"
      },
      user: {
        telegramId: "123456"
      }
    } satisfies CreateRawMessageWithEntriesInput;

    await repository.createRawMessageWithEntries(input);
    await repository.createRawMessageWithEntries({
      ...input,
      rawMessage: {
        ...input.rawMessage,
        telegramMessageId: "43",
        telegramUpdateId: "9002"
      }
    });

    expect(fake.workspaces).toHaveLength(1);
    expect(fake.workspaceMembers).toHaveLength(1);
    expect(fake.authIdentities).toHaveLength(1);
    expect(fake.rawMessages.map((message) => message.workspaceId)).toEqual([
      "workspace_1",
      "workspace_1"
    ]);
  });

  it("persists app intake for an existing web session user without creating a Telegram identity", async () => {
    const fake = createFakeDatabase();
    fake.users.push({
      id: "user_google",
      telegramId: null
    });
    const repository = new PrismaIntakeRepository(fake.database);

    const result = await repository.createRawMessageWithEntries({
      user: {
        userId: "user_google",
        timezone: "Europe/Amsterdam",
        defaultCurrency: "EUR",
        language: "ru"
      },
      rawMessage: {
        source: "app",
        inputType: "text",
        rawText: "купить молоко"
      },
      entries: [
        {
          confidence: 0.92,
          needsConfirmation: false,
          title: "молоко",
          type: "shopping_item"
        }
      ]
    } as unknown as CreateRawMessageWithEntriesInput);

    expect(result.user).toEqual({
      id: "user_google",
      telegramId: null
    });
    expect(fake.authIdentities).toEqual([]);
    expect(fake.users).toHaveLength(1);
    expect(fake.workspaces).toEqual([
      {
        id: "workspace_1",
        name: "Nuqora Space",
        ownerUserId: "user_google",
        type: "PERSONAL"
      }
    ]);
    expect(fake.rawMessages[0]).toMatchObject({
      createdById: "user_google",
      inputType: "text",
      rawText: "купить молоко",
      source: "app",
      userId: "user_google",
      workspaceId: "workspace_1"
    });
    expect(fake.entries[0]).toMatchObject({
      createdById: "user_google",
      rawMessageId: "raw_1",
      title: "молоко",
      type: "shopping_item",
      userId: "user_google",
      workspaceId: "workspace_1"
    });
  });

  it("rejects empty entry batches", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaIntakeRepository(fake.database);

    await expect(
      repository.createRawMessageWithEntries({
        user: {
          telegramId: "123456"
        },
        rawMessage: {
          source: "telegram",
          inputType: "text",
          rawText: "empty"
        },
        entries: []
      })
    ).rejects.toThrow("At least one entry is required");
  });
});
