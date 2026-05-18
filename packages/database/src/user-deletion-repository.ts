type UserRecord = {
  id: string;
  telegramId: string | null;
};

type UserFindUniqueArgs = {
  where: {
    telegramId: string;
  };
};

type UserDeleteArgs = {
  where: {
    id: string;
  };
};

export type UserDeletionTransactionClient = {
  user: {
    findUnique(args: UserFindUniqueArgs): Promise<UserRecord | null>;
    delete(args: UserDeleteArgs): Promise<unknown>;
  };
};

export type UserDeletionDatabaseClient = {
  $transaction<T>(
    callback: (transaction: UserDeletionTransactionClient) => Promise<T>
  ): Promise<T>;
};

export class PrismaUserDeletionRepository {
  constructor(private readonly database: UserDeletionDatabaseClient) {}

  async deleteByTelegramId(telegramId: string): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const user = await transaction.user.findUnique({
        where: {
          telegramId
        }
      });

      if (!user) {
        return false;
      }

      await transaction.user.delete({
        where: {
          id: user.id
        }
      });

      return true;
    });
  }
}
