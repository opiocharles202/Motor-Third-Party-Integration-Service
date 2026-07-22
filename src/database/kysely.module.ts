import {
  Global,
  Inject,
  Module,
  OnApplicationShutdown,
  Provider,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Kysely as KyselyType } from 'kysely';
import { DatabaseConfig } from '../config/database.config';
import { createMssqlDialect } from './create-mssql-dialect';
import { Database } from './schema';

/** DI token for the singleton Kysely instance (Kysely has no class to inject by type alone). */
export const KYSELY = Symbol('KYSELY_CONNECTION');

const kyselyProvider: Provider = {
  provide: KYSELY,
  inject: [ConfigService],
  useFactory: async (configService: ConfigService) => {
    // `kysely` is ESM-only; dynamic import() is the supported way to load it
    // from this CommonJS-compiled project (see create-mssql-dialect.ts).
    const { Kysely } = await import('kysely');
    const config = configService.getOrThrow<DatabaseConfig>('database');
    const dialect = await createMssqlDialect(config);
    return new Kysely<Database>({ dialect });
  },
};

/**
 * Global module exposing a single shared `Kysely<Database>` connection pool
 * to the whole application. Marked `@Global` so feature modules only need
 * `KyselyModule` imported once (in `AppModule`) and can then
 * `@Inject(KYSELY)` anywhere to get the same pooled connection.
 */
@Global()
@Module({
  providers: [kyselyProvider],
  exports: [kyselyProvider],
})
export class KyselyModule implements OnApplicationShutdown {
  constructor(@Inject(KYSELY) private readonly db: KyselyType<Database>) {}

  /** Closes the connection pool gracefully on SIGINT/SIGTERM so the process can exit cleanly. */
  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}
