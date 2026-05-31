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

type AuthIdentityDeleteArgs = {
  where: {
    userId_provider: {
      provider: string;
      userId: string;
    };
  };
};

type AuthIdentityFindUniqueArgs = {
  where:
    | {
        provider_providerUserId: {
          provider: string;
          providerUserId: string;
        };
      }
    | {
        userId_provider: {
          provider: string;
          userId: string;
        };
      };
  select: {
    provider?: true;
    providerUserId?: true;
    userId: true;
    user?: {
      select: ReturnType<typeof selectAuthUserFields>;
    };
  };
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

type AuthUserCreateArgs = {
  data: {
    defaultCurrency: string;
    language: string;
    timezone: string;
  };
  select: ReturnType<typeof selectAuthUserFields>;
};

type AuthUserFindUniqueArgs = {
  where: {
    id: string;
  };
  select: ReturnType<typeof selectAuthUserFields>;
};

export type AuthIdentitySummary = {
  provider: string;
  providerUserId: string;
};

type AuthIdentityWithUser = {
  provider?: string;
  providerUserId?: string;
  userId: string;
  user?: AuthUserRecord;
};

type WorkspaceRecord = {
  id: string;
};

export type AuthDatabaseClient = {
  authIdentity: {
    delete(args: AuthIdentityDeleteArgs): Promise<unknown>;
    findMany(args: AuthIdentityFindManyArgs): Promise<AuthIdentitySummary[]>;
    findUnique(args: AuthIdentityFindUniqueArgs): Promise<AuthIdentityWithUser | null>;
    upsert(args: AuthIdentityUpsertArgs): Promise<unknown>;
  };
  user: {
    create(args: AuthUserCreateArgs): Promise<AuthUserRecord>;
    findUnique(args: AuthUserFindUniqueArgs): Promise<AuthUserRecord | null>;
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

export type GoogleAuthUserInput = {
  email: string | null;
  emailVerified: boolean;
  firstName: string | null;
  googleSubject: string;
  linkedUserId?: string;
};

export type AuthUser = {
  firstName: string | null;
  id: string;
  telegramId: string | null;
};

export class AuthIdentityConflictError extends Error {
  constructor(message = "auth identity is already linked") {
    super(message);
    this.name = "AuthIdentityConflictError";
  }
}

export class AuthIdentityRemovalError extends Error {
  constructor(
    public readonly reason: "last_identity" | "not_found",
    message = reason === "last_identity"
      ? "cannot unlink the last auth identity"
      : "auth identity is not linked"
  ) {
    super(message);
    this.name = "AuthIdentityRemovalError";
  }
}

export class PrismaAuthRepository {
  constructor(private readonly database: AuthDatabaseClient) {}

  async deleteAuthIdentity(input: {
    provider: string;
    userId: string;
  }): Promise<AuthIdentitySummary[]> {
    const identities = await this.listAuthIdentities(input.userId);
    const targetIdentity = identities.find(
      (identity) => identity.provider === input.provider
    );

    if (!targetIdentity) {
      throw new AuthIdentityRemovalError("not_found");
    }

    if (identities.length <= 1) {
      throw new AuthIdentityRemovalError("last_identity");
    }

    await this.database.authIdentity.delete({
      where: {
        userId_provider: {
          provider: input.provider,
          userId: input.userId
        }
      }
    });

    return this.listAuthIdentities(input.userId);
  }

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

    await this.ensurePersonalWorkspace(user.id, `${input.telegramId}'s Space`);

    return {
      firstName: input.firstName,
      id: user.id,
      telegramId: user.telegramId
    };
  }

  async upsertGoogleUser(input: GoogleAuthUserInput): Promise<AuthUser> {
    const user = input.linkedUserId
      ? await this.linkGoogleIdentity({
          ...input,
          linkedUserId: input.linkedUserId
        })
      : await this.findOrCreateGoogleUser(input);

    await this.ensurePersonalWorkspace(
      user.id,
      `${input.email ?? input.googleSubject}'s Space`
    );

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

  private async findOrCreateGoogleUser(
    input: GoogleAuthUserInput
  ): Promise<AuthUserRecord> {
    const existingIdentity = await this.findGoogleIdentity(input.googleSubject);

    if (existingIdentity?.user) {
      return existingIdentity.user;
    }

    const user = await this.database.user.create({
      data: {
        defaultCurrency: "EUR",
        language: "unknown",
        timezone: "Europe/Amsterdam"
      },
      select: selectAuthUserFields()
    });

    await this.upsertGoogleIdentity(input.googleSubject, user.id);

    return user;
  }

  private async linkGoogleIdentity(
    input: GoogleAuthUserInput & { linkedUserId: string }
  ): Promise<AuthUserRecord> {
    const [existingGoogleIdentity, existingUserGoogleIdentity, user] =
      await Promise.all([
        this.findGoogleIdentity(input.googleSubject),
        this.database.authIdentity.findUnique({
          where: {
            userId_provider: {
              provider: "google",
              userId: input.linkedUserId
            }
          },
          select: {
            providerUserId: true,
            userId: true
          }
        }),
        this.database.user.findUnique({
          where: {
            id: input.linkedUserId
          },
          select: selectAuthUserFields()
        })
      ]);

    if (!user) {
      throw new AuthIdentityConflictError("session user was not found");
    }

    if (
      existingGoogleIdentity &&
      existingGoogleIdentity.userId !== input.linkedUserId
    ) {
      throw new AuthIdentityConflictError();
    }

    if (
      existingUserGoogleIdentity?.providerUserId &&
      existingUserGoogleIdentity.providerUserId !== input.googleSubject
    ) {
      throw new AuthIdentityConflictError("user already has a Google identity");
    }

    await this.upsertGoogleIdentity(input.googleSubject, user.id);

    return user;
  }

  private async findGoogleIdentity(
    googleSubject: string
  ): Promise<AuthIdentityWithUser | null> {
    return this.database.authIdentity.findUnique({
      where: {
        provider_providerUserId: {
          provider: "google",
          providerUserId: googleSubject
        }
      },
      select: {
        user: {
          select: selectAuthUserFields()
        },
        userId: true
      }
    });
  }

  private async upsertGoogleIdentity(
    googleSubject: string,
    userId: string
  ): Promise<void> {
    await this.database.authIdentity.upsert({
      where: {
        provider_providerUserId: {
          provider: "google",
          providerUserId: googleSubject
        }
      },
      create: {
        provider: "google",
        providerUserId: googleSubject,
        userId
      },
      update: {}
    });
  }

  private async ensurePersonalWorkspace(
    userId: string,
    name: string
  ): Promise<void> {
    const workspace = await this.database.workspace.upsert({
      where: {
        ownerUserId_type: {
          ownerUserId: userId,
          type: "PERSONAL"
        }
      },
      create: {
        name,
        ownerUserId: userId,
        type: "PERSONAL"
      },
      update: {}
    });

    await this.database.workspaceMember.upsert({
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
  }
}

function selectAuthUserFields() {
  return {
    id: true,
    telegramId: true
  } as const;
}
