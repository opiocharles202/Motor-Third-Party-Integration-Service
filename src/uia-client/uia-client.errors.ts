/** Base error for any failure talking to the external UIA API (network, HTTP, or business-level). */
export class UiaApiError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'UiaApiError';
  }
}

/** Specifically a failed login (bad credentials, locked account, etc.) — never retried. */
export class UiaAuthenticationError extends UiaApiError {
  constructor(message: string, cause?: unknown) {
    super(message, cause);
    this.name = 'UiaAuthenticationError';
  }
}
