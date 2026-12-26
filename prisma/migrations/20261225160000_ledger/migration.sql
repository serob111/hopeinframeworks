-- Exact money: DOUBLE PRECISION cannot represent most decimal fractions
ALTER TABLE "transactions" ALTER COLUMN "amount" SET DATA TYPE DECIMAL(18,2);

ALTER TABLE "transactions" ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "transactions" ADD COLUMN "idempotency_key" TEXT;

-- Invariants that must hold for every writer
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "transactions_has_account"
    CHECK ("account_from" IS NOT NULL OR "account_to" IS NOT NULL),
  ADD CONSTRAINT "transactions_distinct_accounts"
    CHECK ("account_from" <> "account_to");

-- CreateIndex
CREATE UNIQUE INDEX "users_name_key" ON "users"("name");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_idempotency_key_key" ON "transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "transactions_account_from_created_at_idx" ON "transactions"("account_from", "created_at");

-- CreateIndex
CREATE INDEX "transactions_account_to_created_at_idx" ON "transactions"("account_to", "created_at");

-- CreateIndex
CREATE INDEX "transactions_parent_id_idx" ON "transactions"("parent_id");

-- The seed inserted explicit ids, so the sequences still start from 1
SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX("id") FROM "users"));
SELECT setval(pg_get_serial_sequence('accounts', 'id'), (SELECT MAX("id") FROM "accounts"));
SELECT setval(pg_get_serial_sequence('transactions', 'id'), (SELECT MAX("id") FROM "transactions"));
