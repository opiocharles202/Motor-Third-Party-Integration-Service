import { registerAs } from '@nestjs/config';

export interface UiaConfig {
  baseUrl: string;
  username: string;
  password: string;
  httpTimeoutMs: number;
}

/**
 * Namespaced config for the external UIA payments API.
 * Values are already guaranteed valid by env.validation.ts at bootstrap.
 */
export const uiaConfig = registerAs('uia', (): UiaConfig => ({
  baseUrl: process.env.UIA_BASE_URL as string,
  username: process.env.UIA_USERNAME as string,
  password: process.env.UIA_PASSWORD as string,
  httpTimeoutMs: Number(process.env.UIA_HTTP_TIMEOUT_MS ?? 15000),
}));
