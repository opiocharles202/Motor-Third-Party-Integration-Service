# UIA Payments Sync Service

A NestJS background worker that authenticates against the UIA payments API
(`uiapayments.servicecops.com`), pulls the previous day's printed-payment
records every night at midnight, and stores them in SQL Server.

There is **no inbound HTTP endpoint** — this process only makes outbound
calls (to the UIA API and to SQL Server) on a schedule. That's a deliberate
security choice: nothing listens for connections, so there's no web attack
surface to defend.

Full documentation — architecture, process flow with diagrams,
configuration reference, database schema, operations, and security — lives
in [`docs/`](./docs/README.md).

## How it works

```
scheduler (cron, midnight, Africa/Kampala)
  -> payments-sync.service: paginate PaymentsPrinted for [yesterday, yesterday] -> map rows
    -> payments.repository: upsert by source_id (insert new, update existing) — never deletes
```

- **Nothing is ever deleted.** Every payment record the API has ever
  returned stays in the table permanently. A row is looked up by the
  source system's `id` (stored as `source_id`); if it's already present the
  existing row is updated in place, otherwise a new one is inserted. This
  keeps a complete, durable record to trace back through if something
  breaks downstream — never just "yesterday's snapshot".
- **Session-aware, not stateless.** The login token has been observed to
  stay valid well beyond a single day, so `UiaClientService` caches it in
  memory and reuses it across calls instead of logging in every time. If a
  call fails, the client assumes the cached token went stale, logs in again
  automatically, and retries that one call once before giving up.
- **Fail-safe by design**: every page of a date range is fetched successfully
  before anything is written to the database. A failure partway through
  fetching aborts the whole run before any DB write happens.

### Module layout

| Module | Responsibility |
| --- | --- |
| `config/` | Typed, namespaced config (`uia`, `database`, `sync`) loaded from env vars, validated fail-fast with Joi at startup |
| `database/` | Kysely (SQL Server) connection, table schema, migrations |
| `uia-client/` | HTTP client for the two external endpoints (`AppLogin`, `PaymentsPrinted`) — owns session/token caching and reactive re-login, otherwise no business logic |
| `payments-sync/` | Orchestration (paginate -> map -> upsert), the row mapper, and the DB repository |
| `scheduler/` | Registers the nightly cron job, guards against overlapping runs, and emails a report of the outcome |
| `notifications/` | Renders and sends the success/failure alert emails over SMTP |

### Data model

`payments_printed` has its own database-generated identity primary key
(`payment_id`) — the source system's `id` is stored as `source_id`, unique
but never trusted as the primary key, in case the source ever reuses or
changes its id scheme. Every row also carries:

- `first_synced_at` / `first_sync_run_id` — set once, when a `source_id` is
  first seen, and never overwritten.
- `last_synced_at` / `last_sync_run_id` — updated every time a sync run
  touches that row (whether inserting it or updating it).

Every business column besides `source_id` is nullable: the source API has
been observed to omit fields inconsistently row-to-row, and a record is
still stored even if something about it looks incomplete — it's never
dropped for that reason.

## Setup

```bash
npm install
cp .env.example .env   # then fill in real credentials/connection details
```

See `.env.example` for every variable the service reads; all of them are
validated at startup (`src/config/env.validation.ts`) and the process
refuses to start if anything required is missing or malformed.

### Database

Create an empty database on your SQL Server instance, point `.env` at it,
then run the migration to create the `payments_printed` table:

```bash
npm run migrate
```

`npm run migrate:down` reverts the last migration (drops the table).

Recommended: create a dedicated SQL Server login for this service with only
`SELECT`, `INSERT`, and `UPDATE` on `payments_printed` — not `sysadmin` or
`db_owner`, and notably **not** `DELETE`: the service never deletes rows, so
that login doesn't need the permission to.

### Running

```bash
npm run start:dev     # local development, restarts on file changes
npm run build && npm run start:prod   # production
```

