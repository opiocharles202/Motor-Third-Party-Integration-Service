import type { Kysely } from 'kysely';
import { Database, PaymentBusinessFields } from '../database/schema';
import { INSERT_CHUNK_SIZE, PaymentsRepository } from './payments.repository';

function row(source_id: number): PaymentBusinessFields {
  return { source_id } as PaymentBusinessFields;
}

function createDbMock(existingSourceIds: number[]) {
  const selectBuilder = {
    select: jest.fn(),
    where: jest.fn(),
    execute: jest
      .fn()
      .mockResolvedValue(existingSourceIds.map((source_id) => ({ source_id }))),
  };
  selectBuilder.select.mockReturnValue(selectBuilder);
  selectBuilder.where.mockReturnValue(selectBuilder);

  const insertBuilder = {
    values: jest.fn(),
    execute: jest.fn().mockResolvedValue(undefined),
  };
  insertBuilder.values.mockReturnValue(insertBuilder);

  const updateBuilder = {
    set: jest.fn(),
    where: jest.fn(),
    execute: jest.fn().mockResolvedValue(undefined),
  };
  updateBuilder.set.mockReturnValue(updateBuilder);
  updateBuilder.where.mockReturnValue(updateBuilder);

  const db = {
    selectFrom: jest.fn().mockReturnValue(selectBuilder),
    insertInto: jest.fn().mockReturnValue(insertBuilder),
    updateTable: jest.fn().mockReturnValue(updateBuilder),
  };

  return { db, selectBuilder, insertBuilder, updateBuilder };
}

const context = { syncRunId: 'run-1', syncedAt: '2026-07-22T00:00:00.000Z' };

describe('PaymentsRepository', () => {
  it('never deletes anything and returns zero counts for an empty batch, without querying the DB', async () => {
    const { db } = createDbMock([]);
    const repository = new PaymentsRepository(
      db as unknown as Kysely<Database>,
    );

    const result = await repository.upsertPayments([], context);

    expect(result).toEqual({ inserted: 0, updated: 0 });
    expect(db.selectFrom).not.toHaveBeenCalled();
  });

  it('inserts rows whose source_id is not already stored, stamping first/last audit fields', async () => {
    const { db, insertBuilder } = createDbMock([]);
    const repository = new PaymentsRepository(
      db as unknown as Kysely<Database>,
    );

    const result = await repository.upsertPayments([row(1), row(2)], context);

    expect(insertBuilder.values).toHaveBeenCalledWith([
      {
        source_id: 1,
        first_synced_at: context.syncedAt,
        first_sync_run_id: 'run-1',
        last_synced_at: context.syncedAt,
        last_sync_run_id: 'run-1',
      },
      {
        source_id: 2,
        first_synced_at: context.syncedAt,
        first_sync_run_id: 'run-1',
        last_synced_at: context.syncedAt,
        last_sync_run_id: 'run-1',
      },
    ]);
    expect(result).toEqual({ inserted: 2, updated: 0 });
  });

  it('updates rows whose source_id already exists instead of inserting them, and never deletes', async () => {
    const { db, insertBuilder, updateBuilder } = createDbMock([2]);
    const repository = new PaymentsRepository(
      db as unknown as Kysely<Database>,
    );

    const result = await repository.upsertPayments([row(1), row(2)], context);

    expect(insertBuilder.values).toHaveBeenCalledWith([
      {
        source_id: 1,
        first_synced_at: context.syncedAt,
        first_sync_run_id: 'run-1',
        last_synced_at: context.syncedAt,
        last_sync_run_id: 'run-1',
      },
    ]);
    expect(updateBuilder.where).toHaveBeenCalledWith('source_id', '=', 2);
    expect(updateBuilder.set).toHaveBeenCalledWith({
      last_synced_at: context.syncedAt,
      last_sync_run_id: 'run-1',
    });
    expect(result).toEqual({ inserted: 1, updated: 1 });
  });

  it('still recognizes an existing row when the DB returns source_id as a string (tedious returns bigint columns as strings, not numbers)', async () => {
    const { db, selectBuilder, insertBuilder, updateBuilder } = createDbMock(
      [],
    );
    // Simulate tedious's real behavior for a `bigint` column: the value
    // comes back as a string, not the `number` our types claim.
    selectBuilder.execute.mockResolvedValueOnce([{ source_id: '2' }]);
    const repository = new PaymentsRepository(
      db as unknown as Kysely<Database>,
    );

    const result = await repository.upsertPayments([row(1), row(2)], context);

    expect(insertBuilder.values).toHaveBeenCalledWith([
      expect.objectContaining({ source_id: 1 }),
    ]);
    expect(updateBuilder.where).toHaveBeenCalledWith('source_id', '=', 2);
    expect(result).toEqual({ inserted: 1, updated: 1 });
  });

  it('chunks inserts so no single insert exceeds the configured chunk size', async () => {
    const { db, insertBuilder } = createDbMock([]);
    const repository = new PaymentsRepository(
      db as unknown as Kysely<Database>,
    );

    const totalRows = INSERT_CHUNK_SIZE + 1;
    const rows = Array.from({ length: totalRows }, (_, i) => row(i));
    const result = await repository.upsertPayments(rows, context);

    expect(insertBuilder.values).toHaveBeenCalledTimes(2);
    expect((insertBuilder.values.mock.calls[0] as unknown[][])[0]).toHaveLength(
      INSERT_CHUNK_SIZE,
    );
    expect((insertBuilder.values.mock.calls[1] as unknown[][])[0]).toHaveLength(
      1,
    );
    expect(result.inserted).toBe(totalRows);
  });
});
