import {
  Args,
  Context,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { WalletError } from '../common/errors.js';
import { MoneyScalar } from '../common/money.scalar.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LedgerService } from './ledger.service.js';
import {
  AccountOperationArgs,
  TransactionsArgs,
  TransferArgs,
} from './wallet.args.js';
import type { GraphQLContext } from './wallet.loaders.js';
import {
  AccountModel,
  MonthlyStatsModel,
  OperationModel,
  TransactionModel,
  UserModel,
} from './wallet.models.js';
import { WalletQueryService } from './wallet-query.service.js';

const MAX_TRANSACTIONS = 500;

@Resolver(() => UserModel)
export class UserResolver {
  constructor(private readonly queries: WalletQueryService) {}

  @Query(() => UserModel, {
    nullable: true,
    description: 'Exact, case-sensitive match',
  })
  user(
    @Args('name', { type: () => String }) name: string,
  ): Promise<UserModel | null> {
    return this.queries.findUser(name);
  }

  @ResolveField(() => [AccountModel])
  accounts(@Parent() user: UserModel): Promise<AccountModel[]> {
    return this.queries.findAccounts(user.id);
  }

  @ResolveField(() => [MonthlyStatsModel])
  monthlyStats(@Parent() user: UserModel): Promise<MonthlyStatsModel[]> {
    return this.queries.getMonthlyStats(user.id);
  }
}

@Resolver(() => AccountModel)
export class AccountResolver {
  @ResolveField(() => MoneyScalar, {
    description: 'Sum of completed transactions',
  })
  async balance(
    @Parent() account: AccountModel,
    @Context() { loaders }: GraphQLContext,
  ): Promise<Prisma.Decimal> {
    return (await loaders.loadFunds(account.id)).balance;
  }

  @ResolveField(() => MoneyScalar, {
    description: 'Balance minus open outgoing holds',
  })
  async available(
    @Parent() account: AccountModel,
    @Context() { loaders }: GraphQLContext,
  ): Promise<Prisma.Decimal> {
    return (await loaders.loadFunds(account.id)).available;
  }

  @ResolveField(() => [TransactionModel], { description: 'Newest first' })
  transactions(
    @Parent() account: AccountModel,
    @Args() args: TransactionsArgs,
    @Context() { loaders }: GraphQLContext,
  ): Promise<TransactionModel[]> {
    if (args.limit < 1 || args.limit > MAX_TRANSACTIONS || args.offset < 0) {
      throw new WalletError(
        'BAD_USER_INPUT',
        `limit must be from 1 to ${MAX_TRANSACTIONS}, offset must not be negative`,
      );
    }
    return loaders.loadTransactions(account.id, args);
  }
}

@Resolver()
export class LedgerResolver {
  constructor(private readonly ledger: LedgerService) {}

  @Mutation(() => OperationModel)
  async deposit(
    @Args() { accountId, amount, idempotencyKey }: AccountOperationArgs,
    @Context() { loaders }: GraphQLContext,
  ): Promise<OperationModel> {
    const operation = await this.ledger.deposit(
      accountId,
      amount,
      idempotencyKey,
    );
    loaders.reset();
    return operation;
  }

  @Mutation(() => OperationModel)
  async withdraw(
    @Args() { accountId, amount, idempotencyKey }: AccountOperationArgs,
    @Context() { loaders }: GraphQLContext,
  ): Promise<OperationModel> {
    const operation = await this.ledger.withdraw(
      accountId,
      amount,
      idempotencyKey,
    );
    loaders.reset();
    return operation;
  }

  @Mutation(() => OperationModel)
  async transfer(
    @Args()
    { fromAccountId, toAccountId, amount, idempotencyKey }: TransferArgs,
    @Context() { loaders }: GraphQLContext,
  ): Promise<OperationModel> {
    const operation = await this.ledger.transfer(
      fromAccountId,
      toAccountId,
      amount,
      idempotencyKey,
    );
    loaders.reset();
    return operation;
  }
}
