import { redact } from './redact';

describe('redact', () => {
  it('masks all but the last 4 characters by default', () => {
    expect(redact('72808073008420262326')).toBe('****************2326');
  });

  it('masks the entire value when it is shorter than the visible window', () => {
    expect(redact('abc')).toBe('***');
  });

  it('returns a placeholder for empty/undefined/null values', () => {
    expect(redact('')).toBe('(empty)');
    expect(redact(undefined)).toBe('(empty)');
    expect(redact(null)).toBe('(empty)');
  });
});
