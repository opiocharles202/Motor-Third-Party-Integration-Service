import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import { of, throwError } from 'rxjs';
import { LoginResponse } from './dto/login.dto';
import { PaymentsPrintedResponse } from './dto/payments-printed.dto';
import { UiaApiError, UiaAuthenticationError } from './uia-client.errors';
import { UiaClientService } from './uia-client.service';

jest.mock('../common/utils/sleep', () => ({
  // Collapse retry backoff to nothing so tests run instantly.
  sleep: jest.fn().mockResolvedValue(undefined),
}));

function axiosError(opts: { status?: number }): AxiosError {
  return {
    isAxiosError: true,
    name: 'AxiosError',
    message: 'request failed',
    toJSON: () => ({}),
    response: opts.status ? ({ status: opts.status } as any) : undefined,
  };
}

const loginResponse: LoginResponse = {
  returnCode: 0,
  returnMessage: 'OK',
  returnObject: {
    role: 'INSURANCE_ADMIN',
    permissions: [],
    parentInsuranceCompany: 7,
    name: 'Carlton James Agaba',
    location: 'INS',
    userId: 187,
    passwordChangeFlag: false,
    username: 'c.agaba',
    token: '72808073008420262326',
  },
};

const search = {
  first: 0,
  rowsPerPage: 500,
  export: true,
  sortOrder: 1,
  fromDate: '2026-07-21',
  toDate: '2026-07-21',
};

describe('UiaClientService', () => {
  let httpService: { post: jest.Mock };
  let configService: Pick<ConfigService, 'getOrThrow'>;
  let service: UiaClientService;

  beforeEach(() => {
    httpService = { post: jest.fn() };
    configService = {
      getOrThrow: jest.fn().mockReturnValue({
        baseUrl: 'https://x',
        username: 'c.agaba',
        password: 'Carlbie',
        httpTimeoutMs: 15000,
      }),
    };
    service = new UiaClientService(
      httpService as unknown as HttpService,
      configService as ConfigService,
    );
  });

  describe('login', () => {
    it('returns userId and token on a successful login', async () => {
      httpService.post.mockReturnValueOnce(of({ data: loginResponse }));

      const result = await service.login('c.agaba', 'Carlbie');

      expect(result).toEqual({ userId: 187, token: '72808073008420262326' });
      expect(httpService.post).toHaveBeenCalledWith('/AppLogin', {
        loggedInUser: {},
        user: { username: 'c.agaba', password: 'Carlbie' },
      });
    });

    it('throws UiaAuthenticationError on a non-zero returnCode without retrying', async () => {
      httpService.post.mockReturnValueOnce(
        of({
          data: {
            returnCode: 1,
            returnMessage: 'Invalid credentials',
            returnObject: null,
          },
        }),
      );

      await expect(service.login('c.agaba', 'wrong')).rejects.toThrow(
        UiaAuthenticationError,
      );
      expect(httpService.post).toHaveBeenCalledTimes(1);
    });

    it('does not retry on a 4xx HTTP error', async () => {
      httpService.post.mockReturnValueOnce(
        throwError(() => axiosError({ status: 401 })),
      );

      await expect(service.login('c.agaba', 'wrong')).rejects.toThrow(
        UiaApiError,
      );
      expect(httpService.post).toHaveBeenCalledTimes(1);
    });

    it('retries on network errors up to the max attempt count', async () => {
      httpService.post.mockReturnValue(throwError(() => axiosError({})));

      await expect(service.login('c.agaba', 'Carlbie')).rejects.toThrow(
        UiaApiError,
      );
      expect(httpService.post).toHaveBeenCalledTimes(3);
    });
  });

  describe('fetchPaymentsPrinted', () => {
    const paymentsResponse: PaymentsPrintedResponse = {
      returnCode: 0,
      returnMessage: 'Found',
      returnObject: { totalRecords: 0, rows: [] },
    };

    it('logs in once (no cached session yet) then fetches the page', async () => {
      httpService.post
        .mockReturnValueOnce(of({ data: loginResponse })) // /AppLogin
        .mockReturnValueOnce(of({ data: paymentsResponse })); // /PaymentsPrinted

      const result = await service.fetchPaymentsPrinted(search);

      expect(result.totalRecords).toBe(0);
      expect(httpService.post).toHaveBeenCalledTimes(2);
      expect(httpService.post.mock.calls[0][0]).toBe('/AppLogin');
      expect(httpService.post.mock.calls[1][0]).toBe('/PaymentsPrinted');
    });

    it('reuses the cached session across calls instead of logging in every time', async () => {
      httpService.post
        .mockReturnValueOnce(of({ data: loginResponse })) // login on first call only
        .mockReturnValueOnce(of({ data: paymentsResponse }))
        .mockReturnValueOnce(of({ data: paymentsResponse }));

      await service.fetchPaymentsPrinted(search);
      await service.fetchPaymentsPrinted(search);

      const loginCalls = httpService.post.mock.calls.filter(
        ([path]) => path === '/AppLogin',
      );
      expect(loginCalls).toHaveLength(1);
      expect(httpService.post).toHaveBeenCalledTimes(3);
    });

    it('logs in again and retries once when a call fails with a stale/invalid session', async () => {
      httpService.post
        .mockReturnValueOnce(of({ data: loginResponse })) // initial login
        .mockReturnValueOnce(
          of({
            data: {
              returnCode: 2,
              returnMessage: 'Session expired',
              returnObject: null,
            },
          }),
        ) // first PaymentsPrinted call fails
        .mockReturnValueOnce(of({ data: loginResponse })) // re-login
        .mockReturnValueOnce(of({ data: paymentsResponse })); // retried call succeeds

      const result = await service.fetchPaymentsPrinted(search);

      expect(result.totalRecords).toBe(0);
      const loginCalls = httpService.post.mock.calls.filter(
        ([path]) => path === '/AppLogin',
      );
      expect(loginCalls).toHaveLength(2);
      expect(httpService.post).toHaveBeenCalledTimes(4);
    });

    it('propagates the error if the retried call still fails after a fresh login', async () => {
      const failure = {
        returnCode: 2,
        returnMessage: 'Still broken',
        returnObject: null,
      };
      httpService.post
        .mockReturnValueOnce(of({ data: loginResponse }))
        .mockReturnValueOnce(of({ data: failure }))
        .mockReturnValueOnce(of({ data: loginResponse }))
        .mockReturnValueOnce(of({ data: failure }));

      await expect(service.fetchPaymentsPrinted(search)).rejects.toThrow(
        UiaApiError,
      );
      expect(httpService.post).toHaveBeenCalledTimes(4);
    });

    it('propagates an authentication error raised while trying to refresh the session', async () => {
      httpService.post
        .mockReturnValueOnce(of({ data: loginResponse })) // initial login
        .mockReturnValueOnce(
          of({
            data: {
              returnCode: 2,
              returnMessage: 'Session expired',
              returnObject: null,
            },
          }),
        ) // fetch fails
        .mockReturnValueOnce(
          of({
            data: {
              returnCode: 1,
              returnMessage: 'Invalid credentials',
              returnObject: null,
            },
          }),
        ); // re-login fails

      await expect(service.fetchPaymentsPrinted(search)).rejects.toThrow(
        UiaAuthenticationError,
      );
      expect(httpService.post).toHaveBeenCalledTimes(3);
    });
  });
});
