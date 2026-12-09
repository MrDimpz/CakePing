export interface TimezoneOption {
  label: string;
  offsetMinutes: number;
  regionHint: string;
}

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  { label: 'UTC-12:00', offsetMinutes: -720, regionHint: 'Baker Island' },
  { label: 'UTC-11:00', offsetMinutes: -660, regionHint: 'Pago Pago' },
  { label: 'UTC-10:00', offsetMinutes: -600, regionHint: 'Honolulu (HST)' },
  { label: 'UTC-09:00', offsetMinutes: -540, regionHint: 'Anchorage (AKST)' },
  { label: 'UTC-08:00', offsetMinutes: -480, regionHint: 'Los Angeles / Vancouver (PST)' },
  { label: 'UTC-07:00', offsetMinutes: -420, regionHint: 'Denver / Phoenix (MST)' },
  { label: 'UTC-06:00', offsetMinutes: -360, regionHint: 'Chicago / Mexico City (CST)' },
  { label: 'UTC-05:00', offsetMinutes: -300, regionHint: 'New York / Toronto (EST)' },
  { label: 'UTC-04:00', offsetMinutes: -240, regionHint: 'Santiago / Halifax (AST)' },
  { label: 'UTC-03:00', offsetMinutes: -180, regionHint: 'São Paulo / Buenos Aires (BRT)' },
  { label: 'UTC-02:00', offsetMinutes: -120, regionHint: 'Mid-Atlantic' },
  { label: 'UTC-01:00', offsetMinutes: -60, regionHint: 'Azores' },
  { label: 'UTC+00:00', offsetMinutes: 0, regionHint: 'London / Lisbon (UTC/GMT)' },
  { label: 'UTC+01:00', offsetMinutes: 60, regionHint: 'Berlin / Paris / Lagos (CET)' },
  { label: 'UTC+02:00', offsetMinutes: 120, regionHint: 'Athens / Cairo / Johannesburg (EET)' },
  { label: 'UTC+03:00', offsetMinutes: 180, regionHint: 'Istanbul / Nairobi / Riyadh' },
  { label: 'UTC+03:30', offsetMinutes: 210, regionHint: 'Tehran (IRST)' },
  { label: 'UTC+04:00', offsetMinutes: 240, regionHint: 'Dubai / Baku (GST)' },
  { label: 'UTC+05:00', offsetMinutes: 300, regionHint: 'Karachi / Tashkent (PKT)' },
  { label: 'UTC+05:30', offsetMinutes: 330, regionHint: 'Mumbai / Bengaluru (IST)' },
  { label: 'UTC+06:00', offsetMinutes: 360, regionHint: 'Dhaka / Almaty' },
  { label: 'UTC+07:00', offsetMinutes: 420, regionHint: 'Bangkok / Jakarta (ICT)' },
  { label: 'UTC+08:00', offsetMinutes: 480, regionHint: 'Singapore / Taipei / Perth (SGT)' },
  { label: 'UTC+09:00', offsetMinutes: 540, regionHint: 'Tokyo / Seoul (JST/KST)' },
  { label: 'UTC+09:30', offsetMinutes: 570, regionHint: 'Adelaide (ACST)' },
  { label: 'UTC+10:00', offsetMinutes: 600, regionHint: 'Sydney / Melbourne (AEST)' },
  { label: 'UTC+11:00', offsetMinutes: 660, regionHint: 'Nouméa' },
  { label: 'UTC+12:00', offsetMinutes: 720, regionHint: 'Auckland (NZST)' },
  { label: 'UTC+13:00', offsetMinutes: 780, regionHint: 'Apia / Tonga' },
];

const TIMEZONE_ABBREVIATIONS: Record<string, number> = {
  UTC: 0,
  GMT: 0,
  WET: 0,
  BST: 60,
  CET: 60,
  CEST: 120,
  EET: 120,
  EEST: 180,
  MSK: 180,
  GST: 240,
  PKT: 300,
  IST: 330,
  ICT: 420,
  SGT: 480,
  CST_CN: 480,
  HKT: 480,
  AWST: 480,
  JST: 540,
  KST: 540,
  ACST: 570,
  AEST: 600,
  AEDT: 660,
  NZST: 720,
  NZDT: 780,
  HST: -600,
  AKST: -540,
  AKDT: -480,
  PST: -480,
  PDT: -420,
  MST: -420,
  MDT: -360,
  CST: -360,
  CDT: -300,
  EST: -300,
  EDT: -240,
  AST: -240,
  BRT: -180,
  ART: -180,
};

