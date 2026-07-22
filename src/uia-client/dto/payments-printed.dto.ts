import { LoggedInUser } from './login.dto';
import { UiaApiEnvelope } from './uia-envelope';

/** Search criteria for `POST /PaymentsPrinted`, matching the confirmed working request shape. */
export interface PaymentsSearchCriteria {
  /** Row offset for pagination, or `null` for the first page. */
  first: number | null;
  rowsPerPage: number;
  export: boolean;
  sortOrder: number;
  /** `YYYY-MM-DD` */
  fromDate: string;
  /** `YYYY-MM-DD` */
  toDate: string;
}

export interface PaymentsPrintedRequestBody {
  loggedInUser: LoggedInUser;
  search: PaymentsSearchCriteria;
}

/**
 * Raw row shape as returned by the UIA API. Every field besides `id` has
 * been observed missing on some rows, so all of them are optional here —
 * the mapper layer (`payment-row.mapper.ts`) is responsible for deciding
 * what happens when something required is absent.
 */
export interface PaymentPrintedRow {
  id: number;
  aggregator_transaction_id?: string;
  access_code?: string;
  insurance_company_name?: string;
  policy_status?: string;
  chassis_number?: string;
  sticker_type?: string;
  car_type?: string;
  total_assessment_amount?: number;
  tin?: string;
  model?: string;
  gross_weight?: number;
  formatted_date_printed?: string;
  vehicle_reference?: string;
  aggregator_payment_reference?: string;
  clean_payment_status?: string;
  assessment_type?: string;
  printer_insurance_company?: number;
  policy_holder_name?: string;
  sticker_generated?: boolean;
  printer_agent_location?: string;
  region?: string;
  physical_sticker_serial?: string;
  assessed_vat?: number;
  insurance_company?: number;
  aggregator_memo?: string;
  formatted_date_received?: string;
  assessed_training_levy?: number;
  policy_number?: string;
  engine_number?: string;
  payer_mobile?: string;
  formatted_policy_end_date?: string;
  entry_point?: string;
  make?: string;
  assessed_premium?: number;
  channel_name?: string;
  amount?: number;
  is_first_time?: boolean;
  payment_status?: string;
  formatted_policy_start_date?: string;
  srn?: string;
  cover_type?: string;
  sticker_vehicle_type?: string;
  seating_capacity?: number;
  assessed_stamp_duty?: number;
  printer_agent_name?: string;
  assessed_sticker_fees?: number;
  payer_name?: string;
  printed_by?: string;
  policy_holder_phone?: string;
  intermediary?: string;
}

export interface PaymentsPrintedReturnObject {
  totalRecords: number;
  rows: PaymentPrintedRow[];
}

export type PaymentsPrintedResponse =
  UiaApiEnvelope<PaymentsPrintedReturnObject>;
