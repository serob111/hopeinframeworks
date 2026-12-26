import { GraphQLError, GraphQLScalarType, Kind } from 'graphql';
import { Prisma } from '../generated/prisma/client.js';

const MONEY_PATTERN = /^-?\d{1,16}(\.\d{1,2})?$/;

function parseMoney(value: string): Prisma.Decimal {
  if (!MONEY_PATTERN.test(value)) {
    throw new GraphQLError(
      'Money must be a decimal number with at most 16 integer digits and 2 decimals',
      { extensions: { code: 'BAD_USER_INPUT' } },
    );
  }
  return new Prisma.Decimal(value);
}

export const MoneyScalar = new GraphQLScalarType<Prisma.Decimal, string>({
  name: 'Money',
  description:
    'Exact amount in the account currency, a string with two decimals: "10.50"',
  serialize(value) {
    if (!Prisma.Decimal.isDecimal(value)) {
      throw new TypeError('Money can only serialize Decimal values');
    }
    return value.toFixed(2);
  },
  parseValue(value) {
    if (typeof value !== 'string' && typeof value !== 'number') {
      return parseMoney('');
    }
    return parseMoney(String(value));
  },
  parseLiteral(node) {
    return node.kind === Kind.STRING ||
      node.kind === Kind.INT ||
      node.kind === Kind.FLOAT
      ? parseMoney(node.value)
      : parseMoney('');
  },
});
