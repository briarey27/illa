import { describe, expect, it } from "vitest";

import { PrismaAuthRepository, type AuthDatabaseClient } from "./auth-repository.js";

function createFakeDatabase(): {
  authIdentities: Array<{
    provider: string;
    providerUserId: string;
    userId: string;
  }>;
  database: AuthDatabaseClient;
  users: Array<{ id: string; telegramId: string | null }>;
  workspaceMembers: unknown[];
  workspaces: Array<{ id: string; ownerUserId?: string; type?: string }>;
} {
  const users: Array<{ id: string; telegramId: string | null }> = [];
  const authIdentities: Array<{
    provider: string;
    providerUserId: string;
    userId: string;
  }> = [];
  const workspaces: Array<{ id: string; ownerUserId?: string; type?: string }> = [];
  const workspaceMembers: unknown[] = [];

  return {
    database: {
      authIdentity: {
        async delete(args) {
          const index = authIdentities.findIndex(
            (identity) =>
              identity.provider === args.where.userId_provider.provider &&
              identity.userId === args.where.userId_provider.userId
          );

          if (index >= 0) {
            authIdentities.splice(index, 1);
          }
        },
        async findMany(args) {
          return authIdentities
            .filter((identity) => identity.userId === args.where.userId)
            .map((identity) => ({
              provider: identity.provider,
              providerUserId: identity.providerUserId
            }));
        },
        async findUnique(args) {
          const where = args.where;

          if ("provider_providerUserId" in where) {
            const identity = authIdentities.find(
              (item) =>
                item.provider === where.provider_providerUserId.provider &&
                item.providerUserId ===
                  where.provider_providerUserId.providerUserId
            );

            return identity
              ? {
                  ...identity,
                  user: users.find((user) => user.id === identity.userId)
                }
              : null;
          }

          const identity = authIdentities.find(
            (item) =>
              item.provider === where.userId_provider.provider &&
              item.userId === where.userId_provider.userId
          );

          return identity ?? null;
        },
        async upsert(args) {
          const existing = authIdentities.find(
            (identity) =>
              identity.provider === args.where.provider_providerUserId.provider &&
              identity.providerUserId ===
                args.where.provider_providerUserId.providerUserId
          );

          if (!existing) {
            authIdentities.push(args.create);
          }
        }
      },
      user: {
        async create(_args) {
          const user = {
            id: `user_${users.length + 1}`,
            telegramId: null
          };
          users.push(user);
          return user;
        },
        async findUnique(args) {
          return users.find((user) => user.id === args.where.id) ?? null;
        },
        async upsert(args) {
          const existing = users.find(
            (user) => user.telegramId === args.where.telegramId
          );

          if (existing) {
            return existing;
          }

          const user = {
            id: "user_1",
            telegramId: args.create.telegramId
          };
          users.push(user);
          return user;
        }
      },
      workspace: {
        async upsert(args) {
          const existing = workspaces.find(
            (workspace) =>
              workspace.ownerUserId === args.where.ownerUserId_type.ownerUserId &&
              workspace.type === args.where.ownerUserId_type.type
          );

          if (existing) {
            return existing;
          }

          const workspace = {
            id: "workspace_1",
            ownerUserId: args.create.ownerUserId,
            type: args.create.type
          };
          workspaces.push(workspace);
          return workspace;
        }
      },
      workspaceMember: {
        async upsert(args) {
          workspaceMembers.push(args.create);
        }
      }
    },
    users,
    authIdentities,
    workspaceMembers,
    workspaces
  };
}

describe("PrismaAuthRepository", () => {
  it("upserts Telegram user, auth identity, personal workspace, and owner membership", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaAuthRepository(fake.database);

    await expect(
      repository.upsertTelegramUser({
        firstName: "Slava",
        telegramId: "70001"
      })
    ).resolves.toEqual({
      firstName: "Slava",
      id: "user_1",
      telegramId: "70001"
    });

    expect(fake.users).toEqual([
      {
        id: "user_1",
        telegramId: "70001"
      }
    ]);
    expect(fake.authIdentities).toEqual([
      {
        provider: "telegram",
        providerUserId: "70001",
        userId: "user_1"
      }
    ]);
    expect(fake.workspaces).toEqual([
      {
        id: "workspace_1",
        ownerUserId: "user_1",
        type: "PERSONAL"
      }
    ]);
    expect(fake.workspaceMembers).toEqual([
      {
        role: "OWNER",
        userId: "user_1",
        workspaceId: "workspace_1"
      }
    ]);

    await expect(repository.listAuthIdentities("user_1")).resolves.toEqual([
      {
        provider: "telegram",
        providerUserId: "70001"
      }
    ]);
  });

  it("creates a Google-only user and auth identity", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaAuthRepository(fake.database);

    await expect(
      repository.upsertGoogleUser({
        email: "slava@example.com",
        emailVerified: true,
        firstName: "Slava",
        googleSubject: "google_123"
      })
    ).resolves.toEqual({
      firstName: "Slava",
      id: "user_1",
      telegramId: null
    });

    expect(fake.authIdentities).toEqual([
      {
        provider: "google",
        providerUserId: "google_123",
        userId: "user_1"
      }
    ]);
    expect(fake.workspaces).toEqual([
      {
        id: "workspace_1",
        ownerUserId: "user_1",
        type: "PERSONAL"
      }
    ]);
  });

  it("links a Google identity to an existing Telegram user", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaAuthRepository(fake.database);

    await repository.upsertTelegramUser({
      firstName: "Slava",
      telegramId: "70001"
    });

    await expect(
      repository.upsertGoogleUser({
        email: "slava@example.com",
        emailVerified: true,
        firstName: "Slava",
        googleSubject: "google_123",
        linkedUserId: "user_1"
      })
    ).resolves.toEqual({
      firstName: "Slava",
      id: "user_1",
      telegramId: "70001"
    });

    expect(fake.authIdentities).toEqual([
      {
        provider: "telegram",
        providerUserId: "70001",
        userId: "user_1"
      },
      {
        provider: "google",
        providerUserId: "google_123",
        userId: "user_1"
      }
    ]);
  });

  it("deletes a linked auth identity when another sign-in method remains", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaAuthRepository(fake.database);

    await repository.upsertTelegramUser({
      firstName: "Slava",
      telegramId: "70001"
    });
    await repository.upsertGoogleUser({
      email: "slava@example.com",
      emailVerified: true,
      firstName: "Slava",
      googleSubject: "google_123",
      linkedUserId: "user_1"
    });

    await expect(
      repository.deleteAuthIdentity({
        provider: "google",
        userId: "user_1"
      })
    ).resolves.toEqual([
      {
        provider: "telegram",
        providerUserId: "70001"
      }
    ]);
    expect(fake.authIdentities).toEqual([
      {
        provider: "telegram",
        providerUserId: "70001",
        userId: "user_1"
      }
    ]);
  });

  it("rejects deleting the last auth identity", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaAuthRepository(fake.database);

    await repository.upsertGoogleUser({
      email: "slava@example.com",
      emailVerified: true,
      firstName: "Slava",
      googleSubject: "google_123"
    });

    await expect(
      repository.deleteAuthIdentity({
        provider: "google",
        userId: "user_1"
      })
    ).rejects.toMatchObject({
      message: "cannot unlink the last auth identity",
      name: "AuthIdentityRemovalError"
    });
    expect(fake.authIdentities).toEqual([
      {
        provider: "google",
        providerUserId: "google_123",
        userId: "user_1"
      }
    ]);
  });
});
