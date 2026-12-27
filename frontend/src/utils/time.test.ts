import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatDateTime, formatElapsedTime, parseUtcDate } from './time';

describe('utils/time', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-24T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('parseUtcDate', () => {
    it('parses ISO strings with Z or explicit offset as-is', () => {
      expect(parseUtcDate('2026-08-24T12:00:00.000Z').toISOString()).toBe(
        '2026-08-24T12:00:00.000Z'
      );
      expect(parseUtcDate('2026-08-24T14:00:00+02:00').toISOString()).toBe(
        '2026-08-24T12:00:00.000Z'
      );
      expect(parseUtcDate('2026-08-24T08:00:00-0400').toISOString()).toBe(
        '2026-08-24T12:00:00.000Z'
      );
    });

    it('treats naive ISO strings without timezone offset as UTC', () => {
      expect(parseUtcDate('2026-08-24T11:30:00').toISOString()).toBe(
        '2026-08-24T11:30:00.000Z'
      );
    });

    it('normalizes SQLite space separator and treats naive timestamp as UTC', () => {
      expect(parseUtcDate('2026-08-24 11:45:00').toISOString()).toBe(
        '2026-08-24T11:45:00.000Z'
      );
      expect(parseUtcDate('2026-08-24 11:45:00.123456').toISOString()).toBe(
        '2026-08-24T11:45:00.123Z'
      );
      expect(parseUtcDate('2026-08-24 11:45:00+00:00').toISOString()).toBe(
        '2026-08-24T11:45:00.000Z'
      );
    });

    it('returns an Invalid Date for malformed or empty input', () => {
      expect(Number.isNaN(parseUtcDate('not-a-date').getTime())).toBe(true);
      expect(Number.isNaN(parseUtcDate('').getTime())).toBe(true);
    });
  });

  it('formats elapsed time across future, seconds, minutes, hours, and days', () => {
    expect(formatElapsedTime('2026-08-24T12:05:00.000Z')).toBe('just now');
    expect(formatElapsedTime('2026-08-24T11:59:30.000Z')).toBe('just now');
    expect(formatElapsedTime('2026-08-24T11:45:00.000Z')).toBe('15m');
    expect(formatElapsedTime('2026-08-24T09:00:00.000Z')).toBe('3h');
    expect(formatElapsedTime('2026-08-22T12:00:00.000Z')).toBe('2d');
  });

  it('normalizes naive and SQLite timestamps as UTC in formatElapsedTime', () => {
    expect(formatElapsedTime('2026-08-24T11:45:00')).toBe('15m');
    expect(formatElapsedTime('2026-08-24 11:00:00')).toBe('1h');
  });

  it('guards NaN in formatElapsedTime for invalid timestamps', () => {
    expect(formatElapsedTime('invalid-date')).toBe('recently');
    expect(formatElapsedTime('')).toBe('recently');
  });

  it('formats valid ISO timestamps into a readable date/time string', () => {
    const formatted = formatDateTime('2026-08-24T12:00:00.000Z');
    expect(typeof formatted).toBe('string');
    expect(formatted.length).toBeGreaterThan(0);
    expect(formatted).not.toBe('Invalid Date');
  });

  it('guards NaN in formatDateTime by returning the original string', () => {
    expect(formatDateTime('invalid-date')).toBe('invalid-date');
    expect(formatDateTime('')).toBe('');
  });
});
