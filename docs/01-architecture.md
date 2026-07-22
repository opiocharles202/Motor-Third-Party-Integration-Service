# Architecture

## What this service is — and isn't

It is a **scheduled background worker**, not a web service. It boots via
NestJS's `NestFactory.createApplicationContext()` ([src/main.ts](../src/main.ts)),
which wires up the full Nest dependency-injection container — modules,
providers, config, lifecycle hooks — without starting an HTTP listener.
There is no controller anywhere in the codebase. That's deliberate: a
process with nothing listening for connections has no web attack surface to
defend, and this service has no reason to accept inbound requests — it only
ever *initiates* outbound calls, to the UIA API and to SQL Server, on its
own schedule.

## Module map

```mermaid
flowchart TB
    subgraph Bootstrap
        Main["main.ts<br/>createApplicationContext"]
    end

    subgraph Scheduling
        Scheduler["scheduler/<br/>PaymentsSyncScheduler"]
    end

    subgraph Orchestration
        Sync["payments-sync/<br/>PaymentsSyncService"]
        Mapper["payments-sync/mappers/<br/>payment-row.mapper"]
        Repo["payments-sync/<br/>PaymentsRepository"]
    end

    subgraph External
        UiaClient["uia-client/<br/>UiaClientService"]
    end

    subgraph Persistence
        Kysely["database/<br/>KyselyModule"]
        Schema["database/schema.ts"]
    end

    subgraph Alerts
        Email["notifications/<br/>EmailService + templates"]
    end

    subgraph Config
        Cfg["config/<br/>env.validation + *.config.ts"]
    end

    Main --> Scheduler
    Scheduler --> Sync
    Scheduler --> Email
    Sync --> UiaClient
    Sync --> Mapper
    Sync --> Repo
    Repo --> Kysely
    Kysely --> Schema
    UiaClient -->|HTTPS| ExtAPI[("UIA Payments API<br/>uiapayments.servicecops.com")]
    Kysely -->|tedious/TDS| DB[("SQL Server<br/>payments_printed")]
    Email -->|SMTP/STARTTLS| Mailbox[("Inbox")]
    Cfg -.provides typed config.-> Scheduler
    Cfg -.provides typed config.-> Sync
    Cfg -.provides typed config.-> UiaClient
    Cfg -.provides typed config.-> Kysely
    Cfg -.provides typed config.-> Email
```

## Module responsibilities

| Module | Path | Responsibility |
| --- | --- | --- |
| Config | [src/config/](../src/config/) | Loads and Joi-validates every environment variable once, at startup; exposes typed, namespaced config (`uia`, `database`, `sync`, `smtp`) via `@nestjs/config` |
| Database | [src/database/](../src/database/) | Builds the Kysely `MssqlDialect` connection pool, defines the `Database`/`PaymentsPrintedTable` typings, owns the migration that creates the table |
| UIA client | [src/uia-client/](../src/uia-client/) | The only code in the service that talks to the external API. Knows how to log in and fetch a page of records. Owns session-token caching and reactive re-login. Has **no** business logic — it does not know about dates, pagination strategy, or the database |
| Payments sync | [src/payments-sync/](../src/payments-sync/) | Orchestrates one full run: works out the date window, drives pagination against the UIA client, maps raw rows to DB rows, and upserts them via the repository |
| Scheduler | [src/scheduler/](../src/scheduler/) | Registers the nightly cron trigger, guards against overlapping runs, and — win or lose — asks Notifications to send the outcome email |
| Notifications | [src/notifications/](../src/notifications/) | Renders the HTML email bodies and sends them over SMTP. Never throws — a broken mail send is logged, not escalated into a sync failure |
| Common | [src/common/utils/](../src/common/utils/) | Small, shared, dependency-free helpers: date formatting, chunking, duration formatting, redaction, sleep |

## Why these boundaries

- **`uia-client` knows nothing about business rules.** It is a thin,
  swappable transport layer. If the external API ever changes its
  contract, the blast radius is contained to this one module and its DTOs
  ([src/uia-client/dto/](../src/uia-client/dto/)).
- **`payments-sync` knows nothing about HTTP or SQL syntax.** It talks to
  `UiaClientService` and `PaymentsRepository` through their public methods
  only — it has no `axios`/`tedious`/`kysely` imports of its own.
  `PaymentsSyncService.syncDateRange()` is also the single reusable entry
  point both the scheduler and the manual `npm run sync:once` script call —
  there is exactly one code path that performs a sync, so scheduled and
  manual runs can never silently diverge in behavior.
- **`notifications` never affects sync outcome.** `EmailService.send()`
  catches and logs any SMTP failure internally rather than letting it
  propagate — a broken mail server should never be indistinguishable from a
  broken sync in the logs, and it should never turn a *successful* sync into
  a *reported* failure either.
- **Everything reads config through `ConfigService`, never `process.env`
  directly** (outside of the `*.config.ts` factories themselves) — the Joi
  schema in [env.validation.ts](../src/config/env.validation.ts) is the one
  place that decides what's valid, and it runs before anything else does.
