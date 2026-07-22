import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { chunk } from '../common/utils/chunk';
import { KYSELY } from '../database/kysely.module';
import { Database, PaymentBusinessFields } from '../database/schema';

/**
 * SQL Server rejects any single request with more than ~2100 bound
 * parameters — and rejects it hard enough to tear down the whole
 * transaction, not just that one statement (confirmed by reproducing it
 * directly: a 62-row multi-row INSERT with 53 columns/row — 3,286
 * parameters — killed the transaction so thoroughly that Kysely's own
 * follow-up ROLLBACK failed with "no corresponding BEGIN TRANSACTION").
 *
 * Each inserted row binds one parameter per column: `source_id` + 48
 * business fields + 4 audit columns (`first_synced_at`, `first_sync_run_id`,
 * `last_synced_at`, `last_sync_run_id`) = 53. 30 rows/chunk keeps every
 * insert at 30 * 53 = 1,590 parameters — comfortably under the ceiling with
 * room for the table to grow a few more columns later without silently
 * reintroducing this failure.
 */
export const INSERT_CHUNK_SIZE = 30;

/** One parameter per id — chunked generously below the limit purely as a safety net for very large batches. */
const SOURCE_ID_LOOKUP_CHUNK_SIZE = 1000;

export interface UpsertPaymentsContext {
  /** Correlates every row touched by the same sync run. */
  syncRunId: string;
  /** ISO timestamp shared by every row touched in this run. */
  syncedAt: string;
}

export interface UpsertPaymentsResult {
  inserted: number;
  updated: number;
}

@Injectable()
export class PaymentsRepository {
  private readonly logger = new Logger(PaymentsRepository.name);

  constructor(@Inject(KYSELY) private readonly db: Kysely<Database>) {}

  /**
   * Upserts rows by `source_id` — nothing is ever deleted. Rows whose
   * `source_id` already exists are updated in place (their `payment_id` and
   * `first_synced_at`/`first_sync_run_id` are preserved); everything else is
   * inserted as new. This keeps a complete, durable record of every payment
   * ever seen, which is the point: if something breaks downstream, or a
   * historical record needs tracing, it's still here.
   *
   * Deliberately does *not* wrap this in `db.transaction()`: against this
   * project's SQL Server instance, Kysely's built-in MSSQL dialect was
   * observed to mismanage `BEGIN`/`ROLLBACK` state on that path — a batch
   * failure was reported to the caller as an error while the insert had, in
   * fact, already been committed, which then caused a spurious duplicate-key
   * failure on the very next run. Atomicity isn't actually needed here: the
   * operation is idempotent by design (matched by `source_id`), so a
   * partial failure partway through a batch just means the next run's
   * exists-check picks up whatever wasn't written yet — no risk of
   * duplicates or corruption either way.
   */
  async upsertPayments(
    rows: PaymentBusinessFields[],
    context: UpsertPaymentsContext,
  ): Promise<UpsertPaymentsResult> {
    if (rows.length === 0) {
      return { inserted: 0, updated: 0 };
    }

    const sourceIds = rows.map((row) => row.source_id);
    const existingIds = new Set<number>();
    for (const idBatch of chunk(sourceIds, SOURCE_ID_LOOKUP_CHUNK_SIZE)) {
      const existing = await this.db
        .selectFrom('payments_printed')
        .select('source_id')
        .where('source_id', 'in', idBatch)
        .execute();
      for (const row of existing) {
        // Tedious returns SQL Server `bigint` columns as strings (to avoid
        // precision loss near the 64-bit range), not numbers — coerce back
        // to number so this matches the plain JS numbers in `sourceIds`.
        existingIds.add(Number(row.source_id));
      }
    }

    const toInsert = rows.filter((row) => !existingIds.has(row.source_id));
    const toUpdate = rows.filter((row) => existingIds.has(row.source_id));

    for (const batch of chunk(toInsert, INSERT_CHUNK_SIZE)) {
      const values = batch.map((row) => ({
        ...row,
        first_synced_at: context.syncedAt,
        first_sync_run_id: context.syncRunId,
        last_synced_at: context.syncedAt,
        last_sync_run_id: context.syncRunId,
      }));
      await this.db.insertInto('payments_printed').values(values).execute();
    }

    for (const row of toUpdate) {
      const { source_id, ...fields } = row;
      await this.db
        .updateTable('payments_printed')
        .set({
          ...fields,
          last_synced_at: context.syncedAt,
          last_sync_run_id: context.syncRunId,
        })
        .where('source_id', '=', source_id)
        .execute();
    }

    this.logger.log(
      `Upserted payments: inserted=${toInsert.length}, updated=${toUpdate.length}`,
    );
    return { inserted: toInsert.length, updated: toUpdate.length };
  }
}
