import { ArgsType, Field, Int } from '@nestjs/graphql';
import { MoneyScalar } from '../common/money.scalar.js';
import { Prisma, TransactionStatus } from '../generated/prisma/client.js';

@ArgsType()
export class TransactionsArgs {
  @Field(() => [TransactionStatus], {
    defaultValue: [TransactionStatus.COMPLETED],
    description: 'By default only transactions that make up the balance',
  })
  statuses!: TransactionStatus[];

  @Field(() => Int, { defaultValue: 100, description: 'From 1 to 500' })
  limit!: number;

  @Field(() => Int, { defaultValue: 0 })
  offset!: number;
}

@ArgsType()
class MoneyOperationArgs {
  @Field(() => MoneyScalar)
  amount!: Prisma.Decimal;

  @Field(() => String, {
    nullable: true,
    description:
      'Repeat a request with the same key to retry it without a second charge',
  })
  idempotencyKey?: string;
}

@ArgsType()
export class AccountOperationArgs extends MoneyOperationArgs {
  @Field(() => Int)
  accountId!: number;
}

@ArgsType()
export class TransferArgs extends MoneyOperationArgs {
  @Field(() => Int)
  fromAccountId!: number;

  @Field(() => Int)
  toAccountId!: number;
}
