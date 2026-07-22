import { registerAs } from '@nestjs/config';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromName: string;
}

/**
 * Namespaced config for outbound email alerts. The alert recipient is
 * intentionally the same address as `user` (the sending account) — there's
 * no separate "to" address to configure.
 */
export const smtpConfig = registerAs('smtp', (): SmtpConfig => ({
  host: process.env.SMTP_HOST ?? 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT ?? 587),
  secure: (process.env.SMTP_SECURE ?? 'false') === 'true',
  user: process.env.SMTP_USER as string,
  password: process.env.SMTP_PASSWORD as string,
  fromName: process.env.SMTP_FROM_NAME ?? 'UIA Payments Sync',
}));
