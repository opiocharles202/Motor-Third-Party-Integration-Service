# Configuration

Every setting the service reads comes from an environment variable. All of
them are validated once, at startup, by a Joi schema in
[src/config/env.validation.ts](../src/config/env.validation.ts) — if
anything required is missing or malformed, the process throws and exits
immediately rather than starting in a partially-configured state. Copy
[.env.example](../.env.example) to `.env` and fill in real values; `.env` is
gitignored and must never be committed.

## External UIA payments API

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `UIA_BASE_URL` | yes | — | Must be an `https://` URL — enforced at validation time, so a plaintext/misconfigured URL can never even reach the HTTP client |
| `UIA_USERNAME` | yes | — | Login username for `/AppLogin` |
| `UIA_PASSWORD` | yes | — | Login password. Never logged; see [06-security.md](./06-security.md) |
| `UIA_HTTP_TIMEOUT_MS` | no | `15000` | Per-request timeout for calls to the UIA API |

## SQL Server

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `DB_HOST` | yes | — | SQL Server hostname. Supports the `HOST\INSTANCE` named-instance form (e.g. `ICEA-TEST-001\NAVDEMO`) — when an instance name is present, `DB_PORT` is ignored and the port is resolved dynamically via the SQL Server Browser service (requires UDP 1434 reachable from this host to the SQL Server) |
| `DB_PORT` | no | `1433` | |
| `DB_NAME` | yes | — | Database must already exist — the service only creates the *table* (via migration), never the database itself |
| `DB_USER` | yes | — | Recommend a least-privilege login — see [06-security.md](./06-security.md) |
| `DB_PASSWORD` | yes | — | Never logged |
| `DB_ENCRYPT` | no | `true` | TDS-level encryption |
| `DB_TRUST_SERVER_CERT` | no | `false` | Set `true` only for a self-signed cert on a local/dev instance |
| `DB_POOL_MIN` | no | `0` | Tarn connection pool minimum |
| `DB_POOL_MAX` | no | `10` | Tarn connection pool maximum |

## Nightly sync schedule

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `SYNC_CRON` | no | `0 0 * * *` | Standard 5-field cron expression, evaluated in `SYNC_TIMEZONE` |
| `SYNC_TIMEZONE` | no | `Africa/Kampala` | IANA timezone name |
| `SYNC_PAGE_SIZE` | no | `500` | Rows requested per page from `/PaymentsPrinted`; capped at 5000 by validation |

## Email alerts (SMTP)

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `SMTP_HOST` | no | `smtp.gmail.com` | |
| `SMTP_PORT` | no | `587` | |
| `SMTP_SECURE` | no | `false` | `true` = implicit TLS (typically port 465); `false` = STARTTLS (typically port 587) |
| `SMTP_USER` | yes | — | Must be a valid email address. This is both the sending **and** the receiving account — alerts are sent to this same address, there's no separate "to" setting |
| `SMTP_PASSWORD` | yes | — | For Gmail this **must** be an [App Password](https://myaccount.google.com/apppasswords) (requires 2‑Step Verification), never the account's real login password |
| `SMTP_FROM_NAME` | no | `UIA Payments Sync` | Display name on the "From" header |

## Other

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | One of `development` \| `test` \| `production` |

## Adding a new config value

1. Add it to the Joi schema in `env.validation.ts` (with a sensible
   `.default()` if it's optional).
2. Add it to the relevant namespaced factory in `src/config/*.config.ts`
   (`registerAs('name', () => ({ ... }))`).
3. Read it elsewhere via `configService.getOrThrow<XConfig>('name')` —
   never via `process.env` directly outside the config factories.
4. Add it to `.env.example` with a comment.
