import { PaymentPrintedRow } from '../../uia-client/dto/payments-printed.dto';
import { PaymentBusinessFields } from '../../database/schema';

/**
 * Maps one raw API row to its business-field DB shape via an explicit field
 * allow-list — a defensive boundary: unexpected/extra fields from the source
 * API are silently dropped rather than passed through, and any field absent
 * on a given row (the source API has been observed to omit fields
 * inconsistently row-to-row) becomes `null` rather than `undefined`.
 *
 * This never drops a row: every record the API returns is preserved,
 * whatever its contents, because it's needed as a durable record even if
 * something about it looks incomplete. Only `source_id` (the API's `id`) is
 * required, since it's how the repository matches this row against
 * anything already stored.
 */
export function mapPaymentRow(raw: PaymentPrintedRow): PaymentBusinessFields {
  return {
    source_id: raw.id,
    aggregator_transaction_id: raw.aggregator_transaction_id ?? null,
    access_code: raw.access_code ?? null,
    insurance_company_name: raw.insurance_company_name ?? null,
    policy_status: raw.policy_status ?? null,
    chassis_number: raw.chassis_number ?? null,
    sticker_type: raw.sticker_type ?? null,
    car_type: raw.car_type ?? null,
    total_assessment_amount: raw.total_assessment_amount ?? null,
    tin: raw.tin ?? null,
    model: raw.model ?? null,
    gross_weight: raw.gross_weight ?? null,
    formatted_date_printed: raw.formatted_date_printed ?? null,
    vehicle_reference: raw.vehicle_reference ?? null,
    aggregator_payment_reference: raw.aggregator_payment_reference ?? null,
    clean_payment_status: raw.clean_payment_status ?? null,
    assessment_type: raw.assessment_type ?? null,
    printer_insurance_company: raw.printer_insurance_company ?? null,
    policy_holder_name: raw.policy_holder_name ?? null,
    sticker_generated: raw.sticker_generated ?? null,
    printer_agent_location: raw.printer_agent_location ?? null,
    region: raw.region ?? null,
    physical_sticker_serial: raw.physical_sticker_serial ?? null,
    assessed_vat: raw.assessed_vat ?? null,
    insurance_company: raw.insurance_company ?? null,
    aggregator_memo: raw.aggregator_memo ?? null,
    formatted_date_received: raw.formatted_date_received ?? null,
    assessed_training_levy: raw.assessed_training_levy ?? null,
    policy_number: raw.policy_number ?? null,
    engine_number: raw.engine_number ?? null,
    payer_mobile: raw.payer_mobile ?? null,
    formatted_policy_end_date: raw.formatted_policy_end_date ?? null,
    entry_point: raw.entry_point ?? null,
    make: raw.make ?? null,
    assessed_premium: raw.assessed_premium ?? null,
    channel_name: raw.channel_name ?? null,
    amount: raw.amount ?? null,
    is_first_time: raw.is_first_time ?? null,
    payment_status: raw.payment_status ?? null,
    formatted_policy_start_date: raw.formatted_policy_start_date ?? null,
    srn: raw.srn ?? null,
    cover_type: raw.cover_type ?? null,
    sticker_vehicle_type: raw.sticker_vehicle_type ?? null,
    seating_capacity: raw.seating_capacity ?? null,
    assessed_stamp_duty: raw.assessed_stamp_duty ?? null,
    printer_agent_name: raw.printer_agent_name ?? null,
    assessed_sticker_fees: raw.assessed_sticker_fees ?? null,
    payer_name: raw.payer_name ?? null,
    printed_by: raw.printed_by ?? null,
    policy_holder_phone: raw.policy_holder_phone ?? null,
    intermediary: raw.intermediary ?? null,
  };
}
