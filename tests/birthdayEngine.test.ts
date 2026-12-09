import { describe, expect, it } from 'vitest';
import {
  computeBirthdaySchedule,
  formatTimezoneOffset,
  isValidBirthdayDate,
  parseBirthdayBatch,
  parseFlexibleDate,
  parseTimezoneOffset,
  renderNotificationTemplate,
} from '../src/services/birthdayEngine.ts';

describe('birthdayEngine date and timezone parsing', () => {
  it('parses multiple flexible date formats accurately', () => {
    expect(parseFlexibleDate('1998-04-15')).toEqual({ month: 4, day: 15, year: 1998 });
    expect(parseFlexibleDate('07/04/1995')).toEqual({ month: 7, day: 4, year: 1995 });
    expect(parseFlexibleDate('Nov 28')).toEqual({ month: 11, day: 28, year: null });
    expect(parseFlexibleDate('March 3, 2001')).toEqual({ month: 3, day: 3, year: 2001 });
    expect(parseFlexibleDate('28 Feb 1996')).toEqual({ month: 2, day: 28, year: 1996 });
    expect(parseFlexibleDate('02-29')).toEqual({ month: 2, day: 29, year: null });
  });

  it('rejects impossible calendar dates including non-leap Feb 29', () => {
    expect(isValidBirthdayDate(2, 30)).toBe(false);
    expect(isValidBirthdayDate(2, 29, 2023)).toBe(false);
    expect(isValidBirthdayDate(2, 29, 2024)).toBe(true);
    expect(parseFlexibleDate('2023-02-29')).toBeNull();
    expect(parseFlexibleDate('not-a-date')).toBeNull();
  });

  it('parses UTC offsets, half-hour offsets, and common abbreviations', () => {
    expect(parseTimezoneOffset('UTC-08:00')).toEqual({ offsetMinutes: -480, label: 'UTC-08:00' });
    expect(parseTimezoneOffset('UTC+5:30')).toEqual({ offsetMinutes: 330, label: 'UTC+05:30' });
    expect(parseTimezoneOffset('EST')).toEqual({ offsetMinutes: -300, label: 'UTC-05:00' });
    expect(parseTimezoneOffset('IST')).toEqual({ offsetMinutes: 330, label: 'UTC+05:30' });
    expect(parseTimezoneOffset('JST')).toEqual({ offsetMinutes: 540, label: 'UTC+09:00' });
    expect(parseTimezoneOffset(-5)).toEqual({ offsetMinutes: -300, label: 'UTC-05:00' });
    expect(parseTimezoneOffset('UTC+20:00')).toBeNull();
    expect(formatTimezoneOffset(330)).toBe('UTC+05:30');
  });
});

describe('birthdayEngine bulk collation', () => {
  it('collates CSV, hyphenated, piped, and colon-separated member entries with conflict flags', () => {
    const raw = `
username,date,timezone,notes
@alice_w, 1996-05-12, UTC-05:00, Moderator
bob_k - Nov 28 (JST)
priya_n | 07/04/1999 | UTC+05:30
charlie: March 3, 2001 (CET)
alice_w, 1996-05-12, UTC-05:00
invalid line without date
`;

    const existing = new Set(['bob_k']);
    const preview = parseBirthdayBatch(raw, {
      defaultTimezoneOffset: 0,
      existingNormalizedUsernames: existing,
    });

    expect(preview.summary.validCount).toBe(5);
    expect(preview.summary.invalidCount).toBe(1);
    expect(preview.summary.newCount).toBe(3);
    expect(preview.summary.existingConflictCount).toBe(1);
    expect(preview.summary.duplicateInBatchCount).toBe(1);

    expect(preview.validRows[0]).toMatchObject({
      username: 'alice_w',
      birthMonth: 5,
      birthDay: 12,
      birthYear: 1996,
      timezoneOffset: -300,
      status: 'new',
    });
    expect(preview.validRows[1]).toMatchObject({
      username: 'bob_k',
      birthMonth: 11,
      birthDay: 28,
      timezoneOffset: 540,
      status: 'existing_conflict',
    });
    expect(preview.validRows[4].status).toBe('duplicate_in_batch');
  });

  it('supports JSON array batch collation', () => {
    const jsonBatch = JSON.stringify([
      { username: 'elena', date: '1994-10-02', timezone: 'UTC+02:00' },
      { username: 'missing_date', date: '' },
    ]);

    const preview = parseBirthdayBatch(jsonBatch);
    expect(preview.summary.validCount).toBe(1);
    expect(preview.summary.invalidCount).toBe(1);
    expect(preview.validRows[0].timezoneOffset).toBe(120);
  });
});

describe('birthdayEngine timezone-aware scheduling and templates', () => {
  it('computes day-of accurately across positive and negative UTC offsets', () => {
    // 2026-06-15 20:00 UTC => Tokyo (UTC+9) is already 2026-06-16 05:00; LA (UTC-8) is 2026-06-15 12:00
    const nowUtc = new Date('2026-06-15T20:00:00Z');

    const tokyoMember = computeBirthdaySchedule(
      { birthMonth: 6, birthDay: 16, birthYear: 1996, timezoneOffset: 540 },
      3,
      nowUtc
    );
    expect(tokyoMember.isToday).toBe(true);
    expect(tokyoMember.daysUntil).toBe(0);
    expect(tokyoMember.turningAge).toBe(30);

    const laMember = computeBirthdaySchedule(
      { birthMonth: 6, birthDay: 16, birthYear: 1996, timezoneOffset: -480 },
      3,
      nowUtc
    );
    expect(laMember.isToday).toBe(false);
    expect(laMember.isUpcoming).toBe(true);
    expect(laMember.daysUntil).toBe(1);
  });

  it('celebrates Feb 29 birthdays on Feb 28 in non-leap years', () => {
    const nowUtc = new Date('2026-02-28T10:00:00Z');
    const leapMember = computeBirthdaySchedule(
      { birthMonth: 2, birthDay: 29, birthYear: 2000, timezoneOffset: 0 },
      3,
      nowUtc
    );
    expect(leapMember.isToday).toBe(true);
    expect(leapMember.celebratedOnLeapFallback).toBe(true);
    expect(leapMember.nextOccurrenceIso).toBe('2026-02-28');
  });

  it('renders Discord notification templates with mention and optional @everyone', () => {
    const text = renderNotificationTemplate(
      'Happy Birthday {mention}! Turning {age} on {date}!',
      {
        username: 'maya_chen',
        discordUserId: '123456789012345678',
        birthMonth: 12,
        birthDay: 6,
        birthYear: 1996,
        daysUntil: 0,
        turningAge: 30,
        mentionEveryone: true,
      }
    );

    expect(text).toBe('@everyone Happy Birthday <@123456789012345678>! Turning 30 on Dec 6!');
  });
});
