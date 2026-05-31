type AuthUserUpsertArgs = {
  where: {
    telegramId: string;
  };
  create: {
    defaultCurrency: string;
    language: string;
    telegramId: string;
    timezone: string;
  };
  update: Record<string, never>;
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

type AuthIdentityFindManyArgs = {
  where: {
    userId: string;
  };
  select: {
    provider: true;
    providerUserId: true;
  };
};

type WorkspaceUpsertArgs = {
  where: {
    ownerUserId_type: {
      ownerUserId: string;
      type: "PERSONAL";
    };
  };
  create: {
    name: string;
    ownerUserId: string;
    type: "PERSONAL";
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
    role: "OWNER";
    userId: string;
    workspaceId: string;
  };
  update: Record<string, never>;
};

type AuthUserRecord = {
  id: string;
  telegramId: string | null;
};

export type AuthIdentitySummary = {
  provider: string;
  providerUserId: string;
};

type WorkspaceRecord = {
  id: string;
};

export type AuthDatabaseClient = {
  authIdentity: {
    findMany(args: AuthIdentityFindManyArgs): Promise<AuthIdentitySummary[]>;
    upsert(args: AuthIdentityUpsertArgs): Promise<unknown>;
  };
  user: {
    upsert(args: AuthUserUpsertArgs): Promise<AuthUserRecord>;
  };
  workspace: {
    upsert(args: WorkspaceUpsertArgs): Promise<WorkspaceRecord>;
  };
  workspaceMember: {
    upsert(args: WorkspaceMemberUpsertArgs): Promise<unknown>;
  };
};

export type TelegramAuthUserInput = {
  firstName: string | null;
  telegramId: string;
};

export type AuthUser = {
  firstName: string | null;
  id: string;
  telegramId: string | null;
};

export class PrismaAuthRepository {
  constructor(private readonly database: AuthDatabaseClient) {}

  async upsertTelegramUser(
    input: TelegramAuthUserInput
  ): Promise<AuthUser> {
    const user = await this.database.user.upsert({
      where: {
        telegramId: input.telegramId
      },
      create: {
        defaultCurrency: "EUR",
        language: "unknown",
        telegramId: input.telegramId,
        timezone: "Europe/Amsterdam"
      },
      update: {}
    });

    await this.database.authIdentity.upsert({
      where: {
        provider_providerUserId: {
          provider: "telegram",
          providerUserId: input.telegramId
        }
      },
      create: {
        provider: "telegram",
        providerUserId: input.telegramId,
        userId: user.id
      },
      update: {}
    });

    const workspace = await this.database.workspace.upsert({
      where: {
        ownerUserId_type: {
          ownerUserId: user.id,
          type: "PERSONAL"
        }
      },
      create: {
        name: `${input.telegramId}'s Space`,
        ownerUserId: user.id,
        type: "PERSONAL"
      },
      update: {}
    });

    await this.database.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          userId: user.id,
          workspaceId: workspace.id
        }
      },
      create: {
        role: "OWNER",
        userId: user.id,
        workspaceId: workspace.id
      },
      update: {}
    });

    return {
      firstName: input.firstName,
      id: user.id,
      telegramId: user.telegramId
    };
  }

  async listAuthIdentities(userId: string): Promise<AuthIdentitySummary[]> {
    return this.database.authIdentity.findMany({
      where: {
        userId
      },
      select: {
        provider: true,
        providerUserId: true
      }
    });
  }
}
