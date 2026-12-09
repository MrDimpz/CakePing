import { and, asc, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  birthdays,
  guildConfigs,
  notificationDeliveries,
  serviceLogs,
  type BirthdayRecord,
  type GuildConfigRecord,
  type NotificationDeliveryRecord,
  type ServiceLogRecord,
} from './schema.ts';
import { cacheService } from '../services/cache.ts';
import {
  cleanUsername,
  formatTimezoneOffset,
  normalizeUsername,
  type CollatedRow,
} from '../services/birthdayEngine.ts';
import { logger } from '../services/logger.ts';

const CACHE_TTL_SECONDS = 120;

const guildListCacheKey = (ownerUid: string) => `guilds:owner:${ownerUid}`;
const birthdaysCacheKey = (guildConfigId: number) => `guild:${guildConfigId}:birthdays`;
const guildConfigCacheKey = (guildConfigId: number) => `guild:${guildConfigId}:config`;

export interface CreateGuildInput {
  ownerUid: string;
  guildId: string;
  guildName: string;
  notificationChannelId: string;
  notificationChannelName: string;
  upcomingChannelId?: string | null;
  upcomingChannelName?: string | null;
  upcomingDaysBefore?: number;
  dayOfHour?: number;
  defaultTimezoneOffset?: number;
  dayOfTemplate?: string;
  upcomingTemplate?: string;
  mentionEveryone?: boolean;
  isActive?: boolean;
}

export interface UpdateGuildInput {
  guildName?: string;
  notificationChannelId?: string;
  notificationChannelName?: string;
  upcomingChannelId?: string | null;
  upcomingChannelName?: string | null;
  upcomingDaysBefore?: number;
  dayOfHour?: number;
  defaultTimezoneOffset?: number;
  dayOfTemplate?: string;
  upcomingTemplate?: string;
  mentionEveryone?: boolean;
  isActive?: boolean;
}

export interface UpsertBirthdayInput {
  guildConfigId: number;
  username: string;
  discordUserId?: string | null;
  birthMonth: number;
  birthDay: number;
  birthYear?: number | null;
  timezoneOffset: number;
  notes?: string | null;
  source?: 'dashboard' | 'slash_command' | 'bulk_import';
}

export async function invalidateGuildCaches(ownerUid: string, guildConfigId?: number): Promise<void> {
  await cacheService.del(guildListCacheKey(ownerUid));
  if (guildConfigId !== undefined) {
    await cacheService.delByPrefix(`guild:${guildConfigId}:`);
  }
}

export async function listGuildsForOwner(ownerUid: string): Promise<GuildConfigRecord[]> {
  try {
    return await cacheService.getOrSet(guildListCacheKey(ownerUid), CACHE_TTL_SECONDS, async () => {
      return await db
        .select()
        .from(guildConfigs)
        .where(eq(guildConfigs.ownerUid, ownerUid))
        .orderBy(asc(guildConfigs.id));
    });
  } catch (error) {
    await logger.error('database', 'list_guilds_failed', 'Failed to list guild configurations', {
      ownerUid,
      metadata: { error },
    });
    throw new Error('Unable to load Discord servers.', { cause: error });
  }
}

export async function getGuildForOwner(
  ownerUid: string,
  guildConfigId: number
): Promise<GuildConfigRecord | null> {
  try {
    const cached = await cacheService.get<GuildConfigRecord>(guildConfigCacheKey(guildConfigId));
    if (cached && cached.ownerUid === ownerUid) {
      return cached;
    }

    const rows = await db
      .select()
      .from(guildConfigs)
      .where(and(eq(guildConfigs.id, guildConfigId), eq(guildConfigs.ownerUid, ownerUid)))
      .limit(1);

    const record = rows[0] ?? null;
    if (record) {
      await cacheService.set(guildConfigCacheKey(guildConfigId), record, CACHE_TTL_SECONDS);
    }
    return record;
  } catch (error) {
    await logger.error('database', 'get_guild_failed', 'Failed to fetch guild configuration', {
      ownerUid,
      metadata: { guildConfigId, error },
    });
    throw new Error('Unable to load server configuration.', { cause: error });
  }
}

