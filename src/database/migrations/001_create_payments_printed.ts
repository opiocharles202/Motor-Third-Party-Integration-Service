import type { Kysely } from 'kysely';

/**
 * Creates the `payments_printed` table that stores rows synced from the
 * UIA `PaymentsPrinted` API.
 *
 * `payment_id` is our own database-generated identity primary key —
 * `source_id` (the source system's own `id`) is only unique-constrained,
 * never the PK, so nothing here depends on the source's id scheme staying
 * stable.
 */
export async function up(db: Kysely<any>): Promise<void> {
  // SQL Server has no native `boolean` type (Kysely's generic 'boolean'
  // column type isn't translated for the mssql dialect, it's passed through
  // literally) — `bit` is the correct type, supplied via `sql` since it
  // isn't one of Kysely's built-in cross-dialect type names. `sql` is
  // loaded via dynamic import() for the same ESM-interop reason as
  // elsewhere in `database/` — see `create-mssql-dialect.ts`.
  const { sql } = await import('kysely');

  await db.schema
    .createTable('payments_printed')
    .addColumn('payment_id', 'bigint', (col) => col.primaryKey().identity())
    .addColumn('source_id', 'bigint', (col) => col.notNull())
    .addColumn('aggregator_transaction_id', 'varchar(100)')
    .addColumn('access_code', 'varchar(50)')
    .addColumn('insurance_company_name', 'varchar(255)')
    .addColumn('policy_status', 'varchar(50)')
    .addColumn('chassis_number', 'varchar(100)')
    .addColumn('sticker_type', 'varchar(50)')
    .addColumn('car_type', 'varchar(50)')
    .addColumn('total_assessment_amount', 'decimal(18, 2)')
    .addColumn('tin', 'varchar(50)')
    .addColumn('model', 'varchar(255)')
    .addColumn('gross_weight', 'integer')
    .addColumn('formatted_date_printed', 'varchar(30)')
    .addColumn('vehicle_reference', 'varchar(50)')
    .addColumn('aggregator_payment_reference', 'varchar(100)')
    .addColumn('clean_payment_status', 'varchar(50)')
    .addColumn('assessment_type', 'varchar(20)')
    .addColumn('printer_insurance_company', 'integer')
    .addColumn('policy_holder_name', 'varchar(255)')
    .addColumn('sticker_generated', sql`bit`)
    .addColumn('printer_agent_location', 'varchar(255)')
    .addColumn('region', 'varchar(100)')
    .addColumn('physical_sticker_serial', 'varchar(50)')
    .addColumn('assessed_vat', 'decimal(18, 2)')
    .addColumn('insurance_company', 'integer')
    .addColumn('aggregator_memo', 'varchar(500)')
    .addColumn('formatted_date_received', 'varchar(30)')
    .addColumn('assessed_training_levy', 'decimal(18, 2)')
    .addColumn('policy_number', 'varchar(100)')
    .addColumn('engine_number', 'varchar(100)')
    .addColumn('payer_mobile', 'varchar(30)')
    .addColumn('formatted_policy_end_date', 'varchar(30)')
    .addColumn('entry_point', 'varchar(100)')
    .addColumn('make', 'varchar(100)')
    .addColumn('assessed_premium', 'decimal(18, 2)')
    .addColumn('channel_name', 'varchar(100)')
    .addColumn('amount', 'decimal(18, 2)')
    .addColumn('is_first_time', sql`bit`)
    .addColumn('payment_status', 'varchar(50)')
    .addColumn('formatted_policy_start_date', 'varchar(30)')
    .addColumn('srn', 'varchar(50)')
    .addColumn('cover_type', 'varchar(100)')
    .addColumn('sticker_vehicle_type', 'varchar(100)')
    .addColumn('seating_capacity', 'integer')
    .addColumn('assessed_stamp_duty', 'decimal(18, 2)')
    .addColumn('printer_agent_name', 'varchar(255)')
    .addColumn('assessed_sticker_fees', 'decimal(18, 2)')
    .addColumn('payer_name', 'varchar(255)')
    .addColumn('printed_by', 'varchar(50)')
    .addColumn('policy_holder_phone', 'varchar(30)')
    .addColumn('intermediary', 'varchar(255)')
    // No DB-side defaults: the application always sets these explicitly.
    .addColumn('first_synced_at', 'datetime2', (col) => col.notNull())
    .addColumn('first_sync_run_id', 'varchar(36)', (col) => col.notNull())
    .addColumn('last_synced_at', 'datetime2', (col) => col.notNull())
    .addColumn('last_sync_run_id', 'varchar(36)', (col) => col.notNull())
    .execute();

  // The nightly job looks up existing rows by this column to decide
  // insert-vs-update, so it's the primary access path after the PK.
  await db.schema
    .createIndex('uq_payments_printed_source_id')
    .on('payments_printed')
    .column('source_id')
    .unique()
    .execute();

  await db.schema
    .createIndex('idx_payments_printed_date_printed')
    .on('payments_printed')
    .column('formatted_date_printed')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('payments_printed').execute();
}
