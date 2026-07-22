# Process Flow

## 1. Nightly run, end to end

Every night, at the cron time configured by `SYNC_CRON`/`SYNC_TIMEZONE`
(default `0 0 * * *`, `Africa/Kampala` — i.e. midnight), the following runs
with no human involvement:

```mermaid
flowchart TD
    Start(["Cron fires<br/>(midnight, Africa/Kampala)"]) --> Overlap{"Previous run<br/>still in progress?"}
    Overlap -- yes --> Skip["Log a warning and skip this trigger.<br/>No email sent."]
    Overlap -- no --> Date["Compute date window:<br/>fromDate = toDate = yesterday"]
    Date --> Login["Ensure a valid session<br/>(reuse cached token, or log in)"]
    Login --> Fetch["Fetch PaymentsPrinted, one page at a time,<br/>until a short/empty page or totalRecords reached"]
    Fetch --> PageErr{"A page request failed?"}
    PageErr -- "yes, looks like an expired token" --> Relogin["Log in again for a fresh token,<br/>retry that one page once"]
    Relogin --> Fetch
    PageErr -- "yes, retry exhausted / other error" --> Fail["Run throws.<br/>No DB write happens."]
    PageErr -- no --> AllFetched["All pages fetched successfully"]
    AllFetched --> Map["Map every raw row to DB columns<br/>(missing fields -> null, never rejected)"]
    Map --> Upsert["Upsert into payments_printed<br/>by source_id — insert new, update existing,<br/>delete nothing"]
    Upsert --> Summary["Build run summary:<br/>rows fetched/inserted/updated, pages, duration"]
    Summary --> SuccessEmail["Send success email"]
    Fail --> FailureEmail["Send failure email<br/>(error message + duration so far)"]
    SuccessEmail --> Done(["Done — wait for next trigger"])
    FailureEmail --> Done
    Skip --> Done
```

Source: [PaymentsSyncScheduler.runSync()](../src/scheduler/payments-sync.scheduler.ts),
[PaymentsSyncService.syncDateRange()](../src/payments-sync/payments-sync.service.ts).

Two properties fall directly out of this flow, and are both deliberate:

- **All-or-nothing fetch, then write.** Every page for the date window must
  be fetched successfully before a single database write happens. A failure
  partway through pagination throws before touching the database, so a
  half-fetched night can never produce a half-written one.
- **An email is sent no matter what happens** (success *or* failure) for
  every trigger that actually runs — the only case that produces no email
  is the overlap-guard skip, since in that case nothing was attempted.

## 2. Session handling (login + reactive re-login)

The login token has been observed, in practice, to stay valid well beyond a
single day. Rather than logging in before every call, `UiaClientService`
caches the session in memory for the lifetime of the process and only logs
in again reactively, if a call using the cached token actually fails.

```mermaid
sequenceDiagram
    participant Sync as PaymentsSyncService
    participant Client as UiaClientService
    participant Api as UIA API

    Sync->>Client: fetchPaymentsPrinted(search)
    alt no cached session yet
        Client->>Api: POST /AppLogin
        Api-->>Client: { userId, token }
        Client->>Client: cache session in memory
    end
    Client->>Api: POST /PaymentsPrinted (cached token)
    alt call succeeds
        Api-->>Client: { totalRecords, rows[] }
        Client-->>Sync: rows for this page
    else call fails (token likely expired)
        Api-->>Client: error
        Client->>Client: discard cached session
        Client->>Api: POST /AppLogin (fresh)
        Api-->>Client: { userId, token }
        Client->>Client: cache new session
        Client->>Api: POST /PaymentsPrinted (retry, once)
        Api-->>Client: { totalRecords, rows[] }
        Client-->>Sync: rows for this page
    end
```

Source: [UiaClientService](../src/uia-client/uia-client.service.ts) —
`ensureLoggedIn()` returns the cached session or logs in; `fetchPaymentsPrinted()`
catches a `UiaApiError` from the data call specifically (not a login
failure), clears the cache, and retries exactly once through a fresh login.
If the retry also fails, the error propagates up and the run fails as
described in the flow above — there's no infinite retry loop.

