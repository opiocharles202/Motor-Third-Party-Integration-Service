/** Formats a millisecond duration as a short human-readable string (e.g. "850ms", "4.5s"). */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}
