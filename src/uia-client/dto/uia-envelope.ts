/**
 * Every UIA backend endpoint wraps its payload in this envelope.
 * `returnCode === 0` means success; anything else is an application-level
 * failure carried in `returnMessage`, distinct from an HTTP-level failure.
 */
export interface UiaApiEnvelope<T> {
  returnCode: number;
  returnMessage: string;
  returnObject: T;
}