Independently, every individual HTTP request (`POST /AppLogin` or
`POST /PaymentsPrinted`) also has its own bounded low-level retry: up to 3
attempts with exponential backoff, but **only** for network errors or 5xx
responses. A 4xx or an application-level failure (bad credentials, bad
request) is never retried — retrying those would just hammer the endpoint
for no benefit.

## 3. Pagination

`fetchAllPages()` in `PaymentsSyncService` loops, requesting pages of
`SYNC_PAGE_SIZE` rows (default 500) starting at offset `first = 0`, and
keeps advancing `first` by the page size until either:

- the accumulated row count reaches the API's reported `totalRecords`, or
- a page comes back with zero rows (a defensive stop, in case
  `totalRecords` is ever wrong), or
- it hits a hard safety cap of 100 pages, in which case it throws rather
  than looping forever — this only matters if the API's contract changes in
  a way that breaks the stop condition.

## 4. Upsert / idempotency decision

```mermaid
flowchart LR
    Rows["Mapped rows for this run"] --> Lookup["SELECT source_id FROM payments_printed<br/>WHERE source_id IN (...)<br/>(chunked, 1000 ids/query)"]
    Lookup --> Split{"source_id already<br/>in the table?"}
    Split -- no --> Insert["INSERT<br/>(chunked, 30 rows/insert —<br/>see param-limit note below)<br/>sets first_synced_at + last_synced_at"]
    Split -- yes --> Update["UPDATE ... WHERE source_id = ?<br/>sets last_synced_at only —<br/>first_synced_at is preserved"]
    Insert --> Result["{ inserted, updated } counts<br/>returned to the caller"]
    Update --> Result
```

Source: [PaymentsRepository.upsertPayments()](../src/payments-sync/payments.repository.ts).

Key design choices, and the real-world issues that shaped them (see
[06-security.md](./06-security.md) and the code comments for full detail):

- **Matched on `source_id`, never on our own `payment_id`.** `source_id` is
  the UIA system's own record id, unique-constrained but not the primary
  key — see [04-database-schema.md](./04-database-schema.md).
- **Inserts are chunked at 30 rows per statement.** SQL Server rejects any
  single request with more than ~2100 bound parameters. Each row binds 53
  parameters (49 business columns + 4 audit columns), so 30 rows/chunk keeps
  every insert at 1,590 parameters — found the hard way during live testing,
  when a 500-row batch blew past the limit and took the whole request down
  with it.
- **Not wrapped in a database transaction.** Kysely's MSSQL dialect was
  observed, against this project's real SQL Server instance, to mismanage
  `BEGIN`/`ROLLBACK` state — a batch that had, in fact, committed
  successfully was still reported to the caller as failed. Because the
  operation is idempotent by construction (matched by `source_id`), atomicity
  isn't actually required: a partial failure partway through just means the
  next run's exists-check picks up whatever wasn't written, with no risk of
  duplication either way.
- **Nothing is ever deleted.** Every payment record the API has ever
  returned stays in the table permanently, forming a complete, durable audit
  trail rather than a rolling "yesterday only" snapshot.

## 5. Email alerts

After every trigger that actually runs (success or failure — not the
overlap-guard skip), `PaymentsSyncScheduler` calls `EmailService`:

- **Success** — `sendSyncSuccessEmail(summary)`: date range, rows
  fetched/inserted/updated, pages fetched, duration, and the run's
  correlation id (`syncRunId`).
- **Failure** — `sendSyncFailureEmail(context)`: date range attempted, the
  error message, how long the run had been going before it failed, and a
  pointer to check the application logs for the full stack trace.

Both are rendered as inline-CSS HTML (for cross-client compatibility — see
[src/notifications/templates/](../src/notifications/templates/)) and sent
over SMTP with STARTTLS. `npm run sync:once` (manual/ad-hoc runs) deliberately
does **not** send email, so testing by hand never generates alert noise —
see [05-operations.md](./05-operations.md).
