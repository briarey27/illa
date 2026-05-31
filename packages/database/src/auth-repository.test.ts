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
        async findMany(args) {
          return authIdentities
            .filter((identity) => identity.userId === args.where.userId)
            .map((identity) => ({
              provider: identity.provider,
              providerUserId: identity.providerUserId
            }));
        },
        async upsert(args) {
          authIdentities.push(args.create);
        }
      },
      user: {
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
});
