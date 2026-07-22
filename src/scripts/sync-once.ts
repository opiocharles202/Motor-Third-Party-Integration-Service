/**
 * Manual one-off trigger: `npm run sync:once`.
 *
 * Runs exactly the same fetch -> map -> upsert pipeline the nightly cron
 * job runs, but immediately and once. Useful for the initial end-to-end
 * verification against real credentials/DB, or to re-run a night's sync by
 * hand after investigating a failure — safe to re-run because
 * `PaymentsRepository.upsertPayments` never deletes and just re-upserts by
 * `source_id`.
 */
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PaymentsSyncService } from '../payments-sync/payments-sync.service';

async function main(): Promise<void> {
  const logger = new Logger('SyncOnce');
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const paymentsSyncService = app.get(PaymentsSyncService);
    const summary = await paymentsSyncService.syncYesterday();
    logger.log(`Manual sync run finished: ${JSON.stringify(summary)}`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('Manual sync run failed:', err);
  process.exitCode = 1;
});
