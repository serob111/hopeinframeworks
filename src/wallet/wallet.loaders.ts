import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import type { TransactionsArgs } from './wallet.args.js';
import {
  type AccountFunds,
  WalletQueryService,
} from './wallet-query.service.js';
import type { TransactionModel } from './wallet.models.js';


export class WalletLoaders {
  private funds!: DataLoader<number, AccountFunds>;
  private transactions!: Map<string, DataLoader<number, TransactionModel[]>>;

  constructor(private readonly queries: WalletQueryService) {
    this.reset();
  }


  reset(): void {
    this.transactions = new Map();
    this.funds = new DataLoader(async (ids) => {
      const rows = await this.queries.getFunds(ids);
      const byId = new Map(rows.map((row) => [row.accountId, row]));
      return ids.map((id) => byId.get(id) ?? new Error(`No account ${id}`));
    });
  }

  loadFunds(accountId: number): Promise<AccountFunds> {
    return this.funds.load(accountId);
  }

  loadTransactions(
    accountId: number,
    args: TransactionsArgs,
  ): Promise<TransactionModel[]> {
    const key = JSON.stringify([args.statuses, args.limit, args.offset]);
    let loader = this.transactions.get(key);
    if (!loader) {
      loader = new DataLoader(async (ids) => {
        const rows = await this.queries.getTransactions(ids, args);
        const byId = new Map<number, TransactionModel[]>(
          ids.map((id) => [id, []]),
        );
        for (const row of rows) byId.get(row.accountId)?.push(row);
        return ids.map((id) => byId.get(id) ?? []);
      });
      this.transactions.set(key, loader);
    }
    return loader.load(accountId);
  }
}

export interface GraphQLContext {
  loaders: WalletLoaders;
}

@Injectable()
export class WalletLoadersFactory {
  constructor(private readonly queries: WalletQueryService) {}

  create(): WalletLoaders {
    return new WalletLoaders(this.queries);
  }
}
