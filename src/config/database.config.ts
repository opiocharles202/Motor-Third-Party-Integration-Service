import { registerAs } from '@nestjs/config';

export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
  poolMin: number;
  poolMax: number;
}

/** Namespaced config for the SQL Server connection. */
export const databaseConfig = registerAs('database', (): DatabaseConfig => ({
  host: process.env.DB_HOST as string,
  port: Number(process.env.DB_PORT ?? 1433),
  database: process.env.DB_NAME as string,
  user: process.env.DB_USER as string,
  password: process.env.DB_PASSWORD as string,
  encrypt: (process.env.DB_ENCRYPT ?? 'true') === 'true',
  trustServerCertificate:
    (process.env.DB_TRUST_SERVER_CERT ?? 'false') === 'true',
  poolMin: Number(process.env.DB_POOL_MIN ?? 0),
  poolMax: Number(process.env.DB_POOL_MAX ?? 10),
}));
