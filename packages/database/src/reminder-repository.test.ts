import { describe, expect, it } from "vitest";

import {
  type ReminderDatabaseClient,
  PrismaReminderRepository
} from "./reminder-repository.js";
import { type ReminderDeliveryRecord } from "./types.js";

function createFakeReminderDatabase(
  deliveries: ReminderDeliveryRecord[]
): ReminderDatabaseClient {
  return {
    reminderDelivery: {
      async findMany(args) {
        return deliveries
          .filter(
            (delivery) =>
              delivery.status === args.where.status &&
              delivery.dueAt <= args.where.dueAt.lte
          )
          .sort((left, right) => left.dueAt.getTime() - right.dueAt.getTime())
          .slice(0, args.take);
      },
      async update(args) {
        const delivery = deliveries.find((item) => item.id === args.where.id);

        if (!delivery) {
          throw new Error(`Reminder delivery ${args.where.id} not found`);
        }

        Object.assign(delivery, args.data);
        return delivery;
      }
    }
  };
}

function createDelivery(
  overrides: Partial<ReminderDeliveryRecord>
): ReminderDeliveryRecord {
  return {
    dueAt: new Date("2026-05-18T10:00:00.000Z"),
    entry: {
      id: "entry_1",
      title: "позвонить врачу"
    },
    entryId: "entry_1",
    error: null,
    id: "delivery_1",
    recipientUser: {
      id: "user_1",
      telegramId: "70001"
    },
    recipientUserId: "user_1",
    status: "pending",
    telegramMessageId: null,
    user: {
      id: "user_1",
      telegramId: "70001"
    },
    userId: "user_1",
    ...overrides
  };
}

describe("PrismaReminderRepository", () => {
  it("finds only pending reminders due at or before the provided time", async () => {
    const due = createDelivery({ id: "due", dueAt: new Date("2026-05-18T10:00:00.000Z") });
    const future = createDelivery({
      id: "future",
      dueAt: new Date("2026-05-18T10:01:00.000Z")
    });
    const sent = createDelivery({
      id: "sent",
      dueAt: new Date("2026-05-18T09:59:00.000Z"),
      status: "sent"
    });
    const repository = new PrismaReminderRepository(
      createFakeReminderDatabase([future, sent, due])
    );

    await expect(
      repository.findDuePending(new Date("2026-05-18T10:00:00.000Z"), 10)
    ).resolves.toEqual([due]);
  });

  it("marks reminder deliveries as sent", async () => {
    const delivery = createDelivery({ id: "delivery_1" });
    const repository = new PrismaReminderRepository(createFakeReminderDatabase([delivery]));
    const deliveredAt = new Date("2026-05-18T10:00:01.000Z");

    await repository.markSent("delivery_1", {
      deliveredAt,
      telegramMessageId: "telegram_777"
    });

    expect(delivery).toMatchObject({
      deliveredAt,
      error: null,
      status: "sent",
      telegramMessageId: "telegram_777"
    });
  });

  it("marks reminder deliveries as failed", async () => {
    const delivery = createDelivery({ id: "delivery_1" });
    const repository = new PrismaReminderRepository(createFakeReminderDatabase([delivery]));

    await repository.markFailed("delivery_1", "Telegram send failed");

    expect(delivery).toMatchObject({
      error: "Telegram send failed",
      status: "failed"
    });
  });
});
