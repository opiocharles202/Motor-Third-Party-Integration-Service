import { registerAs } from '@nestjs/config';

export interface SyncConfig {
  cron: string;
  timezone: string;
  pageSize: number;
}

/** Namespaced config for the nightly payments sync job. */
export const syncConfig = registerAs('sync', (): SyncConfig => ({
  cron: process.env.SYNC_CRON ?? '0 0 * * *',
  timezone: process.env.SYNC_TIMEZONE ?? 'Africa/Kampala',
  pageSize: Number(process.env.SYNC_PAGE_SIZE ?? 500),
}));
