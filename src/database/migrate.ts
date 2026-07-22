/**
 * Standalone migration runner: `npm run migrate`.
 *
 * Deliberately independent of Nest's DI container (migrations must be
 * runnable before/without the app booting) but reuses the same env
 * validation and connection-building logic as the running app, so a
 * migration always talks to the exact same database the app would.
 */
import * as path from 'path';
import { promises as fs } from 'fs';
import * as dotenv from 'dotenv';
import { envValidationSchema } from '../config/env.validation';
import { databaseConfig } from '../config/database.config';
import { createMssqlDialect } from './create-mssql-dialect';
import { Database } from './schema';

async function main(): Promise<void> {
  dotenv.config();

  const { error } = envValidationSchema.validate(process.env, {
    allowUnknown: true,
    stripUnknown: false,
  });
  if (error) {
    throw new Error(`Invalid environment configuration: ${error.message}`);
  }

  // `kysely` is ESM-only; this script runs under ts-node in CommonJS mode,
  // so it's loaded via dynamic import() (Node's supported CJS->ESM interop).
  // `Migrator`/`FileMigrationProvider` live under the `kysely/migration`
  // subpath — Kysely deliberately excludes them from the main entrypoint.
  const { Kysely } = await import('kysely');
  const { Migrator, FileMigrationProvider } = await import('kysely/migration');

  const db = new Kysely<Database>({
    dialect: await createMssqlDialect(databaseConfig()),
  });

  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(__dirname, 'migrations'),
      // Migration files are plain .ts and this whole script runs under
      // ts-node's CommonJS require() hook — loading them the same way
      // (rather than via Node's native ESM import(), which doesn't know
      // how to handle .ts files without a separate ESM loader) keeps
      // everything on one consistent module system.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- see comment above
      import: (filePath: string) => Promise.resolve(require(filePath)),
    }),
  });

  const direction = process.argv.includes('--down') ? 'down' : 'up';
  const { error: migrationError, results } =
    direction === 'down'
      ? await migrator.migrateDown()
      : await migrator.migrateToLatest();

  for (const result of results ?? []) {
    if (result.status === 'Success') {
      console.log(
        `[migrate] ${result.direction} "${result.migrationName}" - OK`,
      );
    } else if (result.status === 'Error') {
      console.error(
        `[migrate] ${result.direction} "${result.migrationName}" - FAILED`,
      );
    }
  }

  await db.destroy();

  if (migrationError) {
    console.error('[migrate] migration run failed:', migrationError);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[migrate] fatal error:', err);
  process.exitCode = 1;
});
