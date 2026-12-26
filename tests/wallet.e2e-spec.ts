import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';


interface Response<T> {
  data: T | null;
  errors?: { message: string; extensions: { code: string } }[];
}
interface Account {
  id: number;
  currency: string;
  balance: string;
  available: string;
  transactions: { amount: string; status: string }[];
}

let replicas: INestApplication[];
let urls: string[];
let prisma: PrismaService;
let userId: number;

async function gql<T>(query: string, replica = 0): Promise<Response<T>> {
  const response = await fetch(`${urls[replica]}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  return (await response.json()) as Response<T>;
}

async function createAccount(currency = 'USD', balance = 0): Promise<number> {
  const { id } = await prisma.account.create({ data: { userId, currency } });
  if (balance > 0) {
    await prisma.transaction.create({
      data: { accountToId: id, amount: balance, status: 'COMPLETED' },
    });
  }
  return id;
}

async function getAccount(name: string, id: number): Promise<Account> {
  const { data } = await gql<{ user: { accounts: Account[] } }>(`{
    user(name: "${name}") { accounts {
      id currency balance available
      transactions { amount status }
    } }
  }`);
  return data!.user.accounts.find((account) => account.id === id)!;
}

const userName = `e2e-${Date.now()}`;

beforeAll(async () => {
  replicas = await Promise.all(
    [0, 1].map(() => NestFactory.create(AppModule, { logger: false })),
  );
  await Promise.all(replicas.map((app) => app.listen(0, '127.0.0.1')));
  urls = await Promise.all(replicas.map((app) => app.getUrl()));
  prisma = replicas[0].get(PrismaService);
  userId = (await prisma.user.create({ data: { name: userName } })).id;
});

afterAll(async () => {
  const own = { user: { id: userId } };
  await prisma.transaction.deleteMany({
    where: { OR: [{ accountFrom: own }, { accountTo: own }] },
  });
  await prisma.account.deleteMany({ where: { userId } });
  await prisma.user.delete({ where: { id: userId } });
  await Promise.all(replicas.map((app) => app.close()));
});

describe('user query', () => {
  it('computes balance and available from the seed', async () => {
    const usd = await getAccount('Alice', 101);
    // Open holds: 22 (300.00) only. 4 and 23 are captured, 25 has failed.
    expect(usd).toMatchObject({ balance: '5723.68', available: '5423.68' });
    const sum = usd.transactions.reduce((s, t) => s + Number(t.amount), 0);
    expect(sum.toFixed(2)).toBe(usd.balance);
  });

  it('does not confuse similar names and returns null for unknown', async () => {
    const { data } = await gql<Record<string, { id: number } | null>>(`{
      a: user(name: "Alice") { id }
      b: user(name: "alice") { id }
      c: user(name: "ALICE") { id }
    }`);
    expect(data).toEqual({ a: { id: 1 }, b: { id: 4 }, c: null });
  });

  it('keeps income minus expense equal to the change of balances', async () => {
    type Stats = { currency: string; income: string; expense: string };
    for (const name of ['Alice', 'Bob', 'Charlie']) {
      const { data } = await gql<{
        user: { accounts: Account[]; monthlyStats: Stats[] };
      }>(`{ user(name: "${name}") {
        accounts { currency balance }
        monthlyStats { currency income expense }
      } }`);
      const { accounts, monthlyStats } = data!.user;
      for (const currency of new Set(accounts.map((a) => a.currency))) {
        const balance = accounts
          .filter((a) => a.currency === currency)
          .reduce((sum, a) => sum + Number(a.balance), 0);
        const net = monthlyStats
          .filter((s) => s.currency === currency)
          .reduce((sum, s) => sum + Number(s.income) - Number(s.expense), 0);
        expect(net).toBeCloseTo(balance, 6);
      }
    }
  });
});

describe('mutations', () => {
  it('deposits, withdraws and transfers', async () => {
    const a = await createAccount();
    const b = await createAccount();
    const { data, errors } = await gql<
      Record<string, { accountFrom?: Account; accountTo?: Account }>
    >(`mutation {
      deposit(accountId: ${a}, amount: "100.10") { accountTo { balance } }
      withdraw(accountId: ${a}, amount: 0.10) { accountFrom { balance } }
      transfer(fromAccountId: ${a}, toAccountId: ${b}, amount: "40") {
        accountFrom { balance } accountTo { balance }
      }
    }`);
    expect(errors).toBeUndefined();
    expect(data).toEqual({
      deposit: { accountTo: { balance: '100.10' } },
      withdraw: { accountFrom: { balance: '100.00' } },
      transfer: {
        accountFrom: { balance: '60.00' },
        accountTo: { balance: '40.00' },
      },
    });
  });

  it('does not let held money be spent', async () => {
    const a = await createAccount('USD', 100);
    await prisma.transaction.create({
      data: { accountFromId: a, amount: 60, status: 'HELD' },
    });
    const { errors } = await gql(
      `mutation { withdraw(accountId: ${a}, amount: "40.01") { id } }`,
    );
    expect(errors?.[0].extensions.code).toBe('INSUFFICIENT_FUNDS');
  });

  it('rejects invalid operations', async () => {
    const usd = await createAccount('USD', 10);
    const eur = await createAccount('EUR');
    const cases: [string, string][] = [
      [`deposit(accountId: ${usd}, amount: "0")`, 'BAD_USER_INPUT'],
      [`deposit(accountId: ${usd}, amount: "-5")`, 'BAD_USER_INPUT'],
      [`deposit(accountId: 999999999, amount: "1")`, 'ACCOUNT_NOT_FOUND'],
      [
        `transfer(fromAccountId: ${usd}, toAccountId: ${usd}, amount: "1")`,
        'BAD_USER_INPUT',
      ],
      [
        `transfer(fromAccountId: ${usd}, toAccountId: ${eur}, amount: "1")`,
        'CURRENCY_MISMATCH',
      ],
    ];
    for (const [call, code] of cases) {
      const { errors } = await gql(`mutation { ${call} { id } }`);
      expect([call, errors?.[0].extensions.code]).toEqual([call, code]);
    }
  });

  it('never overdraws under concurrent withdrawals on two replicas', async () => {
    const a = await createAccount('USD', 100);
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        gql(
          `mutation { withdraw(accountId: ${a}, amount: "10") { id } }`,
          i % 2,
        ),
      ),
    );
    expect(results.filter((r) => !r.errors)).toHaveLength(10);
    const codes = results.flatMap((r) => r.errors ?? []);
    expect(new Set(codes.map((e) => e.extensions.code))).toEqual(
      new Set(['INSUFFICIENT_FUNDS']),
    );
    expect((await getAccount(userName, a)).balance).toBe('0.00');
  });

  it('does not deadlock on opposite transfers', async () => {
    const a = await createAccount('USD', 1000);
    const b = await createAccount('USD', 1000);
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) => {
        const [from, to] = i % 2 ? [a, b] : [b, a];
        return gql(
          `mutation { transfer(fromAccountId: ${from}, toAccountId: ${to}, amount: "1") { id } }`,
          Math.floor(i / 2) % 2,
        );
      }),
    );
    expect(results.filter((r) => r.errors)).toEqual([]);
    expect((await getAccount(userName, a)).balance).toBe('1000.00');
    expect((await getAccount(userName, b)).balance).toBe('1000.00');
  });

  it('applies a retried request once', async () => {
    const a = await createAccount('USD', 10);
    const key = `key-${userId}`;
    const call = (amount: string) =>
      `mutation { withdraw(accountId: ${a}, amount: "${amount}", idempotencyKey: "${key}") { id } }`;
    const results = await Promise.all(
      [0, 1, 0, 1].map((r) => gql<{ withdraw: { id: number } }>(call('10'), r)),
    );
    expect(new Set(results.map((r) => r.data?.withdraw.id)).size).toBe(1);
    expect((await getAccount(userName, a)).balance).toBe('0.00');
    const conflict = await gql(call('9'));
    expect(conflict.errors?.[0].extensions.code).toBe('IDEMPOTENCY_CONFLICT');
  });
});
