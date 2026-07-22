import { ConfigService } from '@nestjs/config';
import { UiaClientService } from '../uia-client/uia-client.service';
import { PaymentsRepository } from './payments.repository';
import { PaymentsSyncService } from './payments-sync.service';

describe('PaymentsSyncService', () => {
  let uiaClient: jest.Mocked<Pick<UiaClientService, 'fetchPaymentsPrinted'>>;
  let paymentsRepository: jest.Mocked<
    Pick<PaymentsRepository, 'upsertPayments'>
  >;
  let configService: Pick<ConfigService, 'getOrThrow'>;
  let service: PaymentsSyncService;

  const config: Record<string, unknown> = {
    sync: { cron: '0 0 * * *', timezone: 'Africa/Kampala', pageSize: 2 },
  };

  beforeEach(() => {
    uiaClient = {
      fetchPaymentsPrinted: jest.fn(),
    };
    paymentsRepository = {
      upsertPayments: jest.fn().mockResolvedValue({ inserted: 0, updated: 0 }),
    };
    configService = { getOrThrow: jest.fn((key: string) => config[key]) };

    service = new PaymentsSyncService(
      uiaClient as unknown as UiaClientService,
      configService as ConfigService,
      paymentsRepository as unknown as PaymentsRepository,
    );
  });

  it('paginates until all totalRecords rows are fetched, then upserts them', async () => {
    uiaClient.fetchPaymentsPrinted
      .mockResolvedValueOnce({
        totalRecords: 3,
        rows: [
          { id: 1, formatted_date_printed: '2026-07-21 09:00:00' },
          { id: 2, formatted_date_printed: '2026-07-21 09:05:00' },
        ],
      })
      .mockResolvedValueOnce({
        totalRecords: 3,
        rows: [{ id: 3, formatted_date_printed: '2026-07-21 09:10:00' }],
      });
    paymentsRepository.upsertPayments.mockResolvedValueOnce({
      inserted: 3,
      updated: 0,
    });

    const summary = await service.syncDateRange('2026-07-21', '2026-07-21');

    expect(uiaClient.fetchPaymentsPrinted).toHaveBeenCalledTimes(2);
    expect(uiaClient.fetchPaymentsPrinted).toHaveBeenNthCalledWith(1, {
      first: 0,
      rowsPerPage: 2,
      export: true,
      sortOrder: 1,
      fromDate: '2026-07-21',
      toDate: '2026-07-21',
    });
    expect(uiaClient.fetchPaymentsPrinted).toHaveBeenNthCalledWith(2, {
      first: 2,
      rowsPerPage: 2,
      export: true,
      sortOrder: 1,
      fromDate: '2026-07-21',
      toDate: '2026-07-21',
    });

    expect(paymentsRepository.upsertPayments).toHaveBeenCalledTimes(1);
    const [persistedRows] = paymentsRepository.upsertPayments.mock.calls[0];
    expect(persistedRows).toHaveLength(3);
    expect(persistedRows.map((r) => r.source_id)).toEqual([1, 2, 3]);
    expect(summary.rowsFetched).toBe(3);
    expect(summary.rowsInserted).toBe(3);
    expect(summary.rowsUpdated).toBe(0);
    expect(summary.pagesFetched).toBe(2);
  });

  it('never drops a row, even one missing formatted_date_printed', async () => {
    uiaClient.fetchPaymentsPrinted.mockResolvedValueOnce({
      totalRecords: 2,
      rows: [
        { id: 1, formatted_date_printed: '2026-07-21 09:00:00' },
        { id: 2 }, // missing date — must still be kept
      ],
    });

    const summary = await service.syncDateRange('2026-07-21', '2026-07-21');

    expect(summary.rowsFetched).toBe(2);
    const [persistedRows] = paymentsRepository.upsertPayments.mock.calls[0];
    expect(persistedRows).toHaveLength(2);
    expect(persistedRows[1].formatted_date_printed).toBeNull();
  });

  it('stops early on an empty page even if totalRecords implies more', async () => {
    uiaClient.fetchPaymentsPrinted.mockResolvedValueOnce({
      totalRecords: 10,
      rows: [],
    });

    const summary = await service.syncDateRange('2026-07-21', '2026-07-21');

    expect(uiaClient.fetchPaymentsPrinted).toHaveBeenCalledTimes(1);
    expect(summary.rowsFetched).toBe(0);
  });

  it('computes fromDate/toDate as yesterday in the configured timezone for syncYesterday', async () => {
    uiaClient.fetchPaymentsPrinted.mockResolvedValueOnce({
      totalRecords: 0,
      rows: [],
    });

    // Africa/Kampala is UTC+3 with no DST, so this UTC instant is 2026-07-23 01:00 local -> yesterday is 2026-07-22.
    const now = new Date('2026-07-22T22:00:00.000Z');
    const summary = await service.syncYesterday(now);

    expect(summary.fromDate).toBe('2026-07-22');
    expect(summary.toDate).toBe('2026-07-22');
  });
});
