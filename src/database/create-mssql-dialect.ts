import type { MssqlDialect as MssqlDialectType } from 'kysely';
import * as Tarn from 'tarn';
import * as Tedious from 'tedious';
import { DatabaseConfig } from '../config/database.config';

/**
 * Builds Kysely's built-in MSSQL dialect from validated app config.
 *
 * `kysely` ships as ESM-only, while this project (and Nest's usual CLI
 * output) compiles to CommonJS — a static `import` would fail at runtime
 * with `ERR_REQUIRE_ESM`. Dynamically `import()`-ing it from this CJS
 * module is Node's supported interop path for consuming an ESM-only
 * package from CJS, and is why this function is async. `tedious`/`tarn`
 * are plain CommonJS, so they're imported normally.
 */
export async function createMssqlDialect(
  config: DatabaseConfig,
): Promise<MssqlDialectType> {
  const { MssqlDialect } = await import('kysely');

  return new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: config.poolMin,
        max: config.poolMax,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () =>
        new Tedious.Connection({
          server: config.host,
          authentication: {
            type: 'default',
            options: {
              userName: config.user,
              password: config.password,
            },
          },
          options: {
            // Mutually exclusive in Tedious: a named instance's port is
            // resolved dynamically via the SQL Browser service (UDP 1434),
            // so `port` is only sent when there's no instance name.
            ...(config.instanceName
              ? { instanceName: config.instanceName }
              : { port: config.port }),
            database: config.database,
            encrypt: config.encrypt,
            trustServerCertificate: config.trustServerCertificate,
            // Rows are returned as plain objects keyed by column name.
            rowCollectionOnRequestCompletion: true,
          },
        }),
    },
  });
}
