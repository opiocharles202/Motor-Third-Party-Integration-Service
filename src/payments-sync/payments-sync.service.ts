import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SyncConfig } from '../config/sync.config';
import { getYesterdayDateString } from '../common/utils/date';
import { PaymentBusinessFields } from '../database/schema';
import { PaymentPrintedRow } from '../uia-client/dto/payments-printed.dto';
import { UiaClientService } from '../uia-client/uia-client.service';
import { mapPaymentRow } from './mappers/payment-row.mapper';
import { PaymentsRepository } from './payments.repository';

/** Hard safety cap on pagination loops — protects against an API contract change causing an infinite loop. */
const MAX_PAGES = 100;

export interface SyncRunSummary {
  syncRunId: string;
  fromDate: string;
  toDate: string;
  pagesFetched: number;
  rowsFetched: number;
  rowsInserted: number;
  rowsUpdated: number;
  durationMs: number;
}

/**
 * Orchestrates one end-to-end sync: paginate the UIA API for a date window
 * -> map rows -> upsert. Used by both the nightly scheduler and any ad-hoc
 * manual run. Session/login concerns are handled entirely by
 * `UiaClientService` — this class just asks it for pages of data.
 */
@Injectable()
export class PaymentsSyncService {
  private readonly logger = new Logger(PaymentsSyncService.name);

  constructor(
    private readonly uiaClient: UiaClientService,
    private readonly configService: ConfigService,
    private readonly paymentsRepository: PaymentsRepository,
  ) {}

  /** Syncs "yesterday" (in the configured timezone) — the shape the nightly cron job uses. */
  async syncYesterday(now: Date = new Date()): Promise<SyncRunSummary> {
    const sync = this.configService.getOrThrow<SyncConfig>('sync');
    const dateStr = getYesterdayDateString(sync.timezone, now);
    return this.syncDateRange(dateStr, dateStr);
  }

  /** Syncs an arbitrary inclusive date range (`YYYY-MM-DD`). */
  async syncDateRange(
    fromDate: string,
    toDate: string,
  ): Promise<SyncRunSummary> {
    const startedAt = Date.now();
    const syncRunId = randomUUID();
    this.logger.log(
      `[${syncRunId}] Starting payments sync for [${fromDate}, ${toDate}]`,
    );

    const sync = this.configService.getOrThrow<SyncConfig>('sync');

    const { rows: rawRows, pagesFetched } = await this.fetchAllPages(
      syncRunId,
      fromDate,
      toDate,
      sync.pageSize,
    );

    const mappedRows: PaymentBusinessFields[] = rawRows.map(mapPaymentRow);

    const syncedAt = new Date().toISOString();
    const { inserted, updated } = await this.paymentsRepository.upsertPayments(
      mappedRows,
      { syncRunId, syncedAt },
    );

    const summary: SyncRunSummary = {
      syncRunId,
      fromDate,
      toDate,
      pagesFetched,
      rowsFetched: rawRows.length,
      rowsInserted: inserted,
      rowsUpdated: updated,
      durationMs: Date.now() - startedAt,
    };

    this.logger.log(`[${syncRunId}] Completed: ${JSON.stringify(summary)}`);
    return summary;
  }

  private async fetchAllPages(
    syncRunId: string,
    fromDate: string,
    toDate: string,
    pageSize: number,
  ): Promise<{ rows: PaymentPrintedRow[]; pagesFetched: number }> {
    const rows: PaymentPrintedRow[] = [];
    let first = 0;
    let totalRecords = Number.POSITIVE_INFINITY;
    let pagesFetched = 0;

    while (rows.length < totalRecords) {
      if (pagesFetched >= MAX_PAGES) {
        throw new Error(
          `[${syncRunId}] Aborting sync: exceeded ${MAX_PAGES} pages without fetching all ${totalRecords} records ` +
            `(fetched ${rows.length}) — the API's totalRecords may be inconsistent with actual data`,
        );
      }

      const result = await this.uiaClient.fetchPaymentsPrinted({
        first,
        rowsPerPage: pageSize,
        export: true,
        sortOrder: 1,
        fromDate,
        toDate,
      });

      totalRecords = result.totalRecords;
      rows.push(...result.rows);
      pagesFetched++;
      this.logger.log(
        `[${syncRunId}] Fetched page ${pagesFetched} (${result.rows.length} rows, ${rows.length}/${totalRecords} total)`,
      );

      if (result.rows.length === 0) {
        // Defensive stop: an empty page means there's nothing more to fetch,
        // regardless of what totalRecords claims.
        break;
      }
      first += pageSize;
    }

    return { rows, pagesFetched };
  }
}
