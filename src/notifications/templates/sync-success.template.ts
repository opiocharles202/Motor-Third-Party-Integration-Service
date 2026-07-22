import { formatDuration } from '../../common/utils/format-duration';
import { SyncRunSummary } from '../../payments-sync/payments-sync.service';
import { renderEmailLayout } from './email-layout';

export interface RenderedEmail {
  subject: string;
  html: string;
}

/** Builds the success alert sent after every completed nightly (or ad-hoc) sync run. */
export function renderSyncSuccessEmail(summary: SyncRunSummary): RenderedEmail {
  const dateRange =
    summary.fromDate === summary.toDate
      ? summary.fromDate
      : `${summary.fromDate} – ${summary.toDate}`;

  return {
    subject: `✅ UIA Payments Sync succeeded — ${dateRange} (${summary.rowsFetched} records)`,
    html: renderEmailLayout({
      statusLabel: 'Success',
      accentColor: '#1a7f37',
      title: 'Nightly payments sync completed successfully',
      rows: [
        { label: 'Date synced', value: dateRange },
        { label: 'Records fetched', value: String(summary.rowsFetched) },
        { label: 'Records inserted', value: String(summary.rowsInserted) },
        { label: 'Records updated', value: String(summary.rowsUpdated) },
        { label: 'Pages fetched', value: String(summary.pagesFetched) },
        { label: 'Duration', value: formatDuration(summary.durationMs) },
        { label: 'Run ID', value: summary.syncRunId },
        { label: 'Completed at', value: new Date().toISOString() },
      ],
    }),
  };
}
