import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';
import { WalletLoadersFactory } from './wallet.loaders.js';
import { WalletQueryService } from './wallet-query.service.js';
import {
  AccountResolver,
  LedgerResolver,
  UserResolver,
} from './wallet.resolvers.js';

@Module({
  providers: [
    AccountResolver,
    LedgerResolver,
    LedgerService,
    UserResolver,
    WalletLoadersFactory,
    WalletQueryService,
  ],
  exports: [WalletLoadersFactory],
})
export class WalletModule {}
