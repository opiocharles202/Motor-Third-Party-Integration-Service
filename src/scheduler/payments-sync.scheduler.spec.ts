import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { EmailService } from '../notifications/email.service';
import { PaymentsSyncService } from '../payments-sync/payments-sync.service';
import {
  PAYMENTS_SYNC_CRON_JOB_NAME,
  PaymentsSyncScheduler,
} from './payments-sync.scheduler';

jest.mock('cron', () => {
  return {
    CronJob: jest.fn().mockImplementation(function (
      this: any,
      cronTime: string,
      onTick: () => void,
      _onComplete: null,
      _start: boolean,
      timeZone: string,
    ) {
      this.cronTime = cronTime;
      this.onTick = onTick;
      this.timeZone = timeZone;
      this.start = jest.fn();
      this.stop = jest.fn();
    }),
  };
});

describe('PaymentsSyncScheduler', () => {
  let paymentsSyncService: jest.Mocked<
    Pick<PaymentsSyncService, 'syncYesterday'>
  >;
  let schedulerRegistry: jest.Mocked<Pick<SchedulerRegistry, 'addCronJob'>>;
  let configService: Pick<ConfigService, 'getOrThrow'>;
  let emailService: jest.Mocked<
    Pick<EmailService, 'sendSyncSuccessEmail' | 'sendSyncFailureEmail'>
  >;
  let scheduler: PaymentsSyncScheduler;

  beforeEach(() => {
    jest.clearAllMocks();
    paymentsSyncService = {
      syncYesterday: jest.fn().mockResolvedValue({} as any),
    };
    schedulerRegistry = { addCronJob: jest.fn() };
    configService = {
      getOrThrow: jest.fn().mockReturnValue({
        cron: '0 0 * * *',
        timezone: 'Africa/Kampala',
        pageSize: 500,
      }),
    };
    emailService = {
      sendSyncSuccessEmail: jest.fn().mockResolvedValue(undefined),
      sendSyncFailureEmail: jest.fn().mockResolvedValue(undefined),
    };

    scheduler = new PaymentsSyncScheduler(
      paymentsSyncService as unknown as PaymentsSyncService,
      configService as ConfigService,
      schedulerRegistry as unknown as SchedulerRegistry,
      emailService as unknown as EmailService,
    );
  });

  it('registers and starts a cron job using the configured schedule and timezone on init', () => {
    scheduler.onModuleInit();

    expect(CronJob).toHaveBeenCalledWith(
      '0 0 * * *',
      expect.any(Function),
      null,
      false,
      'Africa/Kampala',
    );
    expect(schedulerRegistry.addCronJob).toHaveBeenCalledWith(
      PAYMENTS_SYNC_CRON_JOB_NAME,
      expect.anything(),
    );
    const [, registeredJob] = schedulerRegistry.addCronJob.mock.calls[0];
    expect((registeredJob as any).start).toHaveBeenCalled();
  });

  it('runs the sync exactly once per call and emails a success alert', async () => {
    const summary = { rowsFetched: 62 } as any;
    paymentsSyncService.syncYesterday.mockResolvedValueOnce(summary);

    await scheduler.runSync();

    expect(paymentsSyncService.syncYesterday).toHaveBeenCalledTimes(1);
    expect(emailService.sendSyncSuccessEmail).toHaveBeenCalledWith(summary);
    expect(emailService.sendSyncFailureEmail).not.toHaveBeenCalled();
  });

  it('skips a trigger that arrives while a run is still in progress, without emailing for the skipped one', async () => {
    let resolveFirstRun!: () => void;
    paymentsSyncService.syncYesterday.mockImplementationOnce(
      () =>
        new Promise((resolve) => (resolveFirstRun = () => resolve({} as any))),
    );

    const firstRun = scheduler.runSync();
    const secondRun = scheduler.runSync(); // fires while the first is still pending

    resolveFirstRun();
    await Promise.all([firstRun, secondRun]);

    expect(paymentsSyncService.syncYesterday).toHaveBeenCalledTimes(1);
    expect(emailService.sendSyncSuccessEmail).toHaveBeenCalledTimes(1);
  });

  it('allows a new run after a previous run has completed', async () => {
    await scheduler.runSync();
    await scheduler.runSync();
    expect(paymentsSyncService.syncYesterday).toHaveBeenCalledTimes(2);
    expect(emailService.sendSyncSuccessEmail).toHaveBeenCalledTimes(2);
  });

  it('swallows errors from a failed sync run instead of throwing, and emails a failure alert', async () => {
    const error = new Error('boom');
    paymentsSyncService.syncYesterday.mockRejectedValueOnce(error);

    await expect(scheduler.runSync()).resolves.toBeUndefined();

    expect(emailService.sendSyncFailureEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        fromDate: expect.any(String),
        toDate: expect.any(String),
        error,
        durationMs: expect.any(Number),
      }),
    );
    expect(emailService.sendSyncSuccessEmail).not.toHaveBeenCalled();

    // A subsequent run must still be allowed (isRunning was reset in `finally`).
    await scheduler.runSync();
    expect(paymentsSyncService.syncYesterday).toHaveBeenCalledTimes(2);
  });
});
