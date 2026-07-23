import { registerAs } from '@nestjs/config';

export interface DatabaseConfig {
  host: string;
  /** Named SQL Server instance (the part after `\` in `HOST\INSTANCE`), if any. Mutually exclusive with `port` at the Tedious layer — a named instance's port is resolved dynamically via the SQL Browser service (UDP 1434). */
  instanceName?: string;
  port: number;
  database: string;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
  poolMin: number;
  poolMax: number;
}

/**
 * Splits the common `HOST\INSTANCE` SQL Server address form (e.g.
 * `ICEA-TEST-001\NAVDEMO`) into its parts. Tedious doesn't parse this
 * ODBC/SqlClient-style syntax itself — it needs the instance name passed
 * separately via `options.instanceName`.
 */
function parseDbHost(rawHost: string): { host: string; instanceName?: string } {
  const [host, instanceName] = rawHost.split('\\');
  return instanceName ? { host, instanceName } : { host };
}

/** Namespaced config for the SQL Server connection. */
export const databaseConfig = registerAs('database', (): DatabaseConfig => {
  const { host, instanceName } = parseDbHost(process.env.DB_HOST as string);

  return {
    host,
    instanceName,
    port: Number(process.env.DB_PORT ?? 1433),
    database: process.env.DB_NAME as string,
    user: process.env.DB_USER as string,
    password: process.env.DB_PASSWORD as string,
    encrypt: (process.env.DB_ENCRYPT ?? 'true') === 'true',
    trustServerCertificate:
      (process.env.DB_TRUST_SERVER_CERT ?? 'false') === 'true',
    poolMin: Number(process.env.DB_POOL_MIN ?? 0),
    poolMax: Number(process.env.DB_POOL_MAX ?? 10),
  };
});
