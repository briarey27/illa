CREATE TYPE "UserPlan" AS ENUM ('free', 'pro');
CREATE TYPE "InputSource" AS ENUM ('telegram', 'app');
CREATE TYPE "RawMessageInputType" AS ENUM ('text', 'voice');
CREATE TYPE "EntryType" AS ENUM ('reminder', 'task', 'expense', 'income', 'note', 'idea', 'watchlist', 'shopping_item', 'link', 'unknown');
CREATE TYPE "EntryStatus" AS ENUM ('open', 'done', 'scheduled', 'archived');
CREATE TYPE "ReminderDeliveryStatus" AS ENUM ('pending', 'sent', 'failed', 'cancelled');
CREATE TYPE "AiOperation" AS ENUM ('classify', 'transcribe', 'correction');

CREATE TABLE "users" (
  "id" TEXT NOT NULL,
  "telegramId" TEXT,
  "timezone" TEXT NOT NULL DEFAULT 'Europe/Amsterdam',
  "defaultCurrency" TEXT NOT NULL DEFAULT 'EUR',
  "language" TEXT NOT NULL DEFAULT 'en',
  "plan" "UserPlan" NOT NULL DEFAULT 'free',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "raw_messages" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "source" "InputSource" NOT NULL,
  "telegramUpdateId" TEXT,
  "telegramMessageId" TEXT,
  "inputType" "RawMessageInputType" NOT NULL,
  "rawText" TEXT,
  "transcribedText" TEXT,
  "voiceDurationSec" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "raw_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "entries" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "rawMessageId" TEXT NOT NULL,
  "type" "EntryType" NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "status" "EntryStatus" NOT NULL DEFAULT 'open',
  "occurredAt" TIMESTAMP(3),
  "dueAt" TIMESTAMP(3),
  "amount" DECIMAL(18,2),
  "currency" TEXT,
  "categoryId" TEXT,
  "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  "needsConfirmation" BOOLEAN NOT NULL DEFAULT false,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "categories" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" "EntryType" NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tags" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "entry_tags" (
  "entryId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,

  CONSTRAINT "entry_tags_pkey" PRIMARY KEY ("entryId","tagId")
);

CREATE TABLE "reminder_deliveries" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "ReminderDeliveryStatus" NOT NULL DEFAULT 'pending',
  "dueAt" TIMESTAMP(3) NOT NULL,
  "deliveredAt" TIMESTAMP(3),
  "telegramMessageId" TEXT,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "reminder_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ai_usages" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "rawMessageId" TEXT,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "operation" "AiOperation" NOT NULL,
  "inputTokens" INTEGER,
  "cachedInputTokens" INTEGER,
  "outputTokens" INTEGER,
  "audioSeconds" DECIMAL(10,3),
  "estimatedCostUsd" DECIMAL(12,6),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ai_usages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_quotas" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "messagesUsed" INTEGER NOT NULL DEFAULT 0,
  "voiceSecondsUsed" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "user_quotas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "corrections" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "entryId" TEXT,
  "rawMessageId" TEXT,
  "correctionText" TEXT NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "corrections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_telegramId_key" ON "users"("telegramId");
CREATE UNIQUE INDEX "raw_messages_source_telegramUpdateId_key" ON "raw_messages"("source", "telegramUpdateId");
CREATE UNIQUE INDEX "raw_messages_userId_telegramMessageId_key" ON "raw_messages"("userId", "telegramMessageId");
CREATE INDEX "raw_messages_userId_createdAt_idx" ON "raw_messages"("userId", "createdAt");
CREATE INDEX "entries_userId_type_createdAt_idx" ON "entries"("userId", "type", "createdAt");
CREATE INDEX "entries_userId_dueAt_idx" ON "entries"("userId", "dueAt");
CREATE INDEX "entries_rawMessageId_idx" ON "entries"("rawMessageId");
CREATE UNIQUE INDEX "categories_userId_type_name_key" ON "categories"("userId", "type", "name");
CREATE UNIQUE INDEX "tags_userId_name_key" ON "tags"("userId", "name");
CREATE INDEX "reminder_deliveries_status_dueAt_idx" ON "reminder_deliveries"("status", "dueAt");
CREATE INDEX "reminder_deliveries_userId_dueAt_idx" ON "reminder_deliveries"("userId", "dueAt");
CREATE INDEX "ai_usages_userId_createdAt_idx" ON "ai_usages"("userId", "createdAt");
CREATE INDEX "ai_usages_rawMessageId_idx" ON "ai_usages"("rawMessageId");
CREATE UNIQUE INDEX "user_quotas_userId_periodStart_periodEnd_key" ON "user_quotas"("userId", "periodStart", "periodEnd");
CREATE INDEX "corrections_userId_createdAt_idx" ON "corrections"("userId", "createdAt");
CREATE INDEX "corrections_entryId_idx" ON "corrections"("entryId");
CREATE INDEX "corrections_rawMessageId_idx" ON "corrections"("rawMessageId");

ALTER TABLE "raw_messages" ADD CONSTRAINT "raw_messages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entries" ADD CONSTRAINT "entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entries" ADD CONSTRAINT "entries_rawMessageId_fkey" FOREIGN KEY ("rawMessageId") REFERENCES "raw_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entries" ADD CONSTRAINT "entries_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "categories" ADD CONSTRAINT "categories_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tags" ADD CONSTRAINT "tags_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_usages" ADD CONSTRAINT "ai_usages_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_usages" ADD CONSTRAINT "ai_usages_rawMessageId_fkey" FOREIGN KEY ("rawMessageId") REFERENCES "raw_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_quotas" ADD CONSTRAINT "user_quotas_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_rawMessageId_fkey" FOREIGN KEY ("rawMessageId") REFERENCES "raw_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
