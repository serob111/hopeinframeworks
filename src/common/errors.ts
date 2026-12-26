import { Logger } from '@nestjs/common';
import { GraphQLError, type GraphQLFormattedError } from 'graphql';

export type WalletErrorCode =
  | 'BAD_USER_INPUT'
  | 'ACCOUNT_NOT_FOUND'
  | 'INSUFFICIENT_FUNDS'
  | 'CURRENCY_MISMATCH'
  | 'IDEMPOTENCY_CONFLICT';

export class WalletError extends GraphQLError {
  constructor(code: WalletErrorCode, message: string) {
    super(message, { extensions: { code } });
  }
}

const logger = new Logger('GraphQL');

export function formatError(
  formatted: GraphQLFormattedError,
  error: unknown,
): GraphQLFormattedError {
  const code = formatted.extensions?.code;
  if (code !== undefined && code !== 'INTERNAL_SERVER_ERROR') {
    return formatted;
  }
  const original = error instanceof GraphQLError ? error.originalError : error;
  logger.error(
    formatted.message,
    original instanceof Error ? original.stack : undefined,
  );
  return {
    message: 'Internal server error',
    path: formatted.path,
    locations: formatted.locations,
    extensions: { code: 'INTERNAL_SERVER_ERROR' },
  };
}
