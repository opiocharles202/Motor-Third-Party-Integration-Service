import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { getYesterdayDateString } from '../common/utils/date';
import { SyncConfig } from '../config/sync.config';
import { EmailService } from '../notifications/email.service';
import { PaymentsSyncService } from '../payments-sync/payments-sync.service';

/** Name the job is registered under in Nest's SchedulerRegistry (useful for tests/ops tooling). */
export const PAYMENTS_SYNC_CRON_JOB_NAME = 'payments-sync-nightly';

/**
 * Registers and drives the nightly payments sync.
 *
 * Uses `SchedulerRegistry.addCronJob` (dynamic registration) rather than the
 * static `@Cron(...)` decorator because the schedule and timezone come from
 * validated env config (`SYNC_CRON`/`SYNC_TIMEZONE`), not a compile-time
 * literal.
 */
@Injectable()
export class PaymentsSyncScheduler
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(PaymentsSyncScheduler.name);

  /** Simple in-process guard: at a once-daily cadence this should never be
   * contended, but it protects against a hung previous run overlapping with
   * the next trigger and racing on the same DB delete/insert window. */
  private isRunning = false;

  private job?: CronJob;

  constructor(
    private readonly paymentsSyncService: PaymentsSyncService,
    private readonly configService: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly emailService: EmailService,
  ) {}

  onModuleInit(): void {
    const sync = this.configService.getOrThrow<SyncConfig>('sync');

    const job = new CronJob(
      sync.cron,
      () => {
        void this.runSync();
      },
      null,
      false,
      sync.timezone,
    );

    this.schedulerRegistry.addCronJob(PAYMENTS_SYNC_CRON_JOB_NAME, job);
    job.start();
    this.job = job;

    this.logger.log(
      `Scheduled nightly payments sync (cron="${sync.cron}", timezone="${sync.timezone}")`,
    );
  }

  /** Stops the cron timer so the process can exit cleanly on shutdown. */
  async onApplicationShutdown(): Promise<void> {
    await this.job?.stop();
  }

  /**
   * Runs one sync, guarded against overlapping with an in-progress run.
   * Never throws — always emails an alert reporting the outcome (this is
   * the one entry point that does; `npm run sync:once` deliberately stays
   * silent so manual/test runs don't generate alert noise).
   */
  async runSync(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn(
        'Skipping this trigger: a previous payments sync run is still in progress',
      );
      return;
    }

    this.isRunning = true;
    const startedAt = Date.now();
    // Computed independently of the sync itself so it's available for the
    // failure alert even if the run fails before producing a summary.
    const sync = this.configService.getOrThrow<SyncConfig>('sync');
    const attemptedDate = getYesterdayDateString(sync.timezone);

    try {
      const summary = await this.paymentsSyncService.syncYesterday();
      await this.emailService.sendSyncSuccessEmail(summary);
    } catch (err) {
      this.logger.error(
        'Nightly payments sync failed',
        err instanceof Error ? err.stack : String(err),
      );
      await this.emailService.sendSyncFailureEmail({
        fromDate: attemptedDate,
        toDate: attemptedDate,
        error: err,
        durationMs: Date.now() - startedAt,
      });
    } finally {
      this.isRunning = false;
    }
  }
}
