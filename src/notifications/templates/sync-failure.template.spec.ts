import { renderSyncFailureEmail } from './sync-failure.template';

describe('renderSyncFailureEmail', () => {
  it('surfaces the error message and attempted date range', () => {
    const { subject, html } = renderSyncFailureEmail({
      fromDate: '2026-07-21',
      toDate: '2026-07-21',
      error: new Error('UIA login failed: Invalid credentials'),
      durationMs: 1200,
    });

    expect(subject).toContain('FAILED');
    expect(subject).toContain('2026-07-21');
    expect(html).toContain('UIA login failed: Invalid credentials');
    expect(html).toContain('1.2s');
    expect(html).toContain('No data is ever deleted');
  });

  it('stringifies a non-Error thrown value', () => {
    const { html } = renderSyncFailureEmail({
      fromDate: '2026-07-21',
      toDate: '2026-07-21',
      error: 'plain string failure',
      durationMs: 500,
    });

    expect(html).toContain('plain string failure');
  });
});
