# UIA Payments Sync — Documentation

This folder is the source of truth for how the service is designed and how it
operates. Start here, then follow the links below for the topic you need.

| Doc | Covers |
| --- | --- |
| [01-architecture.md](./01-architecture.md) | Module layout, responsibilities, how the pieces fit together |
| [02-process-flow.md](./02-process-flow.md) | Step-by-step nightly run, with sequence/flow diagrams |
| [03-configuration.md](./03-configuration.md) | Every environment variable, what it does, and its default |
| [04-database-schema.md](./04-database-schema.md) | The `payments_printed` table, its columns, keys, and indexes |
| [05-operations.md](./05-operations.md) | Install, migrate, run, test, and the email alerts you'll receive |
| [06-security.md](./06-security.md) | The security posture and the reasoning behind each control |
| [07-windows-service.md](./07-windows-service.md) | How the worker runs as a native Windows Service — design choices, how it was built, step-by-step install/uninstall |
| [08-server-deployment-troubleshooting.md](./08-server-deployment-troubleshooting.md) | Real issues hit deploying to a fresh server (env config, named SQL instances, DB permissions) — symptom, cause, fix, and why |

## One-paragraph summary

The service is a NestJS background worker with **no inbound network
surface** — it never listens on a port. Once a night, at a scheduled time,
it logs into the external UIA payments system, pages through the previous
day's printed-payment records, and upserts them into a SQL Server table by
the source system's own record id. Nothing is ever deleted, so the table is
a permanent, append-and-update history. Every scheduled run — whether it
succeeds or throws — sends an email report to the configured mailbox so a
human always knows what happened without having to go find the logs.
