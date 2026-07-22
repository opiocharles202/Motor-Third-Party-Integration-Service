/**
 * Masks a secret value for safe logging, keeping only the last `visibleChars`
 * characters so operators can eyeball "is this the token I expect" without
 * the full secret ever hitting stdout/log aggregators.
 */
export function redact(
  value: string | undefined | null,
  visibleChars = 4,
): string {
  if (!value) {
    return '(empty)';
  }
  if (value.length <= visibleChars) {
    return '*'.repeat(value.length);
  }
  const maskedLength = value.length - visibleChars;
  return '*'.repeat(maskedLength) + value.slice(maskedLength);
}
