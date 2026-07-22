# Running as a Windows Service

This doc walks through how the worker was wired up to run as a native
Windows Service — what was built, why each piece exists, and the exact
steps to reproduce, use, or extend it. For the short day-to-day command
reference, see [05-operations.md](./05-operations.md#windows-service).

## Why a Windows Service

The worker ([src/main.ts](../src/main.ts)) is a long-running Node process
with no inbound HTTP — `npm run start:prod` runs it in the foreground of
whatever shell launched it. That's fine for a manual check, but for
production on a Windows server it needs to:

- start automatically on boot, without anyone logging in,
- keep running after the operator's session/RDP connection ends,
- restart itself if it crashes,
- run under a service account rather than a personal login.

A Windows Service gives you all four for free via the Service Control
Manager (`services.msc` / `sc` / PowerShell's `*-Service` cmdlets).

## Approach chosen: node-windows

There are two common ways to wrap a Node process as a Windows Service:

| Approach | What it is | Tradeoff |
| --- | --- | --- |
| **node-windows** (chosen) | npm package; generates install/uninstall scripts committed to the repo | Everything lives in-repo as code; no extra tool to install on the server beyond `npm install` |
| NSSM | standalone `nssm.exe`, wraps any command as a service via a couple of CLI commands | No repo/code changes, but `nssm.exe` has to be present on the server outside of npm |

`node-windows` was picked so the whole install/uninstall procedure is
ordinary project code (reviewable, versioned, no separate binary to source
and trust). Internally it uses [winsw](https://github.com/winsw/winsw) — it
generates a small wrapper `.exe` + `.xml` config, and the actual Windows
Service just runs that wrapper, which in turn spawns `node dist/main.js`.

## What was added

```
src/scripts/
  windows-service.config.ts   # shared name/paths used by both scripts below
  install-service.ts          # registers + starts the service
  uninstall-service.ts        # stops + removes the service
  node-windows.d.ts           # TypeScript augmentation (see "Gotchas" below)
```

plus:

- `node-windows` added to `dependencies`, `@types/node-windows` to
  `devDependencies`.
- Two new `package.json` scripts: `service:install`, `service:uninstall`.
- `/daemon` added to `.gitignore` (generated wrapper files, described below).

### 1. `windows-service.config.ts` — shared config

```ts
export const SERVICE_NAME = 'UIA Payments Sync';
export const SERVICE_DESCRIPTION =
  'Nightly UIA payments background sync worker (cron-only, no inbound HTTP).';

export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
export const SERVICE_SCRIPT = path.join(PROJECT_ROOT, 'dist', 'main.js');
export const SERVICE_DAEMON_DIR = PROJECT_ROOT;
```

Both the install and uninstall scripts import from here so the name/paths
can never drift between the two — if they don't agree on the service name
or the wrapper-files directory, node-windows treats them as unrelated
services and uninstall silently no-ops.

**Why `SERVICE_DAEMON_DIR = PROJECT_ROOT` and not `dist`**: node-windows
defaults to writing its generated wrapper `.exe`/`.xml` and stdout/stderr
log files into a `daemon/` folder *next to the target script* — i.e.
`dist/daemon/` if you don't override it. But `nest-cli.json` has
`"deleteOutDir": true`, meaning every `nest build` **deletes the entire
`dist/` folder** before rebuilding. That would wipe out the wrapper files a
running service depends on out from under it. Passing `PROJECT_ROOT` to
`install()`/`directory()` puts them at `<project root>/daemon/` instead —
outside `dist/`, safe from `deleteOutDir`.

### 2. `install-service.ts`

```ts
import { Service } from 'node-windows';
import {
  PROJECT_ROOT,
  SERVICE_DAEMON_DIR,
  SERVICE_DESCRIPTION,
  SERVICE_NAME,
  SERVICE_SCRIPT,
} from './windows-service.config';

const svc = new Service({
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  script: SERVICE_SCRIPT,
  workingDirectory: PROJECT_ROOT,
});

svc.on('invalidinstallation', () => { /* existing install is missing files */ });
svc.on('alreadyinstalled', () => { /* no-op, already there */ });
svc.on('install', () => svc.start());
svc.on('start', () => console.log(`Service "${SERVICE_NAME}" started.`));
svc.on('error', (err) => { console.error(err); process.exitCode = 1; });

svc.install(SERVICE_DAEMON_DIR);
```

Key detail: `workingDirectory: PROJECT_ROOT`. `ConfigModule.forRoot()` in
[app.module.ts](../src/app.module.ts) reads `.env` from `process.cwd()` by
default (no explicit `envFilePath`). A Windows Service, unless told
otherwise, launches with an arbitrary working directory — so without this,
the running service wouldn't find `.env` at all. Setting it explicitly
means the service reads the exact same `.env` as `npm run start:prod`.

### 3. `uninstall-service.ts`

```ts
const svc = new Service({ name: SERVICE_NAME, description: SERVICE_DESCRIPTION, script: SERVICE_SCRIPT, workingDirectory: PROJECT_ROOT });

svc.directory(PROJECT_ROOT); // see "Gotchas" below — required for uninstall to find the right files
svc.uninstall();
```

### 4. `package.json`

```json
"service:install": "ts-node -r tsconfig-paths/register src/scripts/install-service.ts",
"service:uninstall": "ts-node -r tsconfig-paths/register src/scripts/uninstall-service.ts"
```

Same `ts-node` invocation style already used by `migrate` and `sync:once`,
so no new runner tooling was introduced.

## Gotchas hit while building this

These aren't things you need to redo — they're already fixed in the files
above — but they explain a couple of non-obvious lines in the code.

**1. `@types/node-windows` is incomplete.**
The published type definitions are missing `workingDirectory` on the
service config object and the `directory()` instance method entirely
(both exist in the actual runtime library — see
`node_modules/node-windows/lib/daemon.js`). Rather than sprinkling `as any`
at every call site, `node-windows.d.ts` uses TypeScript's *declaration
merging* to patch the ambient types in place:

```ts
export {}; // makes this a module, so the `declare module` below augments
           // the existing @types/node-windows ambient module instead of
           // replacing it outright

declare module 'node-windows' {
  interface ServiceConfig {
    workingDirectory?: string;
  }
  interface Service {
    directory(dir?: string): string;
  }
}
```

The `export {}` matters: without any top-level `import`/`export`, TS treats
a file as a global script, and `declare module 'node-windows' { ... }`
would then **replace** the real ambient module instead of merging into it
— which briefly manifested as `'Service' only refers to a type, but is
being used as a value here` when this was first written.

**2. `ts-node` didn't pick up that `.d.ts` file by default.**
Even after fixing the merge, `npm run service:install` still failed to
compile with the same "unknown property" error — while a plain
`tsc --noEmit` passed. Reason: `ts-node` (without `"ts-node": {"files":
true}` in tsconfig) only compiles files it can reach by following
`import`/`require` from the entry point; a `.d.ts` that's never imported
anywhere is invisible to it, even though `tsc` (which scans the whole
`include` glob) sees it fine. Fixed with an explicit triple-slash reference
in `windows-service.config.ts` (which both scripts already import),
forcing it into ts-node's compiled set regardless of file-discovery mode:

```ts
/// <reference path="./node-windows.d.ts" />
```

**3. `uninstall()` needs `directory()` called first.**
node-windows resolves *where the wrapper files live* differently for
install vs. uninstall. `install(dir)` takes the directory as an explicit
argument. `uninstall()` takes no such argument — it always reads from an
internal `_directory` field that, unless told otherwise, defaults to
`path.dirname(script)` (i.e. `dist/`, not the `PROJECT_ROOT/daemon` we
actually used). Calling the exposed `directory(PROJECT_ROOT)` method
before `uninstall()` overwrites that internal field so uninstall looks in
the same place install actually wrote to — otherwise uninstall would
report `alreadyuninstalled` even though the service is very much installed
and running.

## Step-by-step: how it was installed

```bash
# 1. Install the packages (one-time)
npm install node-windows
npm install --save-dev @types/node-windows

# 2. Build — the service runs compiled output, not source
npm run build          # produces dist/main.js

# 3. Install + start the service — must be run from an elevated
#    (Administrator) shell; registering a service requires admin rights
npm run service:install
```

Expected output on success:

```
Installing service "UIA Payments Sync" for <path>\dist\main.js ...
Service "UIA Payments Sync" installed — starting it now.
Service "UIA Payments Sync" started.
```

### Verifying it actually took

```powershell
sc query "uiapaymentssync.exe"
```

(The registered service name is the descriptive name with spaces stripped
and `.exe` appended — that's a winsw convention, not something configured
here.) Expect `STATE: 4 RUNNING`.

Then check the app itself actually booted cleanly (as opposed to just the
wrapper process existing):

```powershell
Get-Content .\daemon\uiapaymentssync.out.log -Tail 30
Get-Content .\daemon\uiapaymentssync.err.log -Tail 30
```

A healthy start looks like the same Nest bootstrap log lines you'd see
running `npm run start:prod` directly, ending with:

```
[PaymentsSyncScheduler] Scheduled nightly payments sync (cron="0 0 * * *", timezone="Africa/Kampala")
[Bootstrap] UIA payments sync service started (cron-only worker, no inbound HTTP).
```

with an empty `err.log`.

### After a code change

The service runs whatever is currently in `dist/main.js` — it does not
rebuild itself. Stop it before rebuilding (rebuilding while it's running
races `deleteOutDir` against the service trying to read the file):

```powershell
Stop-Service "UIA Payments Sync"
npm run build
Start-Service "UIA Payments Sync"
```

### Removing it

```bash
npm run service:uninstall   # also from an elevated shell
```

This stops the service, unregisters it from the Service Control Manager,
and deletes the generated wrapper files under `daemon/`.

## Where things live afterward

| Path | What |
| --- | --- |
| `daemon/uiapaymentssync.exe` + `.xml` | Generated winsw wrapper + its config (regenerated by `service:install`, gitignored) |
| `daemon/uiapaymentssync.out.log` | stdout — the app's own Nest/application logs |
| `daemon/uiapaymentssync.err.log` | stderr — uncaught exceptions, wrapper-level errors |
| `daemon/uiapaymentssync.wrapper.log` | winsw's own lifecycle log (start/stop/restart events) |
| Windows Event Viewer → Application log, source "UIA Payments Sync Monitor" | Service-level install/start/stop/error events node-windows itself logs |
