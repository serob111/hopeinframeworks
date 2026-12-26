import { Injectable } from '@nestjs/common';
import { WalletError } from '../common/errors.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WalletQueryService } from './wallet-query.service.js';
import type { OperationModel } from './wallet.models.js';

interface Posting {
  accountFromId: number | null;
  accountToId: number | null;
  amount: Prisma.Decimal;
  idempotencyKey?: string | null;
}

const WITH_ACCOUNTS = { accountFrom: true, accountTo: true } as const;

@Injectable()
export class LedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queries: WalletQueryService,
  ) {}

  deposit(
    accountId: number,
    amount: Prisma.Decimal,
    idempotencyKey?: string | null,
  ): Promise<OperationModel> {
    return this.post({
      accountFromId: null,
      accountToId: accountId,
      amount,
      idempotencyKey,
    });
  }

  withdraw(
    accountId: number,
    amount: Prisma.Decimal,
    idempotencyKey?: string | null,
  ): Promise<OperationModel> {
    return this.post({
      accountFromId: accountId,
      accountToId: null,
      amount,
      idempotencyKey,
    });
  }

  transfer(
    fromAccountId: number,
    toAccountId: number,
    amount: Prisma.Decimal,
    idempotencyKey?: string | null,
  ): Promise<OperationModel> {
    if (fromAccountId === toAccountId) {
      throw new WalletError(
        'BAD_USER_INPUT',
        'Cannot transfer to the same account',
      );
    }
    return this.post({
      accountFromId: fromAccountId,
      accountToId: toAccountId,
      amount,
      idempotencyKey,
    });
  }

  private async post(posting: Posting): Promise<OperationModel> {
    const { accountFromId, accountToId, amount } = posting;
    const idempotencyKey = posting.idempotencyKey ?? null;
    if (!amount.isPositive() || amount.isZero()) {
      throw new WalletError('BAD_USER_INPUT', 'Amount must be positive');
    }
    if (
      idempotencyKey !== null &&
      (idempotencyKey.trim() === '' || idempotencyKey.length > 255)
    ) {
      throw new WalletError(
        'BAD_USER_INPUT',
        'Idempotency key must have 1 to 255 characters',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const lockedId = accountFromId ?? accountToId;
          await tx.$queryRaw`
            SELECT id FROM accounts WHERE id = ${lockedId}
            FOR NO KEY UPDATE
          `;
          if (idempotencyKey !== null) {
            const existing = await tx.transaction.findUnique({
              where: { idempotencyKey },
              include: WITH_ACCOUNTS,
            });
            if (existing) {
              if (
                existing.accountFromId !== accountFromId ||
                existing.accountToId !== accountToId ||
                !existing.amount.equals(amount)
              ) {
                throw idempotencyConflict();
              }
              return existing;
            }
          }

          await this.checkAccounts(tx, accountFromId, accountToId);
          if (accountFromId !== null) {
            const [funds] = await this.queries.getFunds([accountFromId], tx);
            if (funds.available.lessThan(amount)) {
              throw new WalletError(
                'INSUFFICIENT_FUNDS',
                `Account ${accountFromId} has insufficient available funds`,
              );
            }
          }

          return tx.transaction.create({
            data: {
              accountFromId,
              accountToId,
              amount,
              status: 'COMPLETED',
              idempotencyKey,
            },
            include: WITH_ACCOUNTS,
          });
        },
        { isolationLevel: 'ReadCommitted', maxWait: 5_000, timeout: 10_000 },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw idempotencyConflict();
      }
      throw error;
    }
  }

  private async checkAccounts(
    tx: Prisma.TransactionClient,
    ...accountIds: (number | null)[]
  ): Promise<void> {
    const ids = accountIds.filter((id) => id !== null);
    const accounts = await tx.account.findMany({ where: { id: { in: ids } } });
    for (const id of ids) {
      if (!accounts.some((account) => account.id === id)) {
        throw new WalletError('ACCOUNT_NOT_FOUND', `Account ${id} not found`);
      }
    }
    if (new Set(accounts.map((account) => account.currency)).size > 1) {
      throw new WalletError(
        'CURRENCY_MISMATCH',
        'Accounts have different currencies',
      );
    }
  }
}

function idempotencyConflict(): WalletError {
  return new WalletError(
    'IDEMPOTENCY_CONFLICT',
    'Idempotency key was already used for a different operation',
  );
}
