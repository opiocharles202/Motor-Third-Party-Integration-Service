import { envValidationSchema } from './env.validation';

interface ValidatedEnv {
  SYNC_CRON: string;
  SYNC_TIMEZONE: string;
  DB_PORT: number;
}

const validEnv = {
  UIA_BASE_URL: 'https://uiapayments.servicecops.com/prod/Rest/Ng/Backend',
  UIA_USERNAME: 'c.agaba',
  UIA_PASSWORD: 'Carlbie',
  DB_HOST: 'localhost',
  DB_NAME: 'uia',
  DB_USER: 'sa',
  DB_PASSWORD: 'secret',
  SMTP_USER: 'alerts@example.com',
  SMTP_PASSWORD: 'app-password',
};

describe('envValidationSchema', () => {
  it('accepts a minimal valid environment and fills in defaults', () => {
    const { error, value } = envValidationSchema.validate(validEnv);
    const typedValue = value as ValidatedEnv;

    expect(error).toBeUndefined();
    expect(typedValue.SYNC_CRON).toBe('0 0 * * *');
    expect(typedValue.SYNC_TIMEZONE).toBe('Africa/Kampala');
    expect(typedValue.DB_PORT).toBe(1433);
  });

  it('rejects a missing required variable', () => {
    const missingDbPassword: Partial<typeof validEnv> = { ...validEnv };
    delete missingDbPassword.DB_PASSWORD;
    const { error } = envValidationSchema.validate(missingDbPassword);

    expect(error?.message).toMatch(/DB_PASSWORD/);
  });

  it('rejects a non-HTTPS UIA_BASE_URL', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      UIA_BASE_URL: 'http://insecure.example.com',
    });

    expect(error).toBeDefined();
  });

  it('rejects a non-numeric DB_PORT', () => {
    const { error } = envValidationSchema.validate({
      ...validEnv,
      DB_PORT: 'not-a-number',
    });

    expect(error).toBeDefined();
  });

  it('rejects a malformed SMTP_USER and fills in SMTP defaults otherwise', () => {
    const { error: badEmailError } = envValidationSchema.validate({
      ...validEnv,
      SMTP_USER: 'not-an-email',
    });
    expect(badEmailError).toBeDefined();

    const { error, value } = envValidationSchema.validate(validEnv);
    expect(error).toBeUndefined();
    expect(value.SMTP_HOST).toBe('smtp.gmail.com');
    expect(value.SMTP_PORT).toBe(587);
    expect(value.SMTP_SECURE).toBe(false);
    expect(value.SMTP_FROM_NAME).toBe('UIA Payments Sync');
  });
});
