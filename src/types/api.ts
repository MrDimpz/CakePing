export interface SessionUser {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
  role: string;
}

export interface TimezoneOption {
  label: string;
  offsetMinutes: number;
  regionHint: string;
}

export interface GuildConfig {
  id: number;
  ownerUid: string;
  guildId: string;
  guildName: string;
  notificationChannelId: string;
  notificationChannelName: string;
  upcomingChannelId: string | null;
  upcomingChannelName: string | null;
  upcomingDaysBefore: number;
  dayOfHour: number;
  defaultTimezoneOffset: number;
  defaultTimezoneLabel: string;
  dayOfTemplate: string;
  upcomingTemplate: string;
  mentionEveryone: boolean;
  isActive: boolean;
  submissionSlug: string | null;
  submissionEnabled: boolean;
  requireApproval: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BirthdaySchedule {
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

export interface BirthdayEntry {
  id: number;
  guildConfigId: number;
  discordUserId: string | null;
  username: string;
  normalizedUsername: string;
  birthMonth: number;
  birthDay: number;
  birthYear: number | null;
  timezoneOffset: number;
  timezoneLabel: string;
  notes: string | null;
  source: 'dashboard' | 'slash_command' | 'bulk_import' | 'web_form' | 'discord_modal' | string;
  lastNotifiedUpcomingYear: number | null;
  lastNotifiedDayOfYear: number | null;
  createdAt: string;
  updatedAt: string;
  schedule: BirthdaySchedule;
}

export interface GuildScheduleMetrics {
  totalMembers: number;
  todayCount: number;
  upcomingCount: number;
  nextSevenDaysCount: number;
  deliveriesSentCount: number;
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

export interface NotificationDelivery {
  id: number;
  guildConfigId: number;
  birthdayId: number | null;
  username: string;
  notificationType: 'upcoming' | 'day_of' | string;
  channelId: string;
  channelName: string;
  messageContent: string;
  status: 'sent' | 'simulated' | 'failed' | string;
  errorMessage: string | null;
  sentAt: string;
}

export interface NotificationSweepSummary {
  guildConfigId: number;
  guildName: string;
  evaluatedMembers: number;
  dayOfSent: number;
  upcomingSent: number;
  failed: number;
  skippedAlreadySent: number;
  deliveries: Array<{
    username: string;
    type: 'upcoming' | 'day_of';
    channelName: string;
    status: 'sent' | 'simulated' | 'failed';
    message: string;
  }>;
}

export interface SlashCommandSpec {
  command: string;
  subcommand: string;
  syntax: string;
  description: string;
  example: string;
  options: Array<{ name: string; required: boolean; description: string }>;
}

export interface SlashCommandResult {
  ok: boolean;
  subcommand: string;
  title: string;
  reply: string;
  fields?: Array<{ name: string; value: string }>;
  mutated?: boolean;
}

export interface ServiceLogEntry {
  id: number;
  ownerUid: string | null;
  level: 'info' | 'warn' | 'error' | string;
  service: string;
  action: string;
  message: string;
  metadata: string | null;
  durationMs: number | null;
  createdAt: string;
}

export interface DiscordBotInfo {
  configured: boolean;
  connected: boolean;
  botTag: string | null;
}

export interface BirthdaySubmission {
  id: number;
  guildConfigId: number;
  discordUserId: string | null;
  username: string;
  normalizedUsername: string;
  birthMonth: number;
  birthDay: number;
  birthYear: number | null;
  timezoneOffset: number;
  timezoneLabel: string;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected' | string;
  submittedAt: string;
  reviewedAt: string | null;
}

export interface PublicSubmissionMeta {
  guildName: string;
  defaultTimezoneOffset: number;
  defaultTimezoneLabel: string;
  requireApproval: boolean;
  timezones: TimezoneOption[];
}
