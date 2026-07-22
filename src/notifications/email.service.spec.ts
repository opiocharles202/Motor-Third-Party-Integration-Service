import { ConfigService } from '@nestjs/config';
import { EmailService } from './email.service';

const sendMailMock = jest.fn();
// The param only exists so `createTransportMock` accepts (and records, for
// assertions below) the real config object EmailService passes through.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function createTransportImpl(options?: unknown): { sendMail: jest.Mock } {
  return { sendMail: sendMailMock };
}
const createTransportMock = jest.fn(createTransportImpl);

jest.mock('nodemailer', () => ({
  createTransport: (options: unknown) => createTransportMock(options),
}));

describe('EmailService', () => {
  let configService: Pick<ConfigService, 'getOrThrow'>;
  let service: EmailService;

  beforeEach(() => {
    jest.clearAllMocks();
    sendMailMock.mockResolvedValue(undefined);
    configService = {
      getOrThrow: jest.fn().mockReturnValue({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        user: 'alerts@example.com',
        password: 'app-password',
        fromName: 'UIA Payments Sync',
      }),
    };
    service = new EmailService(configService as ConfigService);
  });

  it('configures the transport with STARTTLS enforced on a non-implicit-TLS port', () => {
    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: 'alerts@example.com', pass: 'app-password' },
      }),
    );
  });

  it('sends the success email to the configured account with a rendered subject/body', async () => {
    await service.sendSyncSuccessEmail({
      syncRunId: 'run-1',
      fromDate: '2026-07-21',
      toDate: '2026-07-21',
      pagesFetched: 1,
      rowsFetched: 62,
      rowsInserted: 62,
      rowsUpdated: 0,
      durationMs: 4537,
    });

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const [call] = sendMailMock.mock.calls[0];
    expect(call.from).toBe('"UIA Payments Sync" <alerts@example.com>');
    expect(call.to).toBe('alerts@example.com');
    expect(call.subject).toContain('succeeded');
    expect(call.html).toContain('62');
  });

  it('sends the failure email with the error surfaced', async () => {
    await service.sendSyncFailureEmail({
      fromDate: '2026-07-21',
      toDate: '2026-07-21',
      error: new Error('boom'),
      durationMs: 900,
    });

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const [call] = sendMailMock.mock.calls[0];
    expect(call.subject).toContain('FAILED');
    expect(call.html).toContain('boom');
  });

  it('never throws if the SMTP send itself fails', async () => {
    sendMailMock.mockRejectedValueOnce(new Error('SMTP connection refused'));

    await expect(
      service.sendSyncSuccessEmail({
        syncRunId: 'run-1',
        fromDate: '2026-07-21',
        toDate: '2026-07-21',
        pagesFetched: 1,
        rowsFetched: 0,
        rowsInserted: 0,
        rowsUpdated: 0,
        durationMs: 100,
      }),
    ).resolves.toBeUndefined();
  });
});
