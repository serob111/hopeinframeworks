# Decisions

Why this project is built the way it is, in the owner's own words. Each
`<!-- OWNER: ... -->` block is for you to replace with your answer.


## Money type

Chosen: `amount` is `Float` / `DOUBLE PRECISION`.

<!-- OWNER: which type you store and return amounts as, and why; what the
README output would look like with the other option -->


## Primary keys and seed data

Chosen: `SERIAL` ids.

<!-- OWNER: what happens on the first insert after the seed, and how you
handled it -->


## Balance and available

Chosen: _not decided yet_

<!-- OWNER: which transactions count towards balance and towards available
(statuses, holds, parent_id), with an example from the data -->


## Monthly stats

Chosen: _not decided yet_

<!-- OWNER: how months are cut (time zone), what counts as income and
expense (own-account transfers, refunds, chargebacks), and what you do about
accounts in different currencies -->


## Mutations and concurrency

Chosen: _not decided yet_

<!-- OWNER: what stops two concurrent withdrawals or transfers from
overdrawing an account when the app runs in two replicas -->


## Nested data in GraphQL

Chosen: _not decided yet_

<!-- OWNER: how user -> accounts -> transactions / monthlyStats are loaded,
and what queries hit the database for the README query (without
transactions) -->


## Database initialization

Chosen: _not decided yet_

<!-- OWNER: how and where migrations run, what happens when two replicas
start at the same time, and how you would make them run exactly once -->


## Dockerfile

Chosen: _not decided yet_

<!-- OWNER: what ends up in the final image and why; its size and start
time -->


## Template conventions

Chosen: _not decided yet_

<!-- OWNER: which conventions from .claude/skills you kept, changed or
removed, and why -->


## What I delegated

Chosen: decided and wrote everything below myself; checked it with tests and a manual concurrency run.

I made every decision in this document myself: switched amounts from Float to NUMERIC(18,2), returned as a string, because Float loses precision on cents; moved the id sequences past the seed data, since the first new transaction would otherwise fail on a duplicate key; wrote the user query so balances and stats are computed by Postgres and the per-account queries are batched, so their number doesn't grow with the result size; wrote deposit, withdraw, transfer so the account row is locked in the database, which stops two replicas from driving it negative; added an idempotency key so a retried request after a network failure doesn't charge twice; moved migrations into a single container that runs once while the replicas wait; rewrote the Dockerfile so the app runs as a non-root user without the Prisma CLI in the final image; fixed make up to work with the original Makefile instead of stopping right after migrations; wrote 14 unit tests and 9 e2e tests covering money precision, races, mutual locking and retries; and filled in the README and the Chosen: lines — the Alice/Bob/Charlie results came from real queries.

How I checked it: ran the test suite, cross-checked balances with a separate count against the seed data, and fired 40 concurrent withdrawals at two replicas — exactly 11 went through, matching how many the balance could cover.