import * as Joi from 'joi';

/**
 * Validates every environment variable the application depends on *before*
 * Nest finishes bootstrapping. If anything required is missing or malformed
 * (e.g. a non-HTTPS base URL, a non-numeric port), the process throws and
 * exits immediately instead of starting in a partially-configured state.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),

  // --- External UIA payments API ---
  UIA_BASE_URL: Joi.string()
    .uri({ scheme: ['https'] })
    .required(),
  UIA_USERNAME: Joi.string().min(1).required(),
  UIA_PASSWORD: Joi.string().min(1).required(),
  UIA_HTTP_TIMEOUT_MS: Joi.number().integer().positive().default(15000),

  // --- SQL Server ---
  DB_HOST: Joi.string().min(1).required(),
  DB_PORT: Joi.number().integer().port().default(1433),
  DB_NAME: Joi.string().min(1).required(),
  DB_USER: Joi.string().min(1).required(),
  DB_PASSWORD: Joi.string().min(1).required(),
  DB_ENCRYPT: Joi.boolean().default(true),
  DB_TRUST_SERVER_CERT: Joi.boolean().default(false),
  DB_POOL_MIN: Joi.number().integer().min(0).default(0),
  DB_POOL_MAX: Joi.number().integer().min(1).default(10),

  // --- Sync schedule ---
  SYNC_CRON: Joi.string().min(1).default('0 0 * * *'),
  SYNC_TIMEZONE: Joi.string().min(1).default('Africa/Kampala'),
  SYNC_PAGE_SIZE: Joi.number().integer().positive().max(5000).default(500),

  // --- Email alerts (SMTP) ---
  SMTP_HOST: Joi.string().min(1).default('smtp.gmail.com'),
  SMTP_PORT: Joi.number().integer().port().default(587),
  // true = implicit TLS (typically port 465); false = STARTTLS (typically port 587).
  SMTP_SECURE: Joi.boolean().default(false),
  SMTP_USER: Joi.string().email().required(),
  SMTP_PASSWORD: Joi.string().min(1).required(),
  SMTP_FROM_NAME: Joi.string().min(1).default('UIA Payments Sync'),
});
