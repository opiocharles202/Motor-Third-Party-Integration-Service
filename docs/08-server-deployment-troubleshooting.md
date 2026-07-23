# Server Deployment Troubleshooting

A blow-by-blow record of every issue hit while deploying this service to a
fresh server for the first time (target: `ICEA-TEST-001\NAVDEMO`, database
`MTP_staging`, login `mtp_user`), in the order they were encountered. Each
entry has the exact symptom, the root cause, the fix, and — since the user
asked for this precisely because it's likely to recur — why that fix was
chosen over the alternatives, and whether it needs to be redone next time.

This is meant to be searched by error text when the same thing happens
again, not read top-to-bottom.

## Quick index

| Symptom (search for this) | Jump to |
| --- | --- |
| `Invalid environment configuration: "UIA_BASE_URL" is required` | [1](#1-invalid-environment-configuration-uia_base_url-is-required) |
| `injected env (0) from .env` | [1](#1-invalid-environment-configuration-uia_base_url-is-required) |
| `TimeoutError: Failed to connect to ... - socket hang up` (with a `\` in the host name) | [2](#2-timeouterror-failed-to-connect-to-hostinstance---socket-hang-up) |
| `RequestError` ... `Msg 262` / `CREATE TABLE permission denied` | [3](#3-msg-262-create-table-permission-denied) |
| `RequestError: The database principal 'dbo' does not exist or user is not a member.` | [4](#4-the-database-principal-dbo-does-not-exist-or-user-is-not-a-member) |

---

## 1. `Invalid environment configuration: "UIA_BASE_URL" is required`

**Symptom:**

```
? injected env (0) from .env // tip: ? secrets for agents [www.dotenvx.com]
[migrate] fatal error: Error: Invalid environment configuration: "UIA_BASE_URL" is required
```

**Root cause:** `.env` is (correctly) gitignored — it holds real secrets and
must never be committed. Cloning the repo onto the new server only brought
`.env.example`; nobody had created a real `.env` yet on that machine. `dotenv`
reported `injected env (0)` — zero variables read — because the file it
looks for didn't exist at all.

Once a `.env` was created but only the `DB_*` section was filled in (copied
from an earlier message that only mentioned the database), the *exact same
error* came back, because `envValidationSchema` ([env.validation.ts](../src/config/env.validation.ts))
validates the **entire** env — `UIA_BASE_URL`/`UIA_USERNAME`/`UIA_PASSWORD`
and `SMTP_USER`/`SMTP_PASSWORD` are just as `.required()` as the `DB_*`
fields — even though `npm run migrate` itself only touches the database.

**Solution:**

```cmd
copy .env.example .env
notepad .env
```

Fill in **every** value the schema requires, not just the section that
seems relevant to the command you're about to run — UIA credentials and
SMTP credentials included, even for a database-only operation like
`migrate`.

**Why this solution:** `migrate.ts` deliberately reuses the app's full
validation schema ([migrate.ts:20-26](../src/database/migrate.ts#L20-L26))
rather than a migration-specific subset, so that a migration always
validates against the exact same config the app itself will run with —
catching a broken `.env` before `npm run start:prod`/the Windows Service
ever gets a chance to fail the same way at 2am. The alternative (a
separate, smaller schema just for `migrate`) would let a `.env` pass
migration-time validation and then fail at service-start time instead,
which is strictly worse — better to fail once, immediately, with every
problem listed at once.

**Windows-specific gotcha to watch for**: Notepad can silently save `.env`
as `.env.txt` (hidden extension) or in UTF-16 encoding — either reproduces
this *exact* `injected env (0)` error even though you're sure you saved
real values into the file. After saving, always verify:

```cmd
dir .env*
type .env
```

You should see exactly one file named `.env` (no `.txt`), and `type .env`
should print plain `KEY=value` lines — garbled/spaced-out characters in
the output is the UTF-16 tell.

**Will this recur?** Yes, on every *new* machine (new server, a
colleague's laptop, a rebuild from scratch) — `.env` is never shipped by
git on purpose. It will not recur on a machine that already has a working
`.env`.

---

## 2. `TimeoutError: Failed to connect to <HOST>\<INSTANCE> - socket hang up`

**Symptom:**

```
[migrate] migration run failed: TimeoutError: Failed to connect to ICEA-TEST-001\NAVDEMO:1433 - socket hang up
```

**Root cause:** `DB_HOST` was set to `ICEA-TEST-001\NAVDEMO` — the
`HOST\INSTANCE` named-instance syntax familiar from ODBC/SqlClient
connection strings. The `tedious` driver (which this project's Kysely MSSQL
dialect uses) does **not** parse that syntax on its own — before this was
fixed, [create-mssql-dialect.ts](../src/database/create-mssql-dialect.ts)
passed `config.host` straight through as Tedious's `server` option, so
Tedious tried to resolve the literal string `"ICEA-TEST-001\NAVDEMO"` as a
DNS hostname, which can never succeed, and it hung until timing out.

Named SQL Server instances normally listen on a *dynamic* port, not the
fixed 1433 — clients are expected to ask the **SQL Server Browser service**
(UDP 1434) which port a given instance name is currently on, then connect
to that. There was previously no code path for that at all.

**Solution:** Code fix, in [database.config.ts](../src/config/database.config.ts)
and [create-mssql-dialect.ts](../src/database/create-mssql-dialect.ts) —
`DB_HOST` is now parsed for a `\`, splitting it into `host` +
`instanceName`. When an instance name is present, it's passed to Tedious
via `options.instanceName`, and `options.port` is omitted entirely (the two
are mutually exclusive in Tedious — specifying both is invalid, since the
instance name implies "resolve the port dynamically"). See commit
`2700237`. No `.env` change was needed — `DB_HOST=ICEA-TEST-001\NAVDEMO`
was already the right value once the code understood it; `DB_PORT` is now
simply ignored for named-instance connections.

**Why this solution over the alternative** (asking for the instance's
actual static TCP port and setting `DB_HOST=ICEA-TEST-001` /
`DB_PORT=<that port>` instead): the code fix was chosen because it matches
how the server's address was actually given (`HOST\INSTANCE`, matching
what a DBA would type into SSMS) rather than requiring an extra manual step
to go find a specific port number every time a named instance is involved.
The tradeoff is that this approach depends on the SQL Server Browser
service running on the DB server and **UDP 1434 being reachable** between
this server and it — if a firewall blocks that port, connecting to a named
instance by name will fail again with a similar-looking timeout, and at
that point getting the actual static port from whoever manages
`ICEA-TEST-001` (or configuring the instance for a static port) becomes the
only option.

**Will this recur?** Only when connecting to another *named* SQL Server
instance (`HOST\INSTANCE` in `DB_HOST`) from a network where UDP 1434 isn't
reachable to that host. A default/unnamed instance (plain hostname, fixed
port) was never affected by this bug and needs no special handling.

---

## 3. `Msg 262` / `CREATE TABLE permission denied`

**Symptom:**

```
code: 'EREQUEST',
number: 262,
state: 1,
class: 14,
serverName: 'ICEA-TEST-001\\NAVDEMO',
```

Stack trace pointed at `Migrator.#ensureMigrationTableExists` →
`Migrator.#createIfNotExists` — i.e. this failed before the migration file
even ran, on Kysely's own internal bookkeeping table.

**Root cause:** The connection now worked (issue #2 was fixed), but the
login in `.env` (`mtp_user`) didn't have permission to create tables in
`MTP_staging` at all. This is a direct consequence of following this
project's own least-privilege recommendation
([06-security.md](./06-security.md#L69-L72)) too literally: the *runtime*
login is supposed to have only `SELECT`/`INSERT`/`UPDATE` on
`payments_printed` — but that table doesn't exist yet the first time you
run `migrate`, and creating it is a DDL operation that plain
`SELECT`/`INSERT`/`UPDATE` grants don't cover.

A manual test of "can `mtp_user` create a table" initially seemed to
contradict this (it succeeded) — but that test turned out to have been run
over SSMS's default **Windows Authentication**, connected as
`ICEA_UG2\airoot` (a full `dbo`-level account), not actually as `mtp_user`
at all. Confirmed by running:

```sql
SELECT SUSER_SNAME(), USER_NAME(), DB_NAME();
```

which showed `ICEA_UG2\airoot` / `dbo` — not `mtp_user`. Lesson: SSMS
silently defaulting to Windows Auth instead of the SQL login you intend to
test as is an easy way to get a false negative on a permissions
investigation. Always explicitly pick **SQL Server Authentication** and
type the login name when testing a specific account's permissions.

**Solution:** Granted the missing DDL rights directly to `mtp_user`
(executed from an actually-privileged session):

```sql
USE MTP_staging;
GRANT CREATE TABLE TO mtp_user;
GRANT ALTER ON SCHEMA::dbo TO mtp_user;
```

(`ALTER ON SCHEMA::dbo` was included because `CREATE TABLE` alone isn't
sufficient unless the login owns the target schema — migrations create
tables in the default `dbo` schema, so the login also needs rights to
place objects there.)

**Why this solution:** Granting the two specific permissions needed
(`CREATE TABLE`, `ALTER ON SCHEMA::dbo`) rather than jumping straight to
`db_owner` keeps the login's footprint as small as it can be *for this
particular error* — though as issue #4 shows, it turned out not to be
enough on its own for Kysely's migration locking. It's still the right
first step: minimal permissions, add more only when a specific, understood
error demands it, rather than pre-emptively over-granting.

**Will this recur?** Only the first time a *new* database is migrated
against a least-privilege login that doesn't have DDL rights yet. Once a
login has run its first migration successfully and had DDL rights revoked
again (see #4's cleanup step), the same revoke/re-grant dance repeats for
every future schema change unless the login is left with standing DDL
rights permanently (a tradeoff the team hasn't chosen to make here).

---

## 4. `The database principal 'dbo' does not exist or user is not a member.`

**Symptom:**

```
migration run failed: RequestError: The database principal 'dbo' does not exist or user is not a member.
code: 'EREQUEST', number: 1202, state: 1, class: 16,
procName: 'sys.xp_userlock',
```

Stack trace: `MssqlAdapter.#releaseMigrationLock` → `runWithLock` →
`Migrator.#migrate`.

**Root cause:** This is a hard-coded behavior in **Kysely itself**, not
this project's code. `node_modules/kysely/dist/dialect/mssql/mssql-adapter.js`:

```js
const LOCK_PRINCIPAL = 'dbo';
// ...
await sql`exec sp_getapplock @DbPrincipal = ${sql.lit(LOCK_PRINCIPAL)}, ...`
```

Before running any migration, Kysely takes out a session-level SQL Server
application lock (`sp_getapplock`/`sp_releaseapplock`) so two migration
runs can never race each other. It always requests that lock under the
database principal `'dbo'`. Per Microsoft's docs for `sp_getapplock`,
`@DbPrincipal` must name a role/user the calling login is actually a
member of — and granting `CREATE TABLE` + `ALTER ON SCHEMA::dbo` (issue #3)
does **not** make a login a member of `dbo`/`db_owner`. Only membership in
the `db_owner` fixed database role satisfies this check.

**Solution:** Temporarily elevate the login to `db_owner`, run the
migration, then drop back down to least privilege afterward:

```sql
-- before migrating
USE MTP_staging;
ALTER ROLE db_owner ADD MEMBER mtp_user;

-- npm run migrate  <-- run this now, from the server

-- after migrating, lock it back down
ALTER ROLE db_owner DROP MEMBER mtp_user;
REVOKE CREATE TABLE FROM mtp_user;
REVOKE ALTER ON SCHEMA::dbo FROM mtp_user;
GRANT SELECT, INSERT, UPDATE ON payments_printed TO mtp_user;
```

This is exactly the sequence that was run and confirmed working in this
deployment.

**Why this solution over the alternatives:**
- *Leaving `mtp_user` in `db_owner` permanently* would make the "least
  privilege for the runtime login" recommendation in
  [06-security.md](./06-security.md) meaningless — the runtime process
  would have full ownership of the database at all times, not just
  `SELECT`/`INSERT`/`UPDATE` on one table, for no ongoing benefit (the app
  itself never issues DDL after startup).
- *Patching Kysely* to not hard-code `'dbo'` isn't realistic — it's
  upstream library behavior, not something this project can safely
  override without forking a dependency.
- *Migrating under a separate, permanently-privileged login* (distinct
  from the runtime login) was considered but not implemented — it would
  need a second set of DB credentials and a way to select which one
  `migrate.ts` uses, which is more moving parts than a short-lived
  `ALTER ROLE ... ADD MEMBER` / `DROP MEMBER` pair run by hand for what is,
  in practice, an infrequent operation (new installs, or adding a new
  migration file later).

**Will this recur?** Yes — **every time a migration needs to run** against
a login that isn't currently a member of `db_owner` in that database:
first-time setup on any new server/database, and again for any future
migration file added to [src/database/migrations/](../src/database/migrations/),
since the least-privilege cleanup step in #3/#4 removes the rights each
time. Treat "temporarily add to `db_owner`, migrate, remove from
`db_owner`" as a standing, repeatable procedure — not a one-off fix.

---

## End-to-end sequence, for next time

For a brand new server/database, the full set of steps discovered above,
in order:

```cmd
:: 1. Create .env (never committed) and fill in every value, not just DB_*
copy .env.example .env
notepad .env
```

```sql
-- 2. Temporarily elevate the app's DB login so Kysely's migration lock
--    (which always runs as 'dbo') and the CREATE TABLE it needs both work
USE MTP_staging;
ALTER ROLE db_owner ADD MEMBER mtp_user;
```

```cmd
:: 3. Run the migration
npm run migrate
```

```sql
-- 4. Lock the login back down to least privilege for day-to-day running
USE MTP_staging;
ALTER ROLE db_owner DROP MEMBER mtp_user;
REVOKE CREATE TABLE FROM mtp_user;
REVOKE ALTER ON SCHEMA::dbo FROM mtp_user;
GRANT SELECT, INSERT, UPDATE ON payments_printed TO mtp_user;
```

Note: if `DB_HOST` in `.env` names a **named SQL Server instance**
(`HOST\INSTANCE`, e.g. `ICEA-TEST-001\NAVDEMO`), UDP 1434 must be reachable
from this server to the database server for the instance-name lookup to
succeed (see issue #2) — this is a network/firewall prerequisite, not
something fixable from `.env` or application code.
