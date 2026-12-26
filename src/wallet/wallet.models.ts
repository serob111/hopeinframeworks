import {
  Field,
  GraphQLISODateTime,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { MoneyScalar } from '../common/money.scalar.js';
import { Prisma, TransactionStatus } from '../generated/prisma/client.js';

registerEnumType(TransactionStatus, { name: 'TransactionStatus' });

@ObjectType('User')
export class UserModel {
  @Field(() => Int)
  id!: number;

  @Field(() => String)
  name!: string;
}

@ObjectType('Account')
export class AccountModel {
  @Field(() => Int)
  id!: number;

  @Field(() => String, { description: 'ISO 4217 code' })
  currency!: string;
}

@ObjectType('Transaction')
export class TransactionModel {
  @Field(() => Int)
  id!: number;

  @Field(() => MoneyScalar, {
    description:
      'Signed: positive when money comes in, negative when it leaves',
  })
  amount!: Prisma.Decimal;

  @Field(() => TransactionStatus)
  status!: TransactionStatus;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;
}

@ObjectType('MonthlyStats', {
  description:
    'One row per calendar month (UTC) and currency. Transfers between own accounts are excluded',
})
export class MonthlyStatsModel {
  @Field(() => String, { description: 'YYYY-MM' })
  month!: string;

  @Field(() => String, { description: 'ISO 4217 code' })
  currency!: string;

  @Field(() => MoneyScalar, {
    description: 'Money received, less what was returned to the payer',
  })
  income!: Prisma.Decimal;

  @Field(() => MoneyScalar, {
    description:
      'Money spent, less refunds. Negative when refunds exceed spending',
  })
  expense!: Prisma.Decimal;

  @Field(() => Int, { description: 'Number of completed transactions' })
  count!: number;
}

@ObjectType('Operation', { description: 'Result of a money mutation' })
export class OperationModel {
  @Field(() => Int, { description: 'Transaction id' })
  id!: number;

  @Field(() => MoneyScalar)
  amount!: Prisma.Decimal;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;

  @Field(() => AccountModel, { nullable: true })
  accountFrom!: AccountModel | null;

  @Field(() => AccountModel, { nullable: true })
  accountTo!: AccountModel | null;
}
