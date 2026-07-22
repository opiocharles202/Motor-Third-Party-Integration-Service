# Database Schema

One table: `payments_printed`. Created by the migration at
[src/database/migrations/001_create_payments_printed.ts](../src/database/migrations/001_create_payments_printed.ts);
typed for Kysely in [src/database/schema.ts](../src/database/schema.ts).

The service **creates the table only** — it never creates the database
itself. Provision an empty database on your SQL Server instance first, then
run `npm run migrate` (see [05-operations.md](./05-operations.md)).

## Identity columns

| Column | Type | Notes |
| --- | --- | --- |
| `payment_id` | `bigint identity, primary key` | Our own database-generated id. Nothing about the source system's id is ever trusted as a durable identifier — if the UIA system ever changed or reused its id scheme, this column (and every row's history under it) is completely unaffected. |
| `source_id` | `bigint not null`, unique index (`uq_payments_printed_source_id`) | The UIA API's own `id` field, carried over verbatim. Used to decide insert-vs-update (see below) — but deliberately **not** the primary key. |

> Note on `payment_id`: like any SQL Server `IDENTITY` column, values are
> never reused once allocated — if rows are ever manually deleted, the next
> insert continues from where the counter left off rather than reusing the
> gap. This is standard SQL Server behavior, not a bug, and `DBCC CHECKIDENT`
> is the manual mechanism to reset it if that's ever genuinely wanted (the
> application itself never does this).

## Audit columns

Every row also carries four columns the application manages itself (there
are no database-side defaults for these — see the migration comment):

| Column | Type | Set when |
| --- | --- | --- |
| `first_synced_at` | `datetime2 not null` | Once, the first time this `source_id` is ever seen. Never overwritten again. |
| `first_sync_run_id` | `varchar(36) not null` | The `syncRunId` (a UUID) of the run that first inserted this row. Never overwritten again. |
| `last_synced_at` | `datetime2 not null` | Every time a sync run touches this row — on both insert and update. |
| `last_sync_run_id` | `varchar(36) not null` | The `syncRunId` of the most recent run that touched this row. |

Together these make every row traceable to the exact run that created it
and the exact run that most recently confirmed/updated it — useful for
tracing an issue back to a specific night's sync.

## Business columns

All ~49 remaining columns mirror the fields returned by the UIA
`PaymentsPrinted` API's `returnObject.rows[]`, and every one of them is
**nullable**. The source system has been observed to omit fields
inconsistently row to row (e.g. `intermediary`, `assessment_type`,
`policy_holder_phone`) — a record is still stored even when some field
looks incomplete; it is never rejected or dropped for that reason. The full
list, with types, is in
[schema.ts](../src/database/schema.ts) and the
[migration](../src/database/migrations/001_create_payments_printed.ts).

Two things worth calling out:

- **`sticker_generated` and `is_first_time`** are stored as SQL Server
  `bit` (SQL Server has no native boolean type — Kysely's cross-dialect
  `boolean` column type isn't translated for the MSSQL dialect, so `bit` is
  supplied explicitly via a raw `sql` fragment in the migration).
- **`formatted_date_printed`, `formatted_date_received`, and the
  `formatted_policy_*` columns** are stored verbatim as the strings the
  source API returns, rather than parsed into SQL `datetime` values — the
  source's timezone offset for these pre-formatted strings isn't documented,
  and parsing them ourselves would risk silently shifting times.

## Indexes

| Index | Column(s) | Purpose |
| --- | --- | --- |
| `uq_payments_printed_source_id` | `source_id` (unique) | The nightly job's primary lookup: "does this `source_id` already exist?" |
| `idx_payments_printed_date_printed` | `formatted_date_printed` | Supports querying/reporting by the date a payment was printed |

## `PaymentBusinessFields` type

`schema.ts` also exports `PaymentBusinessFields` — `PaymentsPrintedTable`
minus `payment_id` and the four audit columns. This is the shape the row
mapper produces and the repository accepts; the repository fills in the
audit columns itself depending on whether a given row is a fresh insert or
an update to an existing `source_id`. This keeps "what one raw API row maps
to" (business fields only) cleanly separate from "what the database needs
to track a row's history" (audit columns), which only the repository
manages.