On startup you'll see a log line confirming the cron job was scheduled with
its configured cron expression and timezone. From then on, the job fires on
its own — there's nothing else to interact with.

### Running as a Windows Service

To keep this worker running continuously on a Windows server — surviving
reboots and restarting itself if it crashes — install it as a native Windows
Service. See [Windows Service](./docs/05-operations.md#windows-service) in
the operations doc for the install/uninstall commands and how it's wired up.

### Email alerts

After every **scheduled** (cron) run, the service emails the `SMTP_USER`
account a report of what happened:

- **Success**: date range synced, records fetched/inserted/updated, pages
  fetched, duration, run ID.
- **Failure**: date range attempted, the error message, how long the run
  had been going before it failed, and a pointer to check the application
  logs for the full stack trace.

`npm run sync:once` (manual runs) deliberately does **not** send email —
that's for ad-hoc testing/debugging and would otherwise generate alert
noise every time you run it by hand.

For Gmail, `SMTP_PASSWORD` must be an
[App Password](https://myaccount.google.com/apppasswords) (requires 2-Step
Verification to be enabled) — never the account's real login password.
Sending a notification never blocks or fails the sync job itself: if the
SMTP send fails (bad credentials, network issue), it's logged and swallowed
so a notification problem can never be mistaken for a job failure.

### Running a sync manually

Useful for the first end-to-end check against real credentials/DB, or to
re-run a night's sync by hand after investigating a failure:

```bash
npm run sync:once
```

This runs the exact same pipeline the cron job runs, once, immediately, for
"yesterday". It's safe to re-run.

## Testing

```bash
npm test          # unit tests
npm run test:cov  # unit tests with coverage
npm run lint      # eslint
```

Every module has unit tests that mock its collaborators (the external HTTP
client, the Kysely query builder) — there is no live external system or
database dependency in the automated suite. `npm run sync:once` against real
infrastructure is the manual, opt-in end-to-end check.

## Security notes

- **No inbound HTTP surface** — the app boots via Nest's
  `createApplicationContext` (no HTTP listener), not a web server.
- **Secrets only via environment variables**, validated fail-fast at
  startup; `.env` is gitignored. Tokens/passwords are never logged in full —
  see `src/common/utils/redact.ts`.
- **All SQL is parameterized** through Kysely's query builder — there is no
  string-concatenated SQL anywhere in the codebase, eliminating SQL
  injection risk.
- **HTTPS-only** is enforced on `UIA_BASE_URL` at config-validation time.
- **Bounded HTTP timeouts and retries**: outbound calls to the UIA API retry
  (with backoff) only on network errors/5xx responses; authentication and
  4xx failures are never retried, so bad credentials can't trigger a retry
  storm against the login endpoint.
- **Session token cached in memory only** — never written to disk or the
  database — and only for the lifetime of the running process. A restart
  simply triggers a fresh login on the next call; there's nothing at rest to
  protect or expire.
- **Idempotent writes**: rows are matched by `source_id` before writing, so
  a batch is only ever inserted or updated, never duplicated — a partial
  failure partway through a batch is harmless; the next run's exists-check
  picks up whatever wasn't written. (Writes intentionally aren't wrapped in
  a DB transaction — see the comment on `PaymentsRepository.upsertPayments`
  for why.) Nothing is ever deleted, and persistence only starts after every
  page for that date range has been fetched successfully.
- **Overlap guard**: the scheduler refuses to start a new run while a
  previous one is still in progress.
- **SMTP over TLS**: the mail transport requires STARTTLS on the default
  port (587) rather than silently allowing a plaintext connection; use an
  App Password, never the account's real password, and never log it (it's
  validated at startup like every other secret and never appears in log
  output).

## Requirements

- Node.js (see `@types/node` version in `package.json` for the target major)
- A reachable SQL Server instance
- Network access to `uiapayments.servicecops.com`