const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(month: number, year = 2024): number {
  if (month < 1 || month > 12) return 0;
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function isValidBirthdayDate(
  month: number,
  day: number,
  year?: number | null
): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  if (year !== undefined && year !== null) {
    if (!Number.isInteger(year) || year < 1900 || year > 2100) return false;
    return day <= daysInMonth(month, year);
  }
  // Allow Feb 29 when year is omitted
  return day <= daysInMonth(month, 2024);
}

export function formatTimezoneOffset(offsetMinutes: number): string {
  const clamped = Math.max(-720, Math.min(840, Math.round(offsetMinutes)));
  const sign = clamped >= 0 ? '+' : '-';
  const abs = Math.abs(clamped);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `UTC${sign}${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function parseTimezoneOffset(
  input?: string | number | null
): { offsetMinutes: number; label: string } | null {
  if (input === undefined || input === null || input === '') return null;
  if (typeof input === 'number' && Number.isFinite(input)) {
    // Support both hour offsets (e.g. -5, +9) and minute offsets (e.g. -300, +330)
    const minutes = Math.abs(input) <= 14 ? Math.round(input * 60) : Math.round(input);
    if (minutes < -720 || minutes > 840) return null;
    return { offsetMinutes: minutes, label: formatTimezoneOffset(minutes) };
  }

  const cleaned = String(input).trim().replace(/[()]/g, '').toUpperCase();
  if (!cleaned) return null;

  if (cleaned in TIMEZONE_ABBREVIATIONS) {
    const mins = TIMEZONE_ABBREVIATIONS[cleaned];
    return { offsetMinutes: mins, label: formatTimezoneOffset(mins) };
  }

  // Matches UTC+5, UTC-05:00, GMT+5:30, +09:00, -8, +5.5
  const match = cleaned.match(/^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::(\d{2})|\.(\d+))?$/);
  if (match) {
    const sign = match[1] === '-' ? -1 : 1;
    const hours = parseInt(match[2], 10);
    let mins = 0;
    if (match[3] !== undefined) {
      mins = parseInt(match[3], 10);
    } else if (match[4] !== undefined) {
      mins = Math.round(parseFloat(`0.${match[4]}`) * 60);
    }
    if (hours > 14 || mins >= 60) return null;
    const total = sign * (hours * 60 + mins);
    if (total < -720 || total > 840) return null;
    return { offsetMinutes: total, label: formatTimezoneOffset(total) };
  }

  return null;
}

export function normalizeUsername(username: string): string {
  return username.trim().replace(/^@+/, '').replace(/\s+/g, ' ').toLowerCase();
}

export function cleanUsername(username: string): string {
  return username.trim().replace(/^@+/, '').replace(/\s+/g, ' ');
}

export interface ParsedDateResult {
  month: number;
  day: number;
  year: number | null;
}

export function parseFlexibleDate(raw: string): ParsedDateResult | null {
  const value = raw.trim().replace(/(\d+)(st|nd|rd|th)\b/gi, '$1');
  if (!value) return null;

  // 1. ISO YYYY-MM-DD or YYYY/MM/DD
  let match = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    if (isValidBirthdayDate(month, day, year)) {
      return { month, day, year };
    }
    return null;
  }

  // 2. MM-DD-YYYY or MM/DD/YYYY (or DD/MM/YYYY if first > 12)
  match = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (match) {
    const a = parseInt(match[1], 10);
    const b = parseInt(match[2], 10);
    const year = parseInt(match[3], 10);
    if (a <= 12 && isValidBirthdayDate(a, b, year)) {
      return { month: a, day: b, year };
    }
    if (a > 12 && b <= 12 && isValidBirthdayDate(b, a, year)) {
      return { month: b, day: a, year };
    }
    return null;
  }

  // 3. MM-DD or MM/DD (no year)
  match = value.match(/^(\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    const a = parseInt(match[1], 10);
    const b = parseInt(match[2], 10);
    if (a <= 12 && isValidBirthdayDate(a, b, null)) {
      return { month: a, day: b, year: null };
    }
    if (a > 12 && b <= 12 && isValidBirthdayDate(b, a, null)) {
      return { month: b, day: a, year: null };
    }
    return null;
  }

  // 4. "Month DD, YYYY" or "Month DD" (e.g., "Nov 28", "March 3, 2001")
  match = value.match(/^([A-Za-z]+)\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/);
  if (match) {
    const month = MONTH_NAMES[match[1].toLowerCase()];
    const day = parseInt(match[2], 10);
    const year = match[3] ? parseInt(match[3], 10) : null;
    if (month && isValidBirthdayDate(month, day, year)) {
      return { month, day, year };
    }
    return null;
  }

  // 5. "DD Month YYYY" or "DD Month" (e.g., "28 Nov 1995", "4 July")
  match = value.match(/^(\d{1,2})\s+([A-Za-z]+)\.?(?:,?\s*(\d{4}))?$/);
  if (match) {
    const day = parseInt(match[1], 10);
    const month = MONTH_NAMES[match[2].toLowerCase()];
    const year = match[3] ? parseInt(match[3], 10) : null;
    if (month && isValidBirthdayDate(month, day, year)) {
      return { month, day, year };
    }
    return null;
  }

  return null;
}

export function formatBirthdayDisplay(month: number, day: number, year?: number | null): string {
  const monthLabel = SHORT_MONTHS[month - 1] ?? `M${month}`;
  return year ? `${monthLabel} ${day}, ${year}` : `${monthLabel} ${day}`;
}

export interface CollatedRow {
  lineNumber: number;
  raw: string;
  username: string;
  normalizedUsername: string;
  discordUserId?: string | null;
  birthMonth: number;
  birthDay: number;
  birthYear: number | null;
  timezoneOffset: number;
  timezoneLabel: string;
  notes?: string | null;
  status: 'new' | 'duplicate_in_batch' | 'existing_conflict';
}

export interface InvalidCollatedRow {
  lineNumber: number;
  raw: string;
  reason: string;
}

export interface CollationPreview {
  validRows: CollatedRow[];
  invalidRows: InvalidCollatedRow[];
  summary: {
    totalLines: number;
    validCount: number;
    newCount: number;
    existingConflictCount: number;
    duplicateInBatchCount: number;
    invalidCount: number;
  };
}

/**
 * Collates existing usernames and birthday dates from CSV, TSV, JSON arrays,
 * or freeform Discord channel logs into normalized, validated entries.
 */
export function parseBirthdayBatch(
  rawText: string,
  options: {
    defaultTimezoneOffset?: number;
    existingNormalizedUsernames?: Set<string>;
  } = {}
): CollationPreview {
  const defaultOffset = options.defaultTimezoneOffset ?? 0;
  const defaultTzLabel = formatTimezoneOffset(defaultOffset);
  const existing = options.existingNormalizedUsernames ?? new Set<string>();

  const validRows: CollatedRow[] = [];
  const invalidRows: InvalidCollatedRow[] = [];
  const seenInBatch = new Set<string>();

  const trimmedInput = rawText.trim();
  if (!trimmedInput) {
    return {
      validRows: [],
      invalidRows: [],
      summary: {
        totalLines: 0,
        validCount: 0,
        newCount: 0,
        existingConflictCount: 0,
        duplicateInBatchCount: 0,
        invalidCount: 0,
      },
    };
  }

  // Support JSON array input directly
  if (trimmedInput.startsWith('[')) {
    try {
      const parsedJson = JSON.parse(trimmedInput);
      if (Array.isArray(parsedJson)) {
        parsedJson.forEach((item, idx) => {
          const lineNumber = idx + 1;
          const rawLine = JSON.stringify(item);
          if (!item || typeof item !== 'object') {
            invalidRows.push({ lineNumber, raw: rawLine, reason: 'JSON entry must be an object.' });
            return;
          }
          const rec = item as Record<string, unknown>;
          const rawName = String(rec.username ?? rec.name ?? rec.member ?? '').trim();
          const rawDate = String(rec.date ?? rec.birthday ?? rec.dob ?? '').trim();
          const rawTz = rec.timezone ?? rec.tz ?? rec.timezoneOffset;
          const discordUserId = rec.discordUserId ? String(rec.discordUserId).trim() : null;
          const notes = rec.notes ? String(rec.notes).trim() : null;

          if (!rawName) {
            invalidRows.push({ lineNumber, raw: rawLine, reason: 'Missing username field.' });
            return;
          }
          const parsedDate = parseFlexibleDate(rawDate);
          if (!parsedDate) {
            invalidRows.push({ lineNumber, raw: rawLine, reason: `Unrecognized date "${rawDate}".` });
            return;
          }
          const parsedTz = parseTimezoneOffset(
            typeof rawTz === 'number' || typeof rawTz === 'string' ? rawTz : null
          );
          const cleanedName = cleanUsername(rawName);
          const normalized = normalizeUsername(cleanedName);
          const status = seenInBatch.has(normalized)
            ? 'duplicate_in_batch'
            : existing.has(normalized)
              ? 'existing_conflict'
              : 'new';
          seenInBatch.add(normalized);

          validRows.push({
            lineNumber,
            raw: rawLine,
            username: cleanedName,
            normalizedUsername: normalized,
            discordUserId,
            birthMonth: parsedDate.month,
            birthDay: parsedDate.day,
            birthYear: parsedDate.year,
            timezoneOffset: parsedTz?.offsetMinutes ?? defaultOffset,
            timezoneLabel: parsedTz?.label ?? defaultTzLabel,
            notes,
            status,
          });
        });

        return buildCollationSummary(validRows, invalidRows, parsedJson.length);
      }
    } catch {
      // Fall through to line-by-line parser
    }
  }

  const lines = trimmedInput.split(/\r?\n/);
  let processedLines = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const line = lines[i].trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) {
      continue;
    }

    // Skip CSV header rows
    if (
      processedLines === 0 &&
      /^(username|user|member|name)\s*[,;\t|]\s*(date|birthday|dob)/i.test(line)
    ) {
      continue;
    }

    processedLines += 1;

    // Extract optional trailing parenthetical timezone e.g. "(UTC+9)" or "(EST)"
    let workingLine = line;
    let extractedTz = null as { offsetMinutes: number; label: string } | null;
    const parenTzMatch = workingLine.match(/\(([^()]+)\)\s*$/);
    if (parenTzMatch) {
      const candidateTz = parseTimezoneOffset(parenTzMatch[1]);
      if (candidateTz) {
        extractedTz = candidateTz;
        workingLine = workingLine.slice(0, parenTzMatch.index).trim();
      }
    }

    // Split by structured delimiters: tab, pipe, semicolon, comma (preserve "Month D, YYYY"), " - ", or ":"
    let parts: string[] = [];
    if (workingLine.includes('\t')) {
      parts = workingLine.split('\t').map((s) => s.trim());
    } else if (workingLine.includes('|')) {
      parts = workingLine.split('|').map((s) => s.trim());
    } else if (workingLine.includes(';')) {
      parts = workingLine.split(';').map((s) => s.trim());
    } else if (/\s+[-–—]\s+/.test(workingLine)) {
      parts = workingLine.split(/\s+[-–—]\s+/).map((s) => s.trim());
    } else if (/^[^:]{1,64}:\s+/.test(workingLine)) {
      const idx = workingLine.indexOf(':');
      parts = [workingLine.slice(0, idx).trim(), workingLine.slice(idx + 1).trim()];
    } else if (workingLine.includes(',')) {
      // Handle CSV while preserving commas inside "March 3, 2001"
      const rawCommaParts = workingLine.split(',').map((s) => s.trim());
      if (
        rawCommaParts.length >= 3 &&
        /^[A-Za-z]+\.?\s+\d{1,2}$/.test(rawCommaParts[1]) &&
        /^\d{4}$/.test(rawCommaParts[2])
      ) {
        parts = [
          rawCommaParts[0],
          `${rawCommaParts[1]}, ${rawCommaParts[2]}`,
          ...rawCommaParts.slice(3),
        ];
      } else {
        parts = rawCommaParts;
      }
    } else {
      // Space-separated fallback: e.g. "@sofia 12/06 UTC-5" or "alex 1995-04-12"
      const tokens = workingLine.split(/\s+/);
      if (tokens.length >= 2) {
        const lastTokenTz = parseTimezoneOffset(tokens[tokens.length - 1]);
        if (lastTokenTz && tokens.length >= 3) {
          extractedTz = extractedTz ?? lastTokenTz;
          tokens.pop();
        }
        // Try parsing last 1, 2, or 3 tokens as date
        let matched = false;
        for (const count of [3, 2, 1]) {
          if (tokens.length > count) {
            const candidateDate = tokens.slice(tokens.length - count).join(' ');
            if (parseFlexibleDate(candidateDate)) {
              parts = [tokens.slice(0, tokens.length - count).join(' '), candidateDate];
              matched = true;
              break;
            }
          }
        }
        if (!matched) {
          parts = [tokens[0], tokens.slice(1).join(' ')];
        }
      }
    }

    parts = parts.filter((p) => p.length > 0);
    if (parts.length < 2) {
      invalidRows.push({
        lineNumber,
        raw: line,
        reason: 'Expected both a username and a birthday date (e.g. "alice, 1998-04-15, UTC-5").',
      });
      continue;
    }

    const rawUsername = parts[0];
    let rawDatePart = parts[1];
    let rawTzPart = parts[2] ?? '';
    let rawNotesPart = parts[3] ?? '';

    // Check if date part has a trailing timezone token e.g. "1998-04-15 UTC-5"
    if (!rawTzPart) {
      const dateTokens = rawDatePart.split(/\s+/);
      if (dateTokens.length >= 2) {
        const maybeTz = parseTimezoneOffset(dateTokens[dateTokens.length - 1]);
        if (maybeTz) {
          extractedTz = extractedTz ?? maybeTz;
          rawDatePart = dateTokens.slice(0, -1).join(' ');
        }
      }
    }

    // Check for Discord mention <@123456789012345678>
    let discordUserId: string | null = null;
    const mentionMatch = rawUsername.match(/^<@!?(\d{15,22})>$/);
    if (mentionMatch) {
      discordUserId = mentionMatch[1];
    }

    const cleanedName = cleanUsername(rawUsername);
    const normalized = normalizeUsername(cleanedName);
    if (!cleanedName || cleanedName.length > 64) {
      invalidRows.push({
        lineNumber,
        raw: line,
        reason: 'Username must be between 1 and 64 characters.',
      });
      continue;
    }

    const parsedDate = parseFlexibleDate(rawDatePart);
    if (!parsedDate) {
      invalidRows.push({
        lineNumber,
        raw: line,
        reason: `Could not parse birthday date "${rawDatePart}".`,
      });
      continue;
    }

    const parsedTz = extractedTz ?? (rawTzPart ? parseTimezoneOffset(rawTzPart) : null);
    if (rawTzPart && !parsedTz) {
      // Treat non-timezone 3rd column as notes
      rawNotesPart = rawNotesPart ? `${rawTzPart} · ${rawNotesPart}` : rawTzPart;
    }

    const status = seenInBatch.has(normalized)
      ? 'duplicate_in_batch'
      : existing.has(normalized)
        ? 'existing_conflict'
        : 'new';
    seenInBatch.add(normalized);

    validRows.push({
      lineNumber,
      raw: line,
      username: cleanedName,
      normalizedUsername: normalized,
      discordUserId,
      birthMonth: parsedDate.month,
      birthDay: parsedDate.day,
      birthYear: parsedDate.year,
      timezoneOffset: parsedTz?.offsetMinutes ?? defaultOffset,
      timezoneLabel: parsedTz?.label ?? defaultTzLabel,
      notes: rawNotesPart || null,
      status,
    });
  }

  return buildCollationSummary(validRows, invalidRows, processedLines);
}

function buildCollationSummary(
  validRows: CollatedRow[],
  invalidRows: InvalidCollatedRow[],
  totalLines: number
): CollationPreview {
  const newCount = validRows.filter((r) => r.status === 'new').length;
  const existingConflictCount = validRows.filter((r) => r.status === 'existing_conflict').length;
  const duplicateInBatchCount = validRows.filter((r) => r.status === 'duplicate_in_batch').length;
  return {
    validRows,
    invalidRows,
    summary: {
      totalLines,
      validCount: validRows.length,
      newCount,
      existingConflictCount,
      duplicateInBatchCount,
      invalidCount: invalidRows.length,
    },
  };
}

export interface LocalTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function getLocalTimeParts(nowUtc: Date, offsetMinutes: number): LocalTimeParts {
  const shifted = new Date(nowUtc.getTime() + offsetMinutes * 60 * 1000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

export interface BirthdayScheduleComputation {
  localYear: number;
  localMonth: number;
  localDay: number;
  localHour: number;
  localTimeFormatted: string;
  daysUntil: number;
  isToday: boolean;
  isUpcoming: boolean;
  nextOccurrenceIso: string;
  turningAge: number | null;
  celebratedOnLeapFallback: boolean;
}

export function computeBirthdaySchedule(
  entry: {
    birthMonth: number;
    birthDay: number;
    birthYear?: number | null;
    timezoneOffset: number;
  },
  upcomingDaysBefore: number,
  nowUtc = new Date()
): BirthdayScheduleComputation {
  const local = getLocalTimeParts(nowUtc, entry.timezoneOffset);
  const todayUtcMid = Date.UTC(local.year, local.month - 1, local.day);

  const getCelebrationDay = (year: number) => {
    if (entry.birthMonth === 2 && entry.birthDay === 29 && !isLeapYear(year)) {
      return { day: 28, leapFallback: true };
    }
    return { day: entry.birthDay, leapFallback: false };
  };

  let targetYear = local.year;
  let celebration = getCelebrationDay(targetYear);
  let targetUtcMid = Date.UTC(targetYear, entry.birthMonth - 1, celebration.day);

  if (targetUtcMid < todayUtcMid) {
    targetYear += 1;
    celebration = getCelebrationDay(targetYear);
    targetUtcMid = Date.UTC(targetYear, entry.birthMonth - 1, celebration.day);
  }

  const daysUntil = Math.round((targetUtcMid - todayUtcMid) / (24 * 60 * 60 * 1000));
  const isToday = daysUntil === 0;
  const isUpcoming = daysUntil > 0 && daysUntil <= upcomingDaysBefore;
  const turningAge = entry.birthYear ? targetYear - entry.birthYear : null;

  const nextOccurrenceIso = `${targetYear}-${String(entry.birthMonth).padStart(2, '0')}-${String(
    celebration.day
  ).padStart(2, '0')}`;

  const localTimeFormatted = `${String(local.hour).padStart(2, '0')}:${String(
    local.minute
  ).padStart(2, '0')}`;

  return {
    localYear: local.year,
    localMonth: local.month,
    localDay: local.day,
    localHour: local.hour,
    localTimeFormatted,
    daysUntil,
    isToday,
    isUpcoming,
    nextOccurrenceIso,
    turningAge,
    celebratedOnLeapFallback: celebration.leapFallback,
  };
}

export function renderNotificationTemplate(
  template: string,
  params: {
    username: string;
    discordUserId?: string | null;
    birthMonth: number;
    birthDay: number;
    birthYear?: number | null;
    daysUntil: number;
    turningAge?: number | null;
    mentionEveryone?: boolean;
  }
): string {
  const mention = params.discordUserId ? `<@${params.discordUserId}>` : `@${params.username}`;
  const dateLabel = formatBirthdayDisplay(params.birthMonth, params.birthDay, null);
  const ageText = params.turningAge ? `${params.turningAge}` : '';

  let rendered = template
    .replace(/\{mention\}/gi, mention)
    .replace(/\{username\}/gi, params.username)
    .replace(/\{date\}/gi, dateLabel)
    .replace(/\{days\}/gi, String(params.daysUntil))
    .replace(/\{age\}/gi, ageText);

  if (params.mentionEveryone && !rendered.includes('@everyone')) {
    rendered = `@everyone ${rendered}`;
  }

  return rendered.trim();
}
