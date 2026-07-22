import type { Generated } from 'kysely';

/**
 * Kysely table typings for the SQL Server database.
 *
 * `payments_printed` mirrors the `returnObject.rows[]` shape returned by the
 * external UIA `PaymentsPrinted` endpoint, plus our own identity and audit
 * columns. The source system has been observed to omit several fields
 * inconsistently row-to-row (e.g. `intermediary`, `assessment_type`,
 * `policy_holder_phone`, even `formatted_date_printed`), so every business
 * column is nullable — we never reject or drop an incoming record just
 * because one field is missing; the row is still stored.
 *
 * Note: `formatted_date_printed`, `formatted_date_received`, and the
 * `formatted_policy_*` columns are stored verbatim as the strings the source
 * API returns (it pre-formats them, hence the field name prefix) rather than
 * parsed into SQL `datetime` values — the source's timezone offset is not
 * documented, and parsing them ourselves would risk silently shifting times.
 *
 * Two identity concerns are deliberately kept separate:
 * - `payment_id` is our own database-generated primary key. Nothing about
 *   the source system's `id` is trusted as a durable identifier.
 * - `source_id` is the source system's own `id` field, carried over
 *   verbatim and uniquely constrained (see the migration) so incoming rows
 *   can be matched against what's already stored — but it is not the PK,
 *   so if the source ever reused or changed its id scheme, our own
 *   `payment_id` history is unaffected.
 */
export interface PaymentsPrintedTable {
  payment_id: Generated<number>;
  source_id: number;
  aggregator_transaction_id: string | null;
  access_code: string | null;
  insurance_company_name: string | null;
  policy_status: string | null;
  chassis_number: string | null;
  sticker_type: string | null;
  car_type: string | null;
  total_assessment_amount: number | null;
  tin: string | null;
  model: string | null;
  gross_weight: number | null;
  formatted_date_printed: string | null;
  vehicle_reference: string | null;
  aggregator_payment_reference: string | null;
  clean_payment_status: string | null;
  assessment_type: string | null;
  printer_insurance_company: number | null;
  policy_holder_name: string | null;
  sticker_generated: boolean | null;
  printer_agent_location: string | null;
  region: string | null;
  physical_sticker_serial: string | null;
  assessed_vat: number | null;
  insurance_company: number | null;
  aggregator_memo: string | null;
  formatted_date_received: string | null;
  assessed_training_levy: number | null;
  policy_number: string | null;
  engine_number: string | null;
  payer_mobile: string | null;
  formatted_policy_end_date: string | null;
  entry_point: string | null;
  make: string | null;
  assessed_premium: number | null;
  channel_name: string | null;
  amount: number | null;
  is_first_time: boolean | null;
  payment_status: string | null;
  formatted_policy_start_date: string | null;
  srn: string | null;
  cover_type: string | null;
  sticker_vehicle_type: string | null;
  seating_capacity: number | null;
  assessed_stamp_duty: number | null;
  printer_agent_name: string | null;
  assessed_sticker_fees: number | null;
  payer_name: string | null;
  printed_by: string | null;
  policy_holder_phone: string | null;
  intermediary: string | null;
  /** First time this `source_id` was ever seen — set once, never overwritten. */
  first_synced_at: string;
  /** Which sync run first inserted this row — set once, never overwritten. */
  first_sync_run_id: string;
  /** Most recent time this row was inserted or updated by a sync run. */
  last_synced_at: string;
  /** Which sync run most recently touched this row. */
  last_sync_run_id: string;
}

/**
 * The subset of `PaymentsPrintedTable` that comes from mapping one raw API
 * row — everything except our own generated PK and the audit columns, which
 * the repository fills in itself depending on whether a row is a fresh
 * insert or an update to an existing `source_id`.
 */
export type PaymentBusinessFields = Omit<
  PaymentsPrintedTable,
  | 'payment_id'
  | 'first_synced_at'
  | 'first_sync_run_id'
  | 'last_synced_at'
  | 'last_sync_run_id'
>;

export interface Database {
  payments_printed: PaymentsPrintedTable;
}
