import { SyncRunSummary } from '../../payments-sync/payments-sync.service';
import { renderSyncSuccessEmail } from './sync-success.template';

describe('renderSyncSuccessEmail', () => {
  const summary: SyncRunSummary = {
    syncRunId: 'run-1',
    fromDate: '2026-07-21',
    toDate: '2026-07-21',
    pagesFetched: 1,
    rowsFetched: 62,
    rowsInserted: 62,
    rowsUpdated: 0,
    durationMs: 4537,
  };

  it('summarizes the run in the subject and body', () => {
    const { subject, html } = renderSyncSuccessEmail(summary);

    expect(subject).toContain('succeeded');
    expect(subject).toContain('2026-07-21');
    expect(subject).toContain('62');
    expect(html).toContain('62'); // fetched/inserted count
    expect(html).toContain('run-1');
    expect(html).toContain('4.5s');
  });

  it('shows a date range when fromDate and toDate differ', () => {
    const { subject, html } = renderSyncSuccessEmail({
      ...summary,
      fromDate: '2026-07-20',
      toDate: '2026-07-21',
    });

    expect(subject).toContain('2026-07-20 – 2026-07-21');
    expect(html).toContain('2026-07-20 – 2026-07-21');
  });
});
