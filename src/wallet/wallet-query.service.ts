import { Injectable } from '@nestjs/common';
import type { Account, Prisma, User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TransactionsArgs } from './wallet.args.js';
import type { MonthlyStatsModel, TransactionModel } from './wallet.models.js';

export interface AccountFunds {
  accountId: number;
  balance: Prisma.Decimal;
  available: Prisma.Decimal;
}

@Injectable()
export class WalletQueryService {
  constructor(private readonly prisma: PrismaService) {}

  findUser(name: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { name } });
  }

  findAccounts(userId: number): Promise<Account[]> {
    return this.prisma.account.findMany({
      where: { userId },
      orderBy: { id: 'asc' },
    });
  }

  getFunds(
    accountIds: readonly number[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<AccountFunds[]> {
    return db.$queryRaw<AccountFunds[]>`
      WITH ids AS (SELECT unnest(${[...accountIds]}::int[]) AS id),
      incoming AS (
        SELECT t.account_to AS id, SUM(t.amount) AS total
        FROM transactions t
        WHERE t.account_to IN (SELECT id FROM ids) AND t.status = 'COMPLETED'
        GROUP BY t.account_to
      ),
      outgoing AS (
        SELECT
          t.account_from AS id,
          SUM(t.amount) FILTER (WHERE t.status = 'COMPLETED') AS total,
          SUM(t.amount) FILTER (
            WHERE t.status = 'HELD' AND NOT EXISTS (
              SELECT 1 FROM transactions child
              WHERE child.parent_id = t.id AND child.status <> 'HELD'
            )
          ) AS held
        FROM transactions t
        WHERE t.account_from IN (SELECT id FROM ids)
        GROUP BY t.account_from
      )
      SELECT
        ids.id AS "accountId",
        COALESCE(i.total, 0) - COALESCE(o.total, 0) AS balance,
        COALESCE(i.total, 0) - COALESCE(o.total, 0) - COALESCE(o.held, 0)
          AS available
      FROM ids
      LEFT JOIN incoming i ON i.id = ids.id
      LEFT JOIN outgoing o ON o.id = ids.id
    `;
  }


  getTransactions(
    accountIds: readonly number[],
    { statuses, limit, offset }: TransactionsArgs,
  ): Promise<(TransactionModel & { accountId: number })[]> {
    return this.prisma.$queryRaw<(TransactionModel & { accountId: number })[]>`
      SELECT
        a.id AS "accountId",
        t.id,
        CASE WHEN t.account_to = a.id THEN t.amount ELSE -t.amount END
          AS amount,
        t.status,
        t.created_at AS "createdAt"
      FROM unnest(${[...accountIds]}::int[]) AS a(id)
      CROSS JOIN LATERAL (
        SELECT * FROM transactions
        WHERE (account_from = a.id OR account_to = a.id)
          AND status = ANY(${statuses}::text[]::transaction_status[])
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit}::int OFFSET ${offset}::int
      ) t
      ORDER BY a.id, t.created_at DESC, t.id DESC
    `;
  }


  getMonthlyStats(userId: number): Promise<MonthlyStatsModel[]> {
    return this.prisma.$queryRaw<MonthlyStatsModel[]>`
      WITH RECURSIVE own AS (
        SELECT id, currency FROM accounts WHERE user_id = ${userId}
      ),
      entries AS (
        SELECT t.id, t.parent_id, t.created_at, own.currency, t.amount
        FROM transactions t JOIN own ON own.id = t.account_to
        WHERE t.status = 'COMPLETED'
          AND (t.account_from IS NULL
            OR t.account_from NOT IN (SELECT id FROM own))
        UNION ALL
        SELECT t.id, t.parent_id, t.created_at, own.currency, -t.amount
        FROM transactions t JOIN own ON own.id = t.account_from
        WHERE t.status = 'COMPLETED'
          AND (t.account_to IS NULL
            OR t.account_to NOT IN (SELECT id FROM own))
      ),
      chain AS (
        SELECT id, id AS root_id, parent_id FROM entries
        UNION
        SELECT chain.id, p.id, p.parent_id
        FROM chain JOIN transactions p ON p.id = chain.parent_id
      ),
      categorized AS (
        SELECT e.*, root.account_from IN (SELECT id FROM own) AS is_expense
        FROM entries e
        JOIN chain ON chain.id = e.id AND chain.parent_id IS NULL
        JOIN transactions root ON root.id = chain.root_id
      )
      SELECT
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month,
        currency,
        COALESCE(SUM(amount) FILTER (WHERE is_expense IS NOT TRUE), 0)
          AS income,
        COALESCE(-SUM(amount) FILTER (WHERE is_expense), 0) AS expense,
        COUNT(*)::int AS count
      FROM categorized
      GROUP BY 1, 2
      ORDER BY 1, 2
    `;
  }
}
