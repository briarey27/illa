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

type WorkspaceType = "PERSONAL";
type WorkspaceRole = "OWNER" | "MEMBER";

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

type UserFindUniqueArgs = {
  where: {
    id: string;
  };
};

type AuthIdentityUpsertArgs = {
  where: {
    provider_providerUserId: {
      provider: string;
      providerUserId: string;
    };
  };
  create: {
    provider: string;
    providerUserId: string;
    userId: string;
  };
  update: Record<string, never>;
};

type WorkspaceRecord = {
  id: string;
};

type WorkspaceUpsertArgs = {
  where: {
    ownerUserId_type: {
      ownerUserId: string;
      type: WorkspaceType;
    };
  };
  create: {
    name: string;
    ownerUserId: string;
    type: WorkspaceType;
  };
  update: Record<string, never>;
};

type WorkspaceMemberUpsertArgs = {
  where: {
    workspaceId_userId: {
      userId: string;
      workspaceId: string;
    };
  };
  create: {
    role: WorkspaceRole;
    userId: string;
    workspaceId: string;
  };
  update: Record<string, never>;
};

type RawMessageCreateArgs = {
  data: RawMessageCreateInput & {
    createdById: string;
    userId: string;
    workspaceId: string;
  };
};

type EntryCreateArgs = {
  data: EntryCreateInput & {
    createdById: string;
    userId: string;
    rawMessageId: string;
    workspaceId: string;
  };
};

type ReminderDeliveryCreateArgs = {
  data: ReminderDeliveryCreateInput;
};

export type IntakeTransactionClient = {
  authIdentity: {
    upsert(args: AuthIdentityUpsertArgs): Promise<unknown>;
  };
  user: {
    findUnique(args: UserFindUniqueArgs): Promise<PersistedUser | null>;
    upsert(args: UserUpsertArgs): Promise<PersistedUser>;
  };
  workspace: {
    upsert(args: WorkspaceUpsertArgs): Promise<WorkspaceRecord>;
  };
  workspaceMember: {
    upsert(args: WorkspaceMemberUpsertArgs): Promise<unknown>;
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
      const user = await this.resolveUser(transaction, input.user);
      const workspace = await this.ensurePersonalWorkspace(
        transaction,
        user.id,
        input.user.telegramId ? `${input.user.telegramId}'s Space` : "Nuqora Space",
        input.user.telegramId
      );

      const rawMessage = await transaction.rawMessage.create({
        data: {
          ...input.rawMessage,
          createdById: user.id,
          userId: user.id,
          workspaceId: workspace.id
        }
      });

      const entries = await Promise.all(
        input.entries.map((entry) =>
          this.createEntry(
            transaction,
            user.id,
            workspace.id,
            rawMessage.id,
            entry
          )
        )
      );

      return {
        user,
        rawMessage,
        entries
      };
    });
  }

  private async resolveUser(
    transaction: IntakeTransactionClient,
    inputUser: CreateRawMessageWithEntriesInput["user"]
  ): Promise<PersistedUser> {
    if (inputUser.userId) {
      const user = await transaction.user.findUnique({
        where: {
          id: inputUser.userId
        }
      });

      if (!user) {
        throw new Error("Intake user was not found");
      }

      return user;
    }

    if (!inputUser.telegramId) {
      throw new Error("Either userId or telegramId is required");
    }

    return transaction.user.upsert({
      where: {
        telegramId: inputUser.telegramId
      },
      create: {
        telegramId: inputUser.telegramId,
        timezone: inputUser.timezone ?? "Europe/Amsterdam",
        defaultCurrency: inputUser.defaultCurrency ?? "EUR",
        language: inputUser.language
      },
      update: {
        timezone: inputUser.timezone,
        defaultCurrency: inputUser.defaultCurrency,
        language: inputUser.language
      }
    });
  }

  private async createEntry(
    transaction: IntakeTransactionClient,
    userId: string,
    workspaceId: string,
    rawMessageId: string,
    entry: EntryCreateInput
  ): Promise<PersistedEntry> {
    const persistedEntry = await transaction.entry.create({
      data: {
        ...entry,
        createdById: userId,
        userId,
        rawMessageId,
        workspaceId
      }
    });

    if (entry.type === "reminder" && entry.dueAt) {
      await transaction.reminderDelivery.create({
        data: {
          dueAt: entry.dueAt,
          entryId: persistedEntry.id,
          recipientUserId: userId,
          status: "pending",
          userId
        }
      });
    }

    return persistedEntry;
  }

  private async ensurePersonalWorkspace(
    transaction: IntakeTransactionClient,
    userId: string,
    workspaceName: string,
    telegramId?: string
  ): Promise<WorkspaceRecord> {
    if (telegramId) {
      await transaction.authIdentity.upsert({
        where: {
          provider_providerUserId: {
            provider: "telegram",
            providerUserId: telegramId
          }
        },
        create: {
          provider: "telegram",
          providerUserId: telegramId,
          userId
        },
        update: {}
      });
    }

    const workspace = await transaction.workspace.upsert({
      where: {
        ownerUserId_type: {
          ownerUserId: userId,
          type: "PERSONAL"
        }
      },
      create: {
        name: workspaceName,
        ownerUserId: userId,
        type: "PERSONAL"
      },
      update: {}
    });

    await transaction.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          userId,
          workspaceId: workspace.id
        }
      },
      create: {
        role: "OWNER",
        userId,
        workspaceId: workspace.id
      },
      update: {}
    });

    return workspace;
  }
}
