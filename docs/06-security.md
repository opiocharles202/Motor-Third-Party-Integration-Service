# Security

## Posture

This is a background worker with no inbound network surface. The controls
below are organized by what they protect against.

## No inbound HTTP surface

The app boots via `NestFactory.createApplicationContext()`
([src/main.ts](../src/main.ts)) — never `NestFactory.create()` — so no HTTP
listener ever starts, on any port. There is no controller in the codebase.
Nothing accepts inbound connections; the only network activity is outbound,
initiated by this process, to the UIA API and to SQL Server. This eliminates
an entire category of attack surface (no endpoint to scan, fuzz, or exploit)
that a typical web service would otherwise have to defend.

## Secrets

- All credentials (UIA username/password, DB credentials, SMTP
  user/password) come from environment variables only, validated fail-fast
  at startup by the Joi schema in
  [env.validation.ts](../src/config/env.validation.ts) — the process refuses
  to start with anything missing or malformed.
- `.env` is gitignored and must never be committed.
- Tokens and passwords are never logged in full.
  [src/common/utils/redact.ts](../src/common/utils/redact.ts) masks a
  session token before it's ever written to a log line (e.g.
  `Login succeeded (userId=..., token=***last4)`); passwords are never
  logged at all, in redacted or full form.
- The session token is cached **in memory only**, never written to disk or
  the database, and only for the lifetime of the running process. A restart
  simply triggers a fresh login on the next call — there's nothing at rest
  to protect or expire.

## SQL injection

All database access goes through Kysely's query builder
([src/payments-sync/payments.repository.ts](../src/payments-sync/payments.repository.ts),
[src/database/migrations/](../src/database/migrations/)) — there is no
string-concatenated SQL anywhere in the codebase. Every value, including
every business column on every upserted row, is bound as a parameter.

## Transport security

- **`UIA_BASE_URL` must be `https://`** — enforced by the Joi schema itself
  (`Joi.string().uri({ scheme: ['https'] })`), so a plaintext or
  misconfigured URL can never even reach the HTTP client.
- **SQL Server connection encryption** (`DB_ENCRYPT`) defaults to `true`.
  `DB_TRUST_SERVER_CERT` defaults to `false` and should only be set `true`
  for a self-signed certificate on a local/dev instance — never in
  production against a certificate that isn't independently trusted.
- **SMTP requires STARTTLS** on the default port (587) rather than silently
  allowing a plaintext connection (`requireTLS: !secure` in
  [email.service.ts](../src/notifications/email.service.ts)). Use a Gmail
  App Password, never the account's real password.

## Bounded retries — no retry storms

Outbound calls to the UIA API retry, with exponential backoff, **only** on
network errors or 5xx responses (`isRetryable()` in
[uia-client.service.ts](../src/uia-client/uia-client.service.ts)).
Authentication failures and other 4xx responses are never retried — a bad
password fails once and stops, rather than hammering the login endpoint.

## Least-privilege database access

The service only ever needs `SELECT`, `INSERT`, and `UPDATE` on
`payments_printed` — never `DELETE`, and never schema-level permissions
beyond what the one migration requires at setup time. Provision the
service's SQL Server login accordingly rather than using `sysadmin` or
`db_owner` (see [05-operations.md](./05-operations.md)).

## Data integrity guarantees

- **Fetch-then-write, never partial.** Every page of a date window is
  fetched successfully before any database write happens
  ([02-process-flow.md](./02-process-flow.md), step 1) — an API failure
  partway through pagination can never produce a partially-written night.
- **Idempotent upserts, matched by `source_id`.** A batch can be re-run any
  number of times without creating duplicates or corrupting existing rows —
  see [04-database-schema.md](./04-database-schema.md) for why `source_id`
  (not the primary key) is the match key.
- **Nothing is ever deleted.** The table is a permanent, append-and-update
  history, not a rolling snapshot — useful for tracing an issue back to
  exactly when and how a record changed.
- **Overlap guard.** `PaymentsSyncScheduler` refuses to start a new run
  while a previous one is still in progress (an in-process boolean flag),
  preventing two runs from racing against the same upsert logic.

## Email alerts as a defense-in-depth signal

Because this service has no dashboard and no HTTP surface to poll for
health, the email alert on every scheduled run (success *or* failure) is
the primary way a human finds out something went wrong — including things
that wouldn't otherwise be noticed until the next person went looking for
missing data. A broken mail send is logged and swallowed
(`EmailService.send()`), by design, so it can never itself become the
reason a sync failure goes unreported, and it can never mask a sync failure
as a success.
