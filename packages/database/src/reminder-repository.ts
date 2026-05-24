import { type ReminderDeliveryRecord } from "./types.js";

type ReminderDeliveryFindManyArgs = {
  where: {
    status: "pending";
    dueAt: {
      lte: Date;
    };
  };
  orderBy: {
    dueAt: "asc";
  };
  take: number;
  include: {
    entry: {
      select: {
        id: true;
        title: true;
      };
    };
    recipientUser: {
      select: {
        id: true;
        telegramId: true;
      };
    };
    user: {
      select: {
        id: true;
        telegramId: true;
      };
    };
  };
};

type ReminderDeliveryUpdateArgs = {
  where: {
    id: string;
  };
  data: Partial<ReminderDeliveryRecord>;
};

export type ReminderDatabaseClient = {
  reminderDelivery: {
    findMany(args: ReminderDeliveryFindManyArgs): Promise<ReminderDeliveryRecord[]>;
    update(args: ReminderDeliveryUpdateArgs): Promise<ReminderDeliveryRecord>;
  };
};

export class PrismaReminderRepository {
  constructor(private readonly database: ReminderDatabaseClient) {}

  async findDuePending(now: Date, limit: number): Promise<ReminderDeliveryRecord[]> {
    return this.database.reminderDelivery.findMany({
      where: {
        status: "pending",
        dueAt: {
          lte: now
        }
      },
      orderBy: {
        dueAt: "asc"
      },
      take: limit,
      include: {
        entry: {
          select: {
            id: true,
            title: true
          }
        },
        recipientUser: {
          select: {
            id: true,
            telegramId: true
          }
        },
        user: {
          select: {
            id: true,
            telegramId: true
          }
        }
      }
    });
  }

  async markSent(
    id: string,
    input: { deliveredAt: Date; telegramMessageId: string | null }
  ): Promise<void> {
    await this.database.reminderDelivery.update({
      where: {
        id
      },
      data: {
        deliveredAt: input.deliveredAt,
        error: null,
        status: "sent",
        telegramMessageId: input.telegramMessageId
      }
    });
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.database.reminderDelivery.update({
      where: {
        id
      },
      data: {
        error,
        status: "failed"
      }
    });
  }
}
