import { formatDuration } from '../../common/utils/format-duration';
import { renderEmailLayout } from './email-layout';
import { RenderedEmail } from './sync-success.template';

export interface SyncFailureContext {
  fromDate: string;
  toDate: string;
  error: unknown;
  /** How long the run had been going before it failed. */
  durationMs: number;
}

/** Builds the failure alert sent when a nightly sync run throws. */
export function renderSyncFailureEmail(
  context: SyncFailureContext,
): RenderedEmail {
  const dateRange =
    context.fromDate === context.toDate
      ? context.fromDate
      : `${context.fromDate} – ${context.toDate}`;
  const errorMessage =
    context.error instanceof Error
      ? context.error.message
      : String(context.error);

  return {
    subject: `🚨 UIA Payments Sync FAILED — ${dateRange}`,
    html: renderEmailLayout({
      statusLabel: 'Failed',
      accentColor: '#c62828',
      title: 'Nightly payments sync failed',
      rows: [
        { label: 'Date attempted', value: dateRange },
        { label: 'Error', value: errorMessage },
        {
          label: 'Duration before failure',
          value: formatDuration(context.durationMs),
        },
        { label: 'Failed at', value: new Date().toISOString() },
      ],
      footerNote:
        'Check the application logs for the full stack trace and further diagnostic detail. ' +
        'No data is ever deleted by this service, so a rerun — scheduled or manual — is always safe.',
    }),
  };
}
