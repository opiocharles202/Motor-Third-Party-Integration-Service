import { mapPaymentRow } from './payment-row.mapper';

describe('mapPaymentRow', () => {
  it('maps every present field and fills absent ones with null', () => {
    const result = mapPaymentRow({
      id: 806771158,
      aggregator_transaction_id: '152217016945',
      access_code: 'AIRTELMONEY',
      formatted_date_printed: '2026-07-22 10:15:15',
      total_assessment_amount: 323590,
      sticker_generated: true,
      // intermediary, policy_holder_phone, assessment_type intentionally absent
    });

    expect(result.source_id).toBe(806771158);
    expect(result.aggregator_transaction_id).toBe('152217016945');
    expect(result.total_assessment_amount).toBe(323590);
    expect(result.sticker_generated).toBe(true);
    expect(result.intermediary).toBeNull();
    expect(result.policy_holder_phone).toBeNull();
    expect(result.assessment_type).toBeNull();
  });

  it('never drops a row, even when formatted_date_printed is missing', () => {
    const result = mapPaymentRow({ id: 1 });

    expect(result.source_id).toBe(1);
    expect(result.formatted_date_printed).toBeNull();
  });
});
