import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  role: text('role').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const guildConfigs = pgTable(
  'guild_configs',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    guildId: text('guild_id').notNull(),
    guildName: text('guild_name').notNull(),
    notificationChannelId: text('notification_channel_id').notNull(),
    notificationChannelName: text('notification_channel_name').notNull(),
    upcomingChannelId: text('upcoming_channel_id'),
    upcomingChannelName: text('upcoming_channel_name'),
    upcomingDaysBefore: integer('upcoming_days_before').notNull().default(3),
    dayOfHour: integer('day_of_hour').notNull().default(9),
    defaultTimezoneOffset: integer('default_timezone_offset').notNull().default(0),
    defaultTimezoneLabel: text('default_timezone_label').notNull().default('UTC+00:00'),
    dayOfTemplate: text('day_of_template')
      .notNull()
      .default('Happy Birthday, {mention}! Wishing you a fantastic year ahead!'),
    upcomingTemplate: text('upcoming_template')
      .notNull()
      .default('Upcoming birthday alert: {username} celebrates in {days} day(s) on {date}.'),
    mentionEveryone: boolean('mention_everyone').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    submissionSlug: text('submission_slug'),
    submissionEnabled: boolean('submission_enabled').notNull().default(true),
    requireApproval: boolean('require_approval').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('guild_configs_owner_guild_idx').on(table.ownerUid, table.guildId),
    index('guild_configs_guild_id_idx').on(table.guildId),
    index('guild_configs_submission_slug_idx').on(table.submissionSlug),
  ]
);

export const birthdays = pgTable(
  'birthdays',
  {
    id: serial('id').primaryKey(),
    guildConfigId: integer('guild_config_id')
      .notNull()
      .references(() => guildConfigs.id, { onDelete: 'cascade' }),
    discordUserId: text('discord_user_id'),
    username: text('username').notNull(),
    normalizedUsername: text('normalized_username').notNull(),
    birthMonth: integer('birth_month').notNull(),
    birthDay: integer('birth_day').notNull(),
    birthYear: integer('birth_year'),
    timezoneOffset: integer('timezone_offset').notNull().default(0),
    timezoneLabel: text('timezone_label').notNull().default('UTC+00:00'),
    notes: text('notes'),
    source: text('source').notNull().default('dashboard'),
    lastNotifiedUpcomingYear: integer('last_notified_upcoming_year'),
    lastNotifiedDayOfYear: integer('last_notified_day_of_year'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('birthdays_guild_user_idx').on(table.guildConfigId, table.normalizedUsername),
    index('birthdays_guild_month_day_idx').on(table.guildConfigId, table.birthMonth, table.birthDay),
  ]
);

export const birthdaySubmissions = pgTable(
  'birthday_submissions',
  {
    id: serial('id').primaryKey(),
    guildConfigId: integer('guild_config_id')
      .notNull()
      .references(() => guildConfigs.id, { onDelete: 'cascade' }),
    discordUserId: text('discord_user_id'),
    username: text('username').notNull(),
    normalizedUsername: text('normalized_username').notNull(),
    birthMonth: integer('birth_month').notNull(),
    birthDay: integer('birth_day').notNull(),
    birthYear: integer('birth_year'),
    timezoneOffset: integer('timezone_offset').notNull().default(0),
    timezoneLabel: text('timezone_label').notNull().default('UTC+00:00'),
    notes: text('notes'),
    status: text('status').notNull().default('pending'),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
    reviewedAt: timestamp('reviewed_at'),
  },
  (table) => [
    index('birthday_submissions_guild_status_idx').on(table.guildConfigId, table.status),
  ]
);

export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: serial('id').primaryKey(),
    guildConfigId: integer('guild_config_id')
      .notNull()
      .references(() => guildConfigs.id, { onDelete: 'cascade' }),
    birthdayId: integer('birthday_id').references(() => birthdays.id, {
      onDelete: 'set null',
    }),
    username: text('username').notNull(),
    notificationType: text('notification_type').notNull(),
    channelId: text('channel_id').notNull(),
    channelName: text('channel_name').notNull(),
    messageContent: text('message_content').notNull(),
    status: text('status').notNull(),
    errorMessage: text('error_message'),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
  },
  (table) => [index('notification_deliveries_guild_sent_idx').on(table.guildConfigId, table.sentAt)]
);

export const serviceLogs = pgTable(
  'service_logs',
  {
    id: serial('id').primaryKey(),
    ownerUid: text('owner_uid').references(() => users.uid, { onDelete: 'set null' }),
    level: text('level').notNull(),
    service: text('service').notNull(),
    action: text('action').notNull(),
    message: text('message').notNull(),
    metadata: text('metadata'),
    durationMs: integer('duration_ms'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('service_logs_owner_created_idx').on(table.ownerUid, table.createdAt),
    index('service_logs_level_service_idx').on(table.level, table.service),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  guilds: many(guildConfigs),
  logs: many(serviceLogs),
}));

export const guildConfigsRelations = relations(guildConfigs, ({ one, many }) => ({
  owner: one(users, {
    fields: [guildConfigs.ownerUid],
    references: [users.uid],
  }),
  birthdays: many(birthdays),
  submissions: many(birthdaySubmissions),
  deliveries: many(notificationDeliveries),
}));

export const birthdaysRelations = relations(birthdays, ({ one, many }) => ({
  guildConfig: one(guildConfigs, {
    fields: [birthdays.guildConfigId],
    references: [guildConfigs.id],
  }),
  deliveries: many(notificationDeliveries),
}));

export const birthdaySubmissionsRelations = relations(birthdaySubmissions, ({ one }) => ({
  guildConfig: one(guildConfigs, {
    fields: [birthdaySubmissions.guildConfigId],
    references: [guildConfigs.id],
  }),
}));

export const notificationDeliveriesRelations = relations(notificationDeliveries, ({ one }) => ({
  guildConfig: one(guildConfigs, {
    fields: [notificationDeliveries.guildConfigId],
    references: [guildConfigs.id],
  }),
  birthday: one(birthdays, {
    fields: [notificationDeliveries.birthdayId],
    references: [birthdays.id],
  }),
}));

export type UserRecord = typeof users.$inferSelect;
export type GuildConfigRecord = typeof guildConfigs.$inferSelect;
export type BirthdayRecord = typeof birthdays.$inferSelect;
export type BirthdaySubmissionRecord = typeof birthdaySubmissions.$inferSelect;
export type NotificationDeliveryRecord = typeof notificationDeliveries.$inferSelect;
export type ServiceLogRecord = typeof serviceLogs.$inferSelect;
