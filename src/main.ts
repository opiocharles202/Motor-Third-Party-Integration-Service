import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

/**
 * This service has no inbound HTTP surface — it's a cron-only background
 * worker that only makes outbound calls (to the UIA API and to SQL Server).
 * `createApplicationContext` boots Nest's DI container without starting an
 * HTTP listener, which is the smallest possible attack surface: there is no
 * port for anything to connect to.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.createApplicationContext(AppModule);

  // Registers SIGINT/SIGTERM handlers that call each module's
  // onApplicationShutdown hook (stopping the cron job, closing the DB pool)
  // before the process exits.
  app.enableShutdownHooks();

  logger.log(
    'UIA payments sync service started (cron-only worker, no inbound HTTP).',
  );
}

bootstrap().catch((err) => {
  // Bootstrap failures (bad config, unreachable DB at startup, etc.) must
  // fail loudly and exit non-zero rather than leaving a half-started process.

  console.error('Fatal error during bootstrap:', err);
  process.exit(1);
});
