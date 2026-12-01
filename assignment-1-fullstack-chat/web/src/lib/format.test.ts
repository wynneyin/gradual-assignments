import { describe, expect, it } from 'vitest';
import {
  formatBadge,
  formatDay,
  formatTime,
  timeZoneLabel,
  totalUnread,
} from '../lib/format';

describe('format helpers', () => {
  it('formats unread badges and caps large counts', () => {
    expect(formatBadge(3)).toBe('3');
    expect(formatBadge(99)).toBe('99');
    expect(formatBadge(120)).toBe('99+');
  });

  it('sums unread counts across conversations', () => {
    expect(
      totalUnread([{ unreadCount: 3 }, { unreadCount: 5 }, { unreadCount: 0 }]),
    ).toBe(8);
    expect(totalUnread(undefined)).toBe(0);
  });

  it('formats message times as 24-hour clock', () => {
    expect(formatTime('2026-01-15T20:34:00.000Z', 'en-US')).toMatch(
      /^\d{2}:\d{2}$/,
    );
  });

  it('labels today and yesterday', () => {
    const now = new Date(2026, 0, 15, 12, 0, 0);
    expect(formatDay(new Date(2026, 0, 15, 8, 0, 0).toISOString(), now)).toBe(
      'Today',
    );
    expect(formatDay(new Date(2026, 0, 14, 8, 0, 0).toISOString(), now)).toBe(
      'Yesterday',
    );
    expect(formatDay(new Date(2025, 11, 1, 8, 0, 0).toISOString(), now)).toContain(
      '2025',
    );
  });

  it('describes the local timezone with an offset', () => {
    expect(timeZoneLabel(new Date('2026-01-15T12:00:00Z'))).toMatch(
      /^UTC [+-]\d{2}:\d{2} .+$/,
    );
  });
});
