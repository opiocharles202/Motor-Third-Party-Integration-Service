import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { firstValueFrom } from 'rxjs';
import { UiaConfig } from '../config/uia.config';
import { redact } from '../common/utils/redact';
import { sleep } from '../common/utils/sleep';
import { LoggedInUser, LoginRequestBody, LoginResponse } from './dto/login.dto';
import {
  PaymentsPrintedRequestBody,
  PaymentsPrintedResponse,
  PaymentsPrintedReturnObject,
  PaymentsSearchCriteria,
} from './dto/payments-printed.dto';
import { UiaApiError, UiaAuthenticationError } from './uia-client.errors';

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 300;

/**
 * Transport layer over the external UIA payments API.
 *
 * Manages its own session: a login token has been observed to stay valid
 * for at least a full day, so it's cached in memory and reused across calls
 * (and across nightly runs, for as long as this process stays up) rather
 * than logging in before every request. If a call fails, the token is
 * assumed to have gone stale — the client transparently logs in again and
 * retries that one call once. Callers never see or manage the token.
 */
@Injectable()
export class UiaClientService {
  private readonly logger = new Logger(UiaClientService.name);

  private cachedUser?: LoggedInUser;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  /** Authenticates against `/AppLogin` and returns the credentials needed for subsequent calls. */
  async login(username: string, password: string): Promise<LoggedInUser> {
    const body: LoginRequestBody = {
      loggedInUser: {},
      user: { username, password },
    };

    const response = await this.post<LoginResponse>('/AppLogin', body);

    if (response.returnCode !== 0) {
      throw new UiaAuthenticationError(
        `UIA login failed: ${response.returnMessage}`,
      );
    }

    const { userId, token } = response.returnObject;
    this.logger.log(
      `Login succeeded (userId=${userId}, token=${redact(token)})`,
    );
    return { userId, token };
  }

  /**
   * Fetches one page of printed-payment records from `/PaymentsPrinted`,
   * using the cached session token. If the call fails — most likely because
   * the token expired — logs in again for a fresh token and retries this
   * call exactly once before giving up.
   */
  async fetchPaymentsPrinted(
    search: PaymentsSearchCriteria,
  ): Promise<PaymentsPrintedReturnObject> {
    const user = await this.ensureLoggedIn();

    try {
      return await this.doFetchPaymentsPrinted(user, search);
    } catch (err) {
      if (!(err instanceof UiaApiError)) {
        throw err;
      }

      this.logger.warn(
        'PaymentsPrinted call failed — assuming the cached session token expired, logging in again and retrying once',
      );
      this.cachedUser = undefined;
      const freshUser = await this.ensureLoggedIn();
      return this.doFetchPaymentsPrinted(freshUser, search);
    }
  }

  /** Returns the cached session, logging in only if there isn't one cached. */
  private async ensureLoggedIn(): Promise<LoggedInUser> {
    if (this.cachedUser) {
      return this.cachedUser;
    }

    const uia = this.configService.getOrThrow<UiaConfig>('uia');
    const user = await this.login(uia.username, uia.password);
    this.cachedUser = user;
    return user;
  }

  private async doFetchPaymentsPrinted(
    loggedInUser: LoggedInUser,
    search: PaymentsSearchCriteria,
  ): Promise<PaymentsPrintedReturnObject> {
    const body: PaymentsPrintedRequestBody = { loggedInUser, search };

    const response = await this.post<PaymentsPrintedResponse>(
      '/PaymentsPrinted',
      body,
    );

    if (response.returnCode !== 0) {
      throw new UiaApiError(
        `UIA PaymentsPrinted call failed: ${response.returnMessage}`,
      );
    }

    return response.returnObject;
  }

  /**
   * POSTs with a bounded retry: only network errors and 5xx responses are
   * retried (transient conditions), never 4xx or an application-level
   * failure (bad credentials, bad request) — retrying those would just
   * hammer the endpoint for no benefit.
   */
  private async post<T>(path: string, body: unknown): Promise<T> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const { data } = await firstValueFrom(
          this.httpService.post<T>(path, body),
        );
        return data;
      } catch (err) {
        lastError = err;

        if (!this.isRetryable(err) || attempt === MAX_ATTEMPTS) {
          break;
        }

        const backoffMs = BASE_BACKOFF_MS * 2 ** (attempt - 1);
        this.logger.warn(
          `POST ${path} failed on attempt ${attempt}/${MAX_ATTEMPTS}, retrying in ${backoffMs}ms`,
        );
        await sleep(backoffMs);
      }
    }

    throw new UiaApiError(`Request to ${path} failed`, lastError);
  }

  private isRetryable(err: unknown): boolean {
    if (axios.isAxiosError(err)) {
      // No response at all => network error/timeout => transient.
      if (!err.response) {
        return true;
      }
      // Server-side error => transient. Anything 4xx is not.
      return err.response.status >= 500;
    }
    return false;
  }
}
