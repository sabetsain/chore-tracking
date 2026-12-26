import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatDateTime, formatElapsedTime } from './time';

describe('utils/time', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-24T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats elapsed time across future, seconds, minutes, hours, and days', () => {
    expect(formatElapsedTime('2026-08-24T12:05:00.000Z')).toBe('just now');
    expect(formatElapsedTime('2026-08-24T11:59:30.000Z')).toBe('just now');
    expect(formatElapsedTime('2026-08-24T11:45:00.000Z')).toBe('15m');
    expect(formatElapsedTime('2026-08-24T09:00:00.000Z')).toBe('3h');
    expect(formatElapsedTime('2026-08-22T12:00:00.000Z')).toBe('2d');
  });

  it('formats valid ISO timestamps into a readable date/time string', () => {
    const formatted = formatDateTime('2026-08-24T12:00:00.000Z');
    expect(typeof formatted).toBe('string');
    expect(formatted.length).toBeGreaterThan(0);
  });
});
