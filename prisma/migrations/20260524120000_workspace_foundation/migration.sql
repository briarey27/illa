CREATE TYPE "WorkspaceType" AS ENUM ('PERSONAL');
CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'MEMBER');

CREATE TABLE "auth_identities" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "providerUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "auth_identities_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspaces" (
  "id" TEXT NOT NULL,
  "type" "WorkspaceType" NOT NULL,
  "name" TEXT NOT NULL,
  "ownerUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspace_members" (
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "WorkspaceRole" NOT NULL DEFAULT 'MEMBER',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("workspaceId", "userId")
);

ALTER TABLE "raw_messages" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "raw_messages" ADD COLUMN "createdById" TEXT;
ALTER TABLE "entries" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "entries" ADD COLUMN "createdById" TEXT;
ALTER TABLE "categories" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "reminder_deliveries" ADD COLUMN "recipientUserId" TEXT;

INSERT INTO "auth_identities" (
  "id",
  "userId",
  "provider",
  "providerUserId",
  "createdAt",
  "updatedAt"
)
SELECT
  'auth_telegram_' || "id",
  "id",
  'telegram',
  "telegramId",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "users"
WHERE "telegramId" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO "workspaces" (
  "id",
  "type",
  "name",
  "ownerUserId",
  "createdAt",
  "updatedAt"
)
SELECT
  'workspace_' || "id",
  'PERSONAL',
  COALESCE("telegramId", "id") || '''s Space',
  "id",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "users"
ON CONFLICT DO NOTHING;

INSERT INTO "workspace_members" (
  "workspaceId",
  "userId",
  "role",
  "createdAt",
  "updatedAt"
)
SELECT
  "workspaces"."id",
  "users"."id",
  'OWNER',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "users"
JOIN "workspaces"
  ON "workspaces"."ownerUserId" = "users"."id"
 AND "workspaces"."type" = 'PERSONAL'
ON CONFLICT DO NOTHING;

UPDATE "raw_messages"
SET
  "workspaceId" = "workspaces"."id",
  "createdById" = "raw_messages"."userId"
FROM "workspaces"
WHERE "workspaces"."ownerUserId" = "raw_messages"."userId"
  AND "workspaces"."type" = 'PERSONAL';

UPDATE "entries"
SET
  "workspaceId" = "raw_messages"."workspaceId",
  "createdById" = "entries"."userId"
FROM "raw_messages"
WHERE "entries"."rawMessageId" = "raw_messages"."id";

UPDATE "categories"
SET "workspaceId" = "workspaces"."id"
FROM "workspaces"
WHERE "workspaces"."ownerUserId" = "categories"."userId"
  AND "workspaces"."type" = 'PERSONAL';

UPDATE "reminder_deliveries"
SET "recipientUserId" = "userId";

ALTER TABLE "raw_messages" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "raw_messages" ALTER COLUMN "createdById" SET NOT NULL;
ALTER TABLE "entries" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "entries" ALTER COLUMN "createdById" SET NOT NULL;
ALTER TABLE "categories" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "reminder_deliveries" ALTER COLUMN "recipientUserId" SET NOT NULL;

CREATE UNIQUE INDEX "auth_identities_provider_providerUserId_key" ON "auth_identities"("provider", "providerUserId");
CREATE UNIQUE INDEX "auth_identities_userId_provider_key" ON "auth_identities"("userId", "provider");
CREATE INDEX "auth_identities_userId_idx" ON "auth_identities"("userId");
CREATE UNIQUE INDEX "workspaces_ownerUserId_type_key" ON "workspaces"("ownerUserId", "type");
CREATE INDEX "workspaces_ownerUserId_idx" ON "workspaces"("ownerUserId");
CREATE INDEX "workspace_members_userId_idx" ON "workspace_members"("userId");
CREATE INDEX "raw_messages_workspaceId_createdAt_idx" ON "raw_messages"("workspaceId", "createdAt");
CREATE INDEX "raw_messages_createdById_idx" ON "raw_messages"("createdById");
CREATE INDEX "entries_workspaceId_type_createdAt_idx" ON "entries"("workspaceId", "type", "createdAt");
CREATE INDEX "entries_workspaceId_dueAt_idx" ON "entries"("workspaceId", "dueAt");
CREATE INDEX "entries_createdById_idx" ON "entries"("createdById");
CREATE UNIQUE INDEX "categories_workspaceId_type_name_key" ON "categories"("workspaceId", "type", "name");
CREATE INDEX "reminder_deliveries_recipientUserId_dueAt_idx" ON "reminder_deliveries"("recipientUserId", "dueAt");

ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "raw_messages" ADD CONSTRAINT "raw_messages_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "raw_messages" ADD CONSTRAINT "raw_messages_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entries" ADD CONSTRAINT "entries_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entries" ADD CONSTRAINT "entries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "categories" ADD CONSTRAINT "categories_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
