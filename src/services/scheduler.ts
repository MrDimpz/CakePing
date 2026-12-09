import type { GuildConfigRecord } from '../db/schema.ts';
import {
  listActiveGuilds,
  listBirthdaysForGuild,
  markBirthdayNotified,
  recordNotificationDelivery,
} from '../db/repository.ts';
import {
  computeBirthdaySchedule,
  renderNotificationTemplate,
} from './birthdayEngine.ts';
import { sendDiscordChannelMessage } from './discordBot.ts';
import { logger } from './logger.ts';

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

export async function runNotificationSweepForGuild(
  guild: GuildConfigRecord,
  options: {
    force?: boolean;
    nowUtc?: Date;
  } = {}
): Promise<NotificationSweepSummary> {
  const startMs = Date.now();
  const nowUtc = options.nowUtc ?? new Date();
  const force = options.force ?? false;

  const entries = await listBirthdaysForGuild(guild.id);
  const summary: NotificationSweepSummary = {
    guildConfigId: guild.id,
    guildName: guild.guildName,
    evaluatedMembers: entries.length,
    dayOfSent: 0,
    upcomingSent: 0,
    failed: 0,
    skippedAlreadySent: 0,
    deliveries: [],
  };

  for (const entry of entries) {
    const schedule = computeBirthdaySchedule(
      {
        birthMonth: entry.birthMonth,
        birthDay: entry.birthDay,
        birthYear: entry.birthYear,
        timezoneOffset: entry.timezoneOffset,
      },
      guild.upcomingDaysBefore,
      nowUtc
    );

    const localYear = schedule.localYear;

    // 1. Day-of birthday notification (respecting member's local hour or forced sweep)
    if (schedule.isToday) {
      const hourReached = force || schedule.localHour >= guild.dayOfHour;
      const alreadySent = !force && entry.lastNotifiedDayOfYear === localYear;

      if (alreadySent) {
        summary.skippedAlreadySent += 1;
      } else if (hourReached) {
        const message = renderNotificationTemplate(guild.dayOfTemplate, {
          username: entry.username,
          discordUserId: entry.discordUserId,
          birthMonth: entry.birthMonth,
          birthDay: entry.birthDay,
          birthYear: entry.birthYear,
          daysUntil: 0,
          turningAge: schedule.turningAge,
          mentionEveryone: guild.mentionEveryone,
        });

        const dispatch = await sendDiscordChannelMessage({
          channelId: guild.notificationChannelId,
          title: `Happy Birthday, ${entry.username}!`,
          description: message,
          notificationType: 'day_of',
        });

        await recordNotificationDelivery({
          guildConfigId: guild.id,
          birthdayId: entry.id,
          username: entry.username,
          notificationType: 'day_of',
          channelId: guild.notificationChannelId,
          channelName: guild.notificationChannelName,
          messageContent: message,
          status: dispatch.status,
          errorMessage: dispatch.errorMessage ?? null,
        });

        if (dispatch.status === 'failed') {
          summary.failed += 1;
        } else {
          summary.dayOfSent += 1;
          await markBirthdayNotified(guild.ownerUid, guild.id, entry.id, 'day_of', localYear);
        }

        summary.deliveries.push({
          username: entry.username,
          type: 'day_of',
          channelName: guild.notificationChannelName,
          status: dispatch.status,
          message,
        });
      }
      continue;
    }

    // 2. Upcoming birthday reminder
    if (schedule.isUpcoming) {
      const alreadySent = !force && entry.lastNotifiedUpcomingYear === localYear;
      if (alreadySent) {
        summary.skippedAlreadySent += 1;
        continue;
      }

      const targetChannelId = guild.upcomingChannelId || guild.notificationChannelId;
      const targetChannelName = guild.upcomingChannelName || guild.notificationChannelName;

      const message = renderNotificationTemplate(guild.upcomingTemplate, {
        username: entry.username,
        discordUserId: entry.discordUserId,
        birthMonth: entry.birthMonth,
        birthDay: entry.birthDay,
        birthYear: entry.birthYear,
        daysUntil: schedule.daysUntil,
        turningAge: schedule.turningAge,
        mentionEveryone: false,
      });

      const dispatch = await sendDiscordChannelMessage({
        channelId: targetChannelId,
        title: `Upcoming Birthday: ${entry.username}`,
        description: message,
        notificationType: 'upcoming',
      });

      await recordNotificationDelivery({
        guildConfigId: guild.id,
        birthdayId: entry.id,
        username: entry.username,
        notificationType: 'upcoming',
        channelId: targetChannelId,
        channelName: targetChannelName,
        messageContent: message,
        status: dispatch.status,
        errorMessage: dispatch.errorMessage ?? null,
      });

      if (dispatch.status === 'failed') {
        summary.failed += 1;
      } else {
        summary.upcomingSent += 1;
        await markBirthdayNotified(guild.ownerUid, guild.id, entry.id, 'upcoming', localYear);
      }

      summary.deliveries.push({
        username: entry.username,
        type: 'upcoming',
        channelName: targetChannelName,
        status: dispatch.status,
        message,
      });
    }
  }

  await logger.info(
    'scheduler',
    force ? 'manual_notification_sweep' : 'scheduled_notification_sweep',
    `Evaluated ${summary.evaluatedMembers} member(s) in ${guild.guildName}: ${summary.dayOfSent} day-of, ${summary.upcomingSent} upcoming`,
    {
      ownerUid: guild.ownerUid,
      durationMs: Date.now() - startMs,
      metadata: {
        guildConfigId: guild.id,
        dayOfSent: summary.dayOfSent,
        upcomingSent: summary.upcomingSent,
        failed: summary.failed,
        skippedAlreadySent: summary.skippedAlreadySent,
      },
    }
  );

  return summary;
}

let sweepIntervalHandle: ReturnType<typeof setInterval> | null = null;

export function startNotificationScheduler(): void {
  if (sweepIntervalHandle || process.env.NODE_ENV === 'test') {
    return;
  }

  // Run every 60 minutes to check timezone-local birthday windows across active guilds.
  // Never runs an eager DB probe on module load; first sweep waits one interval.
  sweepIntervalHandle = setInterval(async () => {
    try {
      const guilds = await listActiveGuilds();
      for (const guild of guilds) {
        await runNotificationSweepForGuild(guild, { force: false });
      }
    } catch (error) {
      await logger.error('scheduler', 'global_sweep_failed', 'Hourly birthday sweep failed', {
        metadata: { error },
      });
    }
  }, 60 * 60 * 1000);
}

export function stopNotificationScheduler(): void {
  if (sweepIntervalHandle) {
    clearInterval(sweepIntervalHandle);
    sweepIntervalHandle = null;
  }
}
