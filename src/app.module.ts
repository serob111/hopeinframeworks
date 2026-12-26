import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { formatError } from './common/errors.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import {
  type GraphQLContext,
  WalletLoadersFactory,
} from './wallet/wallet.loaders.js';
import { WalletModule } from './wallet/wallet.module.js';

@Module({
  imports: [
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [WalletModule],
      inject: [WalletLoadersFactory],
      useFactory: (loaders: WalletLoadersFactory) => ({
        autoSchemaFile: true,
        playground: false,
        introspection: true,
        plugins: [ApolloServerPluginLandingPageLocalDefault()],
        includeStacktraceInErrorResponses: false,
        formatError,
        context: (): GraphQLContext => ({ loaders: loaders.create() }),
      }),
    }),
    PrismaModule,
    WalletModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
