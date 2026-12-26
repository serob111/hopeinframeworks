import { parseValue } from 'graphql';
import { MoneyScalar } from '../src/common/money.scalar.js';
import { Prisma } from '../src/generated/prisma/client.js';

describe('MoneyScalar', () => {
  it.each(['10', '10.5', '10.50', 10.5])('accepts %p', (value) => {
    expect(MoneyScalar.parseValue(value).toFixed(2)).toMatch(/^10\.[05]0$/);
  });

  it.each(['1.005', '1e3', 'NaN', '', ' 1', '12345678901234567', null, true])(
    'rejects %p',
    (value) => {
      expect(() => MoneyScalar.parseValue(value)).toThrow('Money must be');
    },
  );

  it('parses numeric literals from their source text', () => {
    const literal = parseValue('1234567890123456.78');
    expect(MoneyScalar.parseLiteral(literal).toFixed(2)).toBe(
      '1234567890123456.78',
    );
  });

  it('serializes exactly, with two decimals', () => {
    const sum = new Prisma.Decimal('0.1').plus('0.2');
    expect(MoneyScalar.serialize(sum)).toBe('0.30');
  });
});