export async function findGuildByDiscordId(discordGuildId: string): Promise<GuildConfigRecord | null> {
  try {
    const rows = await db
      .select()
      .from(guildConfigs)
      .where(eq(guildConfigs.guildId, discordGuildId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    await logger.error('database', 'find_guild_by_discord_id_failed', 'Guild lookup failed', {
      metadata: { discordGuildId, error },
    });
    throw new Error('Unable to resolve Discord guild.', { cause: error });
  }
}

export async function listActiveGuilds(): Promise<GuildConfigRecord[]> {
  try {
    return await db.select().from(guildConfigs).where(eq(guildConfigs.isActive, true));
  } catch (error) {
    await logger.error('database', 'list_active_guilds_failed', 'Active guild scan failed', {
      metadata: { error },
    });
    throw new Error('Unable to load active servers.', { cause: error });
  }
}

export async function createGuildConfig(input: CreateGuildInput): Promise<GuildConfigRecord> {
  try {
    const offset = input.defaultTimezoneOffset ?? 0;
    const rows = await db
      .insert(guildConfigs)
      .values({
        ownerUid: input.ownerUid,
        guildId: input.guildId.trim(),
        guildName: input.guildName.trim(),
        notificationChannelId: input.notificationChannelId.trim(),
        notificationChannelName: input.notificationChannelName.trim().startsWith('#')
          ? input.notificationChannelName.trim()
          : `#${input.notificationChannelName.trim()}`,
        upcomingChannelId: input.upcomingChannelId?.trim() || null,
        upcomingChannelName: input.upcomingChannelName?.trim() || null,
        upcomingDaysBefore: input.upcomingDaysBefore ?? 3,
        dayOfHour: input.dayOfHour ?? 9,
        defaultTimezoneOffset: offset,
        defaultTimezoneLabel: formatTimezoneOffset(offset),
        dayOfTemplate:
          input.dayOfTemplate?.trim() ||
          'Happy Birthday, {mention}! Wishing you a fantastic year ahead!',
        upcomingTemplate:
          input.upcomingTemplate?.trim() ||
          'Upcoming birthday alert: {username} celebrates in {days} day(s) on {date}.',
        mentionEveryone: input.mentionEveryone ?? false,
        isActive: input.isActive ?? true,
      })
      .returning();

    const created = rows[0];
    await invalidateGuildCaches(input.ownerUid, created.id);
    return created;
  } catch (error) {
    await logger.error('database', 'create_guild_failed', 'Failed to create guild configuration', {
      ownerUid: input.ownerUid,
      metadata: { guildId: input.guildId, error },
    });
    throw new Error('Unable to create Discord server configuration. Check if this Server ID already exists.', {
      cause: error,
    });
  }
}

export async function updateGuildConfig(
  ownerUid: string,
  guildConfigId: number,
  input: UpdateGuildInput
): Promise<GuildConfigRecord | null> {
  try {
    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (input.guildName !== undefined) updatePayload.guildName = input.guildName.trim();
    if (input.notificationChannelId !== undefined) {
      updatePayload.notificationChannelId = input.notificationChannelId.trim();
    }
    if (input.notificationChannelName !== undefined) {
      const name = input.notificationChannelName.trim();
      updatePayload.notificationChannelName = name.startsWith('#') ? name : `#${name}`;
    }
    if (input.upcomingChannelId !== undefined) {
      updatePayload.upcomingChannelId = input.upcomingChannelId ? input.upcomingChannelId.trim() : null;
    }
    if (input.upcomingChannelName !== undefined) {
      const name = input.upcomingChannelName?.trim();
      updatePayload.upcomingChannelName = name ? (name.startsWith('#') ? name : `#${name}`) : null;
    }
    if (input.upcomingDaysBefore !== undefined) {
      updatePayload.upcomingDaysBefore = input.upcomingDaysBefore;
    }
    if (input.dayOfHour !== undefined) updatePayload.dayOfHour = input.dayOfHour;
    if (input.defaultTimezoneOffset !== undefined) {
      updatePayload.defaultTimezoneOffset = input.defaultTimezoneOffset;
      updatePayload.defaultTimezoneLabel = formatTimezoneOffset(input.defaultTimezoneOffset);
    }
    if (input.dayOfTemplate !== undefined) updatePayload.dayOfTemplate = input.dayOfTemplate.trim();
    if (input.upcomingTemplate !== undefined) {
      updatePayload.upcomingTemplate = input.upcomingTemplate.trim();
    }
    if (input.mentionEveryone !== undefined) updatePayload.mentionEveryone = input.mentionEveryone;
    if (input.isActive !== undefined) updatePayload.isActive = input.isActive;

    const rows = await db
      .update(guildConfigs)
      .set(updatePayload)
      .where(and(eq(guildConfigs.id, guildConfigId), eq(guildConfigs.ownerUid, ownerUid)))
      .returning();

    const updated = rows[0] ?? null;
    if (updated) {
      await invalidateGuildCaches(ownerUid, guildConfigId);
    }
    return updated;
  } catch (error) {
    await logger.error('database', 'update_guild_failed', 'Failed to update guild configuration', {
      ownerUid,
      metadata: { guildConfigId, error },
    });
    throw new Error('Unable to update server configuration.', { cause: error });
  }
}

export async function deleteGuildConfig(ownerUid: string, guildConfigId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(guildConfigs)
      .where(and(eq(guildConfigs.id, guildConfigId), eq(guildConfigs.ownerUid, ownerUid)))
      .returning({ id: guildConfigs.id });

    if (deleted.length > 0) {
      await invalidateGuildCaches(ownerUid, guildConfigId);
      return true;
    }
    return false;
  } catch (error) {
    await logger.error('database', 'delete_guild_failed', 'Failed to delete guild configuration', {
      ownerUid,
      metadata: { guildConfigId, error },
    });
    throw new Error('Unable to delete server configuration.', { cause: error });
  }
}

export async function ensureStarterGuildForOwner(ownerUid: string): Promise<GuildConfigRecord[]> {
  const existing = await listGuildsForOwner(ownerUid);
  if (existing.length > 0) {
    return existing;
  }

  const starterGuild = await createGuildConfig({
    ownerUid,
    guildId: '120488291047281920',
    guildName: 'Community HQ',
    notificationChannelId: '120488291047281924',
    notificationChannelName: '#birthdays',
    upcomingDaysBefore: 3,
    dayOfHour: 9,
    defaultTimezoneOffset: -480,
  });

  // Seed a realistic initial cohort spanning global time zones, including today & upcoming
  const now = new Date();
  const addDays = (d: number) => {
    const dt = new Date(now.getTime() + d * 24 * 60 * 60 * 1000);
    return { month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
  };

  const today = addDays(0);
  const inTwoDays = addDays(2);
  const inFiveDays = addDays(5);
  const inTwelveDays = addDays(12);
  const inTwentyNineDays = addDays(29);

  const starterEntries: UpsertBirthdayInput[] = [
    {
      guildConfigId: starterGuild.id,
      username: 'maya_chen',
      discordUserId: '892341098234109821',
      birthMonth: today.month,
      birthDay: today.day,
      birthYear: 1996,
      timezoneOffset: -480,
      notes: 'Core moderator · Design channel',
      source: 'bulk_import',
    },
    {
      guildConfigId: starterGuild.id,
      username: 'devon_brooks',
      discordUserId: '892341098234109822',
      birthMonth: inTwoDays.month,
      birthDay: inTwoDays.day,
      birthYear: 1994,
      timezoneOffset: -300,
      notes: 'Weekend event organizer',
      source: 'slash_command',
    },
    {
      guildConfigId: starterGuild.id,
      username: 'priya_nair',
      discordUserId: '892341098234109823',
      birthMonth: inFiveDays.month,
      birthDay: inFiveDays.day,
      birthYear: 1998,
      timezoneOffset: 330,
      notes: 'APAC community lead',
      source: 'bulk_import',
    },
    {
      guildConfigId: starterGuild.id,
      username: 'lukas_weber',
      discordUserId: '892341098234109824',
      birthMonth: inTwelveDays.month,
      birthDay: inTwelveDays.day,
      birthYear: 1991,
      timezoneOffset: 60,
      notes: 'EU timezone host',
      source: 'dashboard',
    },
    {
      guildConfigId: starterGuild.id,
      username: 'kenji_sato',
      discordUserId: '892341098234109825',
      birthMonth: inTwentyNineDays.month,
      birthDay: inTwentyNineDays.day,
      birthYear: null,
      timezoneOffset: 540,
      notes: 'Prefers year hidden',
      source: 'slash_command',
    },
  ];

  for (const entry of starterEntries) {
    await upsertBirthday(ownerUid, entry);
  }

  return [starterGuild];
}

export async function listBirthdaysForGuild(guildConfigId: number): Promise<BirthdayRecord[]> {
  try {
    return await cacheService.getOrSet(
      birthdaysCacheKey(guildConfigId),
      CACHE_TTL_SECONDS,
      async () => {
        return await db
          .select()
          .from(birthdays)
          .where(eq(birthdays.guildConfigId, guildConfigId))
          .orderBy(asc(birthdays.birthMonth), asc(birthdays.birthDay), asc(birthdays.username));
      }
    );
  } catch (error) {
    await logger.error('database', 'list_birthdays_failed', 'Failed to query guild birthdays', {
      metadata: { guildConfigId, error },
    });
    throw new Error('Unable to load birthday schedule.', { cause: error });
  }
}

export async function upsertBirthday(
  ownerUid: string,
  input: UpsertBirthdayInput
): Promise<BirthdayRecord> {
  try {
    const cleaned = cleanUsername(input.username);
    const normalized = normalizeUsername(cleaned);
    const tzLabel = formatTimezoneOffset(input.timezoneOffset);

    const rows = await db
      .insert(birthdays)
      .values({
        guildConfigId: input.guildConfigId,
        discordUserId: input.discordUserId?.trim() || null,
        username: cleaned,
        normalizedUsername: normalized,
        birthMonth: input.birthMonth,
        birthDay: input.birthDay,
        birthYear: input.birthYear ?? null,
        timezoneOffset: input.timezoneOffset,
        timezoneLabel: tzLabel,
        notes: input.notes?.trim() || null,
        source: input.source ?? 'dashboard',
      })
      .onConflictDoUpdate({
        target: [birthdays.guildConfigId, birthdays.normalizedUsername],
        set: {
          username: cleaned,
          discordUserId: input.discordUserId?.trim() || null,
          birthMonth: input.birthMonth,
          birthDay: input.birthDay,
          birthYear: input.birthYear ?? null,
          timezoneOffset: input.timezoneOffset,
          timezoneLabel: tzLabel,
          notes: input.notes?.trim() || null,
          source: input.source ?? 'dashboard',
          updatedAt: new Date(),
        },
      })
      .returning();

    await invalidateGuildCaches(ownerUid, input.guildConfigId);
    return rows[0];
  } catch (error) {
    await logger.error('database', 'upsert_birthday_failed', 'Failed to save birthday entry', {
      ownerUid,
      metadata: { guildConfigId: input.guildConfigId, username: input.username, error },
    });
    throw new Error('Unable to save birthday entry.', { cause: error });
  }
}

export async function updateBirthdayById(
  ownerUid: string,
  guildConfigId: number,
  birthdayId: number,
  patch: Partial<Omit<UpsertBirthdayInput, 'guildConfigId'>>
): Promise<BirthdayRecord | null> {
  try {
    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };
    if (patch.username !== undefined) {
      const cleaned = cleanUsername(patch.username);
      updatePayload.username = cleaned;
      updatePayload.normalizedUsername = normalizeUsername(cleaned);
    }
    if (patch.discordUserId !== undefined) {
      updatePayload.discordUserId = patch.discordUserId?.trim() || null;
    }
    if (patch.birthMonth !== undefined) updatePayload.birthMonth = patch.birthMonth;
    if (patch.birthDay !== undefined) updatePayload.birthDay = patch.birthDay;
    if (patch.birthYear !== undefined) updatePayload.birthYear = patch.birthYear ?? null;
    if (patch.timezoneOffset !== undefined) {
      updatePayload.timezoneOffset = patch.timezoneOffset;
      updatePayload.timezoneLabel = formatTimezoneOffset(patch.timezoneOffset);
    }
    if (patch.notes !== undefined) updatePayload.notes = patch.notes?.trim() || null;

    const rows = await db
      .update(birthdays)
      .set(updatePayload)
      .where(and(eq(birthdays.id, birthdayId), eq(birthdays.guildConfigId, guildConfigId)))
      .returning();

    const updated = rows[0] ?? null;
    if (updated) {
      await invalidateGuildCaches(ownerUid, guildConfigId);
    }
    return updated;
  } catch (error) {
    await logger.error('database', 'update_birthday_failed', 'Failed to update birthday entry', {
      ownerUid,
      metadata: { guildConfigId, birthdayId, error },
    });
    throw new Error('Unable to update birthday entry.', { cause: error });
  }
}

export async function deleteBirthdayById(
  ownerUid: string,
  guildConfigId: number,
  birthdayId: number
): Promise<boolean> {
  try {
    const rows = await db
      .delete(birthdays)
      .where(and(eq(birthdays.id, birthdayId), eq(birthdays.guildConfigId, guildConfigId)))
      .returning({ id: birthdays.id });

    if (rows.length > 0) {
      await invalidateGuildCaches(ownerUid, guildConfigId);
      return true;
    }
    return false;
  } catch (error) {
    await logger.error('database', 'delete_birthday_failed', 'Failed to delete birthday entry', {
      ownerUid,
      metadata: { guildConfigId, birthdayId, error },
    });
    throw new Error('Unable to delete birthday entry.', { cause: error });
  }
}

export async function deleteBirthdayByUsername(
  ownerUid: string,
  guildConfigId: number,
  username: string
): Promise<boolean> {
  try {
    const normalized = normalizeUsername(username);
    const rows = await db
      .delete(birthdays)
      .where(
        and(eq(birthdays.guildConfigId, guildConfigId), eq(birthdays.normalizedUsername, normalized))
      )
      .returning({ id: birthdays.id });

    if (rows.length > 0) {
      await invalidateGuildCaches(ownerUid, guildConfigId);
      return true;
    }
    return false;
  } catch (error) {
    await logger.error(
      'database',
      'delete_birthday_by_username_failed',
      'Failed to remove birthday by username',
      {
        ownerUid,
        metadata: { guildConfigId, username, error },
      }
    );
    throw new Error('Unable to remove member birthday.', { cause: error });
  }
}

export async function bulkCollateBirthdays(
  ownerUid: string,
  guildConfigId: number,
  rowsToImport: CollatedRow[],
  conflictStrategy: 'skip' | 'overwrite'
): Promise<{ inserted: number; updated: number; skipped: number }> {
  try {
    // Deduplicate within the incoming batch (last entry wins if overwrite, first if skip)
    const dedupedMap = new Map<string, CollatedRow>();
    for (const row of rowsToImport) {
      if (!dedupedMap.has(row.normalizedUsername) || conflictStrategy === 'overwrite') {
        dedupedMap.set(row.normalizedUsername, row);
      }
    }

    const existingRows = await listBirthdaysForGuild(guildConfigId);
    const existingSet = new Set(existingRows.map((b) => b.normalizedUsername));

    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    for (const row of dedupedMap.values()) {
      const alreadyExists = existingSet.has(row.normalizedUsername);
      if (alreadyExists && conflictStrategy === 'skip') {
        skipped += 1;
        continue;
      }

      await db
        .insert(birthdays)
        .values({
          guildConfigId,
          discordUserId: row.discordUserId ?? null,
          username: row.username,
          normalizedUsername: row.normalizedUsername,
          birthMonth: row.birthMonth,
          birthDay: row.birthDay,
          birthYear: row.birthYear,
          timezoneOffset: row.timezoneOffset,
          timezoneLabel: row.timezoneLabel,
          notes: row.notes ?? null,
          source: 'bulk_import',
        })
        .onConflictDoUpdate({
          target: [birthdays.guildConfigId, birthdays.normalizedUsername],
          set: {
            username: row.username,
            discordUserId: row.discordUserId ?? null,
            birthMonth: row.birthMonth,
            birthDay: row.birthDay,
            birthYear: row.birthYear,
            timezoneOffset: row.timezoneOffset,
            timezoneLabel: row.timezoneLabel,
            notes: row.notes ?? null,
            source: 'bulk_import',
            updatedAt: new Date(),
          },
        });

      if (alreadyExists) {
        updated += 1;
      } else {
        inserted += 1;
        existingSet.add(row.normalizedUsername);
      }
    }

    await invalidateGuildCaches(ownerUid, guildConfigId);
    return { inserted, updated, skipped };
  } catch (error) {
    await logger.error('import', 'bulk_collate_failed', 'Failed to commit bulk birthday import', {
      ownerUid,
      metadata: { guildConfigId, count: rowsToImport.length, error },
    });
    throw new Error('Unable to save collated birthday batch.', { cause: error });
  }
}

export async function markBirthdayNotified(
  ownerUid: string,
  guildConfigId: number,
  birthdayId: number,
  notificationType: 'upcoming' | 'day_of',
  year: number
): Promise<void> {
  try {
    const patch =
      notificationType === 'day_of'
        ? { lastNotifiedDayOfYear: year, updatedAt: new Date() }
        : { lastNotifiedUpcomingYear: year, updatedAt: new Date() };

    await db
      .update(birthdays)
      .set(patch)
      .where(and(eq(birthdays.id, birthdayId), eq(birthdays.guildConfigId, guildConfigId)));

    await invalidateGuildCaches(ownerUid, guildConfigId);
  } catch (error) {
    await logger.error('database', 'mark_notified_failed', 'Failed to mark birthday notified', {
      ownerUid,
      metadata: { guildConfigId, birthdayId, notificationType, error },
    });
    throw new Error('Unable to update notification tracking state.', { cause: error });
  }
}

export async function recordNotificationDelivery(input: {
  guildConfigId: number;
  birthdayId?: number | null;
  username: string;
  notificationType: 'upcoming' | 'day_of';
  channelId: string;
  channelName: string;
  messageContent: string;
  status: 'sent' | 'simulated' | 'failed';
  errorMessage?: string | null;
}): Promise<NotificationDeliveryRecord> {
  try {
    const rows = await db
      .insert(notificationDeliveries)
      .values({
        guildConfigId: input.guildConfigId,
        birthdayId: input.birthdayId ?? null,
        username: input.username,
        notificationType: input.notificationType,
        channelId: input.channelId,
        channelName: input.channelName,
        messageContent: input.messageContent,
        status: input.status,
        errorMessage: input.errorMessage ?? null,
      })
      .returning();

    return rows[0];
  } catch (error) {
    await logger.error('database', 'record_delivery_failed', 'Failed to log notification delivery', {
      metadata: { guildConfigId: input.guildConfigId, username: input.username, error },
    });
    throw new Error('Unable to record notification delivery.', { cause: error });
  }
}

export async function listDeliveriesForGuild(
  guildConfigId: number,
  limit = 50
): Promise<NotificationDeliveryRecord[]> {
  try {
    return await db
      .select()
      .from(notificationDeliveries)
      .where(eq(notificationDeliveries.guildConfigId, guildConfigId))
      .orderBy(desc(notificationDeliveries.sentAt))
      .limit(Math.min(200, Math.max(1, limit)));
  } catch (error) {
    await logger.error('database', 'list_deliveries_failed', 'Failed to fetch notification deliveries', {
      metadata: { guildConfigId, error },
    });
    throw new Error('Unable to load notification history.', { cause: error });
  }
}

export async function listServiceLogsForOwner(
  ownerUid: string,
  filters: {
    level?: string;
    service?: string;
    search?: string;
    limit?: number;
  } = {}
): Promise<ServiceLogRecord[]> {
  try {
    const conditions = [or(eq(serviceLogs.ownerUid, ownerUid), eq(serviceLogs.service, 'scheduler'))];

    if (filters.level && ['info', 'warn', 'error'].includes(filters.level)) {
      conditions.push(eq(serviceLogs.level, filters.level));
    }
    if (filters.service && filters.service !== 'all') {
      conditions.push(eq(serviceLogs.service, filters.service));
    }
    if (filters.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(or(ilike(serviceLogs.message, pattern), ilike(serviceLogs.action, pattern)));
    }

    return await db
      .select()
      .from(serviceLogs)
      .where(and(...conditions))
      .orderBy(desc(serviceLogs.createdAt))
      .limit(Math.min(200, Math.max(1, filters.limit ?? 100)));
  } catch (error) {
    console.error('Database query failed in listServiceLogsForOwner:', error);
    throw new Error('Unable to load service logs.', { cause: error });
  }
}
