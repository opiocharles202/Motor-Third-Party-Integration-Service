# Operations

## Install

```bash
npm install
cp .env.example .env   # then fill in real credentials/connection details
```

See [03-configuration.md](./03-configuration.md) for every variable.

## Database setup

The service does **not** create the database — provision an empty one on
your SQL Server instance yourself, point `.env` at it, then run the
migration to create the `payments_printed` table:

```bash
npm run migrate        # creates payments_printed
npm run migrate:down   # reverts — drops the table
```

Recommended: create a dedicated SQL Server login for this service with only
`SELECT`, `INSERT`, and `UPDATE` on `payments_printed` — not `sysadmin` or
`db_owner`, and notably **not** `DELETE`. The service never deletes rows, so
that login doesn't need the permission to.

## Running

```bash
npm run start:dev     # local development, restarts on file changes
npm run build && npm run start:prod   # production
```

On startup, look for a log line confirming the cron job was scheduled with
its cron expression and timezone:

```
Scheduled nightly payments sync (cron="0 0 * * *", timezone="Africa/Kampala")
```

From then on, the job fires on its own — there's nothing else to interact
with. There is no HTTP port to check; the process being up and logging is
the health signal.

## Windows Service

To run this worker continuously on a Windows server — surviving reboots and
auto-restarting on crash — install it as a native Windows Service:

```bash
npm run build            # produces dist/main.js, which the service runs
npm run service:install  # from an elevated (Administrator) shell
```

To remove it: `npm run service:uninstall` (also from an elevated shell).

See **[07-windows-service.md](./07-windows-service.md)** for the full
walkthrough — why node-windows was chosen, how the install/uninstall
scripts work, where logs land, and the restart procedure after a code
change.

## Running a sync manually

Useful for a first end-to-end check against real credentials/DB, or to
re-run a night's sync by hand after investigating a failure:

```bash
npm run sync:once
```

This runs the *exact same* pipeline the cron job runs
(`PaymentsSyncService.syncDateRange`) — same login/pagination/mapping/upsert
logic — once, immediately, for "yesterday". It's safe to re-run any number
of times; upserts are idempotent and nothing is ever deleted. **It does not
send an email alert** — that's reserved for the scheduled job, so ad-hoc
testing never generates alert noise.

## Email alerts

After every **scheduled** cron run — whether it succeeds or throws — the
service emails the `SMTP_USER` account:

- **Success**: date range synced, records fetched/inserted/updated, pages
  fetched, duration, and the run's correlation id.
- **Failure**: date range attempted, the error message, how long the run
  had been going before it failed, and a pointer to check the application
  logs for the full stack trace.

For Gmail, `SMTP_PASSWORD` must be an
[App Password](https://myaccount.google.com/apppasswords) (requires 2‑Step
Verification) — never the account's real login password. A broken SMTP send
is logged and swallowed, never allowed to affect (or masquerade as) the
sync's own success/failure outcome.

## Testing

```bash
npm test          # unit tests
npm run test:cov  # unit tests with coverage
npm run lint      # eslint
```

Every module's unit tests mock its collaborators (the external HTTP client,
the Kysely query builder, nodemailer) — there is no live external system or
database dependency in the automated suite. `npm run sync:once` against real
infrastructure is the manual, opt-in end-to-end check; there is no
automated e2e suite that hits real systems, by design (secrets and a live
DB/API would otherwise be required in CI).

## Troubleshooting

| Symptom | Likely cause | Where to look |
| --- | --- | --- |
| Process exits immediately on startup | A required env var is missing/invalid | The Joi error message names the exact variable — [env.validation.ts](../src/config/env.validation.ts) |
| `RequestError` mentioning `ROLLBACK TRANSACTION` | Historically caused by exceeding SQL Server's ~2100-parameter limit on a large insert; the fix (chunking inserts at 30 rows) is already in place — see [payments.repository.ts](../src/payments-sync/payments.repository.ts) | If it recurs, check whether the table has grown enough columns to need a smaller `INSERT_CHUNK_SIZE` |
| A run's failure email arrives with no obvious cause in the email body | The email only carries the error message, not the full stack trace, by design | Check the application logs for the full stack trace at the time of the `syncRunId` in the email |
| Nightly run silently didn't happen | Check for an overlap-guard skip (a previous run still marked "in progress") | Logs will show `Skipping this trigger: a previous payments sync run is still in progress` |
| Duplicate-looking rows after a rerun | Shouldn't happen — upserts are matched by `source_id` | Confirm the `source_id` unique index still exists; check for a `source_id` mapping bug in `payment-row.mapper.ts` |
| `npm run migrate` fails with a Joi/env error, a connection timeout naming a `HOST\INSTANCE`-style server, or a SQL `CREATE TABLE`/`dbo` permission error | First-time server setup issues — missing `.env`, a named SQL Server instance, or the DB login lacking DDL rights for the initial migration | [08-server-deployment-troubleshooting.md](./08-server-deployment-troubleshooting.md) — each one, with the exact fix |
