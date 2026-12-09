import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  ModalBuilder,
  REST,
  Routes,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
  type TextBasedChannel,
} from 'discord.js';
import type { GuildConfigRecord } from '../db/schema.ts';
import {
  bulkCollateBirthdays,
  deleteBirthdayByUsername,
  findGuildByDiscordId,
  listBirthdaysForGuild,
  updateGuildConfig,
  upsertBirthday,
} from '../db/repository.ts';
import {
  computeBirthdaySchedule,
  formatBirthdayDisplay,
  formatTimezoneOffset,
  parseBirthdayBatch,
  parseFlexibleDate,
  parseTimezoneOffset,
} from './birthdayEngine.ts';
import { runNotificationSweepForGuild } from './scheduler.ts';
import { logger } from './logger.ts';

export interface SlashCommandSpec {
  command: string;
  subcommand: string;
  syntax: string;
  description: string;
  example: string;
  options: Array<{ name: string; required: boolean; description: string }>;
}

export const SLASH_COMMAND_SPECS: SlashCommandSpec[] = [
  {
    command: '/birthday',
    subcommand: 'set',
    syntax: '/birthday set user:<username> date:<YYYY-MM-DD|MM-DD> [timezone:<UTC±HH:MM>] [notes:<text>]',
    description: 'Register or update a server member birthday with optional UTC timezone offset.',
    example: '/birthday set user:elena_r date:1997-08-19 timezone:UTC+02:00 notes:Design lead',
    options: [
      { name: 'user', required: true, description: 'Discord username or @mention' },
      { name: 'date', required: true, description: 'Date in YYYY-MM-DD, MM-DD, or "Nov 28" format' },
      { name: 'timezone', required: false, description: 'UTC offset (e.g. UTC-05:00, UTC+09:00, EST, IST)' },
      { name: 'notes', required: false, description: 'Optional note or team role' },
    ],
  },
  {
    command: '/birthday',
    subcommand: 'upcoming',
    syntax: '/birthday upcoming [days:<1-90>]',
    description: 'List members celebrating birthdays within the upcoming window across their local timezones.',
    example: '/birthday upcoming days:14',
    options: [
      { name: 'days', required: false, description: 'Lookahead window in days (defaults to server setting)' },
    ],
  },
  {
    command: '/birthday',
    subcommand: 'list',
    syntax: '/birthday list',
    description: 'Display all scheduled birthdays in this server ordered chronologically.',
    example: '/birthday list',
    options: [],
  },
  {
    command: '/birthday',
    subcommand: 'remove',
    syntax: '/birthday remove user:<username>',
    description: 'Remove a member birthday from the server schedule.',
    example: '/birthday remove user:elena_r',
    options: [{ name: 'user', required: true, description: 'Discord username to remove' }],
  },
  {
    command: '/birthday',
    subcommand: 'channel',
    syntax: '/birthday channel name:<#channel> [channel_id:<snowflake>] [upcoming_days:<1-30>] [hour:<0-23>]',
    description: 'Configure the notification channel, advance warning window, and local celebration hour.',
    example: '/birthday channel name:#celebrations upcoming_days:3 hour:9',
    options: [
      { name: 'name', required: true, description: 'Channel name (e.g. #birthdays)' },
      { name: 'channel_id', required: false, description: 'Discord channel snowflake ID' },
      { name: 'upcoming_days', required: false, description: 'Days before birthday for upcoming alert' },
      { name: 'hour', required: false, description: 'Local hour (0-23) to post day-of celebration' },
    ],
  },
  {
    command: '/birthday',
    subcommand: 'import',
    syntax: '/birthday import entries:"alice: 04-15 UTC-5; bob: Nov 28 UTC+1"',
    description: 'Collate multiple existing usernames and dates directly from a slash command.',
    example: '/birthday import entries:"sara: 1995-07-12 UTC-5; tomas: Oct 4 UTC+1"',
    options: [
      { name: 'entries', required: true, description: 'Semicolon- or newline-separated member birthday list' },
    ],
  },
  {
    command: '/birthday',
    subcommand: 'check',
    syntax: '/birthday check',
    description: 'Run an immediate timezone-aware check for day-of and upcoming birthday alerts.',
    example: '/birthday check',
    options: [],
  },
  {
    command: '/birthday',
    subcommand: 'panel',
    syntax: '/birthday panel',
    description: 'Post a pinned-ready Discord card with an "Add / Update My Birthday" button and popup form.',
    example: '/birthday panel',
    options: [],
  },
];

export const DISCORD_BUTTON_OPEN_MODAL = 'cakeping:open_birthday_modal';
export const DISCORD_BUTTON_REMOVE_SELF = 'cakeping:remove_my_birthday';
export const DISCORD_MODAL_SUBMIT_ID = 'cakeping:birthday_modal_submit';

export interface ParsedSlashInvocation {
  subcommand: string;
  args: Record<string, string>;
}

/**
 * Parses a slash command string entered in the admin console or Discord text invocation.
 * Example: `/birthday set user:alice date:1998-04-15 timezone:UTC-5 notes:"Team lead"`
 */
export function parseSlashCommandInput(rawCommand: string): ParsedSlashInvocation | null {
  const trimmed = rawCommand.trim();
  if (!trimmed.toLowerCase().startsWith('/birthday')) {
    return null;
  }

  const rest = trimmed.slice('/birthday'.length).trim();
  if (!rest) {
    return { subcommand: 'help', args: {} };
  }

  const firstSpace = rest.indexOf(' ');
  const subcommand = (firstSpace === -1 ? rest : rest.slice(0, firstSpace)).toLowerCase();
  const argString = firstSpace === -1 ? '' : rest.slice(firstSpace + 1).trim();

  const args: Record<string, string> = {};
  const tokenRegex = /([a-zA-Z_]+):(?:"([^"]*)"|'([^']*)'|(\S+))/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(argString)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    args[key] = val.trim();
  }

  // Allow positional shorthand for `/birthday upcoming 14` or `/birthday remove alice`
  if (Object.keys(args).length === 0 && argString.length > 0) {
    if (subcommand === 'upcoming' && /^\d+$/.test(argString)) {
      args.days = argString;
    } else if (subcommand === 'remove') {
      args.user = argString;
    } else if (subcommand === 'channel') {
      args.name = argString;
    } else if (subcommand === 'import') {
      args.entries = argString.replace(/^["']|["']$/g, '');
    }
  }

  return { subcommand, args };
}

export interface SlashCommandExecutionResult {
  ok: boolean;
  subcommand: string;
  title: string;
  reply: string;
  fields?: Array<{ name: string; value: string }>;
  mutated?: boolean;
}

export async function executeSlashCommand(
  guild: GuildConfigRecord,
  invocation: ParsedSlashInvocation,
  actorUid?: string
): Promise<SlashCommandExecutionResult> {
  const startMs = Date.now();
  const ownerUid = actorUid ?? guild.ownerUid;

  try {
    switch (invocation.subcommand) {
      case 'set': {
        const username = invocation.args.user || invocation.args.username || invocation.args.member;
        const dateStr = invocation.args.date || invocation.args.birthday;
        if (!username || !dateStr) {
          return {
            ok: false,
            subcommand: 'set',
            title: 'Missing Required Options',
            reply: 'Provide both user:<username> and date:<YYYY-MM-DD or MM-DD>.',
          };
        }

        const parsedDate = parseFlexibleDate(dateStr);
        if (!parsedDate) {
          return {
            ok: false,
            subcommand: 'set',
            title: 'Invalid Birthday Date',
            reply: `Could not parse "${dateStr}". Use formats like 1998-04-15, 04-15, or Nov 28.`,
          };
        }

        const tzInput = invocation.args.timezone || invocation.args.tz;
        const parsedTz = tzInput ? parseTimezoneOffset(tzInput) : null;
        if (tzInput && !parsedTz) {
          return {
            ok: false,
            subcommand: 'set',
            title: 'Invalid Timezone Offset',
            reply: `Unrecognized timezone "${tzInput}". Try UTC-05:00, UTC+05:30, EST, PST, CET, or JST.`,
          };
        }

        const saved = await upsertBirthday(ownerUid, {
          guildConfigId: guild.id,
          username,
          birthMonth: parsedDate.month,
          birthDay: parsedDate.day,
          birthYear: parsedDate.year,
          timezoneOffset: parsedTz?.offsetMinutes ?? guild.defaultTimezoneOffset,
          notes: invocation.args.notes ?? null,
          source: 'slash_command',
        });

        await logger.info(
          'discord_bot',
          'slash_birthday_set',
          `Saved birthday for ${saved.username} via /birthday set`,
          { ownerUid, durationMs: Date.now() - startMs, metadata: { guildConfigId: guild.id } }
        );

        return {
          ok: true,
          subcommand: 'set',
          title: 'Birthday Scheduled',
          reply: `Saved ${saved.username} for ${formatBirthdayDisplay(
            saved.birthMonth,
            saved.birthDay,
            saved.birthYear
          )} (${saved.timezoneLabel}).`,
          fields: [
            { name: 'Member', value: saved.username },
            {
              name: 'Date',
              value: formatBirthdayDisplay(saved.birthMonth, saved.birthDay, saved.birthYear),
            },
            { name: 'Timezone', value: saved.timezoneLabel },
            { name: 'Channel', value: guild.notificationChannelName },
          ],
          mutated: true,
        };
      }

      case 'remove': {
        const username = invocation.args.user || invocation.args.username;
        if (!username) {
          return {
            ok: false,
            subcommand: 'remove',
            title: 'Missing Member Name',
            reply: 'Specify user:<username> to remove from the server schedule.',
          };
        }

        const removed = await deleteBirthdayByUsername(ownerUid, guild.id, username);
        if (!removed) {
          return {
            ok: false,
            subcommand: 'remove',
            title: 'Member Not Found',
            reply: `No scheduled birthday found for "${username}" in ${guild.guildName}.`,
          };
        }

        await logger.info(
          'discord_bot',
          'slash_birthday_remove',
          `Removed birthday for ${username} via /birthday remove`,
          { ownerUid, durationMs: Date.now() - startMs, metadata: { guildConfigId: guild.id } }
        );

        return {
          ok: true,
          subcommand: 'remove',
          title: 'Birthday Removed',
          reply: `Removed ${username} from ${guild.guildName}'s birthday schedule.`,
          mutated: true,
        };
      }

      case 'upcoming': {
        const parsedDays = invocation.args.days ? parseInt(invocation.args.days, 10) : guild.upcomingDaysBefore;
        const lookaheadDays = Number.isFinite(parsedDays)
          ? Math.max(1, Math.min(90, parsedDays))
          : guild.upcomingDaysBefore;

        const entries = await listBirthdaysForGuild(guild.id);
        const upcoming = entries
          .map((b) => ({
            entry: b,
            schedule: computeBirthdaySchedule(b, lookaheadDays),
          }))
          .filter((item) => item.schedule.daysUntil <= lookaheadDays)
          .sort((a, b) => a.schedule.daysUntil - b.schedule.daysUntil);

        if (upcoming.length === 0) {
          return {
            ok: true,
            subcommand: 'upcoming',
            title: `Upcoming Birthdays (${lookaheadDays}d Window)`,
            reply: `No birthdays fall within the next ${lookaheadDays} day(s) in ${guild.guildName}.`,
          };
        }

        return {
          ok: true,
          subcommand: 'upcoming',
          title: `Upcoming Birthdays (${lookaheadDays}d Window)`,
          reply: `Found ${upcoming.length} member(s) celebrating within ${lookaheadDays} day(s).`,
          fields: upcoming.slice(0, 15).map(({ entry, schedule }) => ({
            name: entry.username,
            value: `${formatBirthdayDisplay(entry.birthMonth, entry.birthDay)} · ${
              schedule.isToday ? 'Today!' : `in ${schedule.daysUntil}d`
            } (${entry.timezoneLabel})`,
          })),
        };
      }

      case 'list': {
        const entries = await listBirthdaysForGuild(guild.id);
        if (entries.length === 0) {
          return {
            ok: true,
            subcommand: 'list',
            title: `${guild.guildName} Schedule`,
            reply: 'No birthdays have been scheduled yet. Use /birthday set or Bulk Collate to add members.',
          };
        }

        return {
          ok: true,
          subcommand: 'list',
          title: `${guild.guildName} Schedule (${entries.length} Members)`,
          reply: `Showing ${Math.min(entries.length, 20)} of ${entries.length} scheduled birthdays.`,
          fields: entries.slice(0, 20).map((b) => ({
            name: b.username,
            value: `${formatBirthdayDisplay(b.birthMonth, b.birthDay, b.birthYear)} · ${b.timezoneLabel}`,
          })),
        };
      }

      case 'channel': {
        const channelName = invocation.args.name || invocation.args.channel;
        if (!channelName) {
          return {
            ok: false,
            subcommand: 'channel',
            title: 'Missing Channel Name',
            reply: 'Provide name:#channel-name (and optionally channel_id, upcoming_days, hour).',
          };
        }

        const upcomingDays = invocation.args.upcoming_days
          ? Math.max(1, Math.min(30, parseInt(invocation.args.upcoming_days, 10)))
          : undefined;
        const dayOfHour = invocation.args.hour
          ? Math.max(0, Math.min(23, parseInt(invocation.args.hour, 10)))
          : undefined;

        const updated = await updateGuildConfig(ownerUid, guild.id, {
          notificationChannelName: channelName,
          notificationChannelId: invocation.args.channel_id || guild.notificationChannelId,
          upcomingDaysBefore: Number.isFinite(upcomingDays) ? upcomingDays : undefined,
          dayOfHour: Number.isFinite(dayOfHour) ? dayOfHour : undefined,
        });

        await logger.info(
          'discord_bot',
          'slash_birthday_channel',
          `Updated notification channel to ${updated?.notificationChannelName ?? channelName}`,
          { ownerUid, durationMs: Date.now() - startMs, metadata: { guildConfigId: guild.id } }
        );

        return {
          ok: true,
          subcommand: 'channel',
          title: 'Notification Channel Updated',
          reply: `Birthday reminders for ${guild.guildName} will post to ${
            updated?.notificationChannelName ?? channelName
          }.`,
          fields: [
            { name: 'Channel', value: updated?.notificationChannelName ?? channelName },
            {
              name: 'Upcoming Window',
              value: `${updated?.upcomingDaysBefore ?? guild.upcomingDaysBefore} day(s) prior`,
            },
            {
              name: 'Day-Of Delivery Hour',
              value: `${String(updated?.dayOfHour ?? guild.dayOfHour).padStart(2, '0')}:00 local`,
            },
          ],
          mutated: true,
        };
      }

      case 'import': {
        const rawEntries = invocation.args.entries || '';
        if (!rawEntries) {
          return {
            ok: false,
            subcommand: 'import',
            title: 'Missing Entries',
            reply: 'Provide entries:"alice: 04-15 UTC-5; bob: Nov 28 UTC+1".',
          };
        }

        const normalizedBlock = rawEntries.replace(/;\s*/g, '\n');
        const existing = await listBirthdaysForGuild(guild.id);
        const preview = parseBirthdayBatch(normalizedBlock, {
          defaultTimezoneOffset: guild.defaultTimezoneOffset,
          existingNormalizedUsernames: new Set(existing.map((b) => b.normalizedUsername)),
        });

        if (preview.validRows.length === 0) {
          return {
            ok: false,
            subcommand: 'import',
            title: 'No Valid Entries Parsed',
            reply: preview.invalidRows[0]?.reason ?? 'Provide username and date pairs separated by semicolons.',
          };
        }

        const result = await bulkCollateBirthdays(ownerUid, guild.id, preview.validRows, 'overwrite');
        return {
          ok: true,
          subcommand: 'import',
          title: 'Batch Collation Complete',
          reply: `Processed ${preview.validRows.length} valid row(s): ${result.inserted} added, ${result.updated} updated, ${preview.invalidRows.length} invalid.`,
          mutated: true,
        };
      }

      case 'check': {
        const sweep = await runNotificationSweepForGuild(guild, { force: true });
        return {
          ok: true,
          subcommand: 'check',
          title: 'Notification Check Executed',
          reply: `Evaluated ${sweep.evaluatedMembers} member(s). Dispatched ${sweep.dayOfSent} day-of and ${sweep.upcomingSent} upcoming notification(s).`,
          fields: sweep.deliveries.slice(0, 10).map((d) => ({
            name: `${d.username} (${d.type === 'day_of' ? 'Day Of' : 'Upcoming'})`,
            value: `${d.channelName} · ${d.status}`,
          })),
          mutated: sweep.deliveries.length > 0,
        };
      }

      case 'panel': {
        const posted = await postBirthdayPanelToChannel(guild, {});
        return {
          ok: posted.status !== 'failed',
          subcommand: 'panel',
          title:
            posted.status === 'sent'
              ? 'Interactive Birthday Card Posted'
              : posted.status === 'simulated'
                ? 'Interactive Birthday Card Ready'
                : 'Failed to Post Birthday Card',
          reply:
            posted.status === 'sent'
              ? `Posted the interactive "Add / Update My Birthday" button card to ${posted.channelName}.`
              : posted.status === 'simulated'
                ? `Preview mode: once DISCORD_BOT_TOKEN is connected, this posts an interactive button + popup modal card into ${posted.channelName}.`
                : posted.errorMessage || 'Could not post panel to Discord channel.',
          fields: [
            { name: 'Target Channel', value: posted.channelName },
            { name: 'Button Action', value: 'Add / Update My Birthday (Opens Popup Modal)' },
          ],
        };
      }

      default:
        return {
          ok: true,
          subcommand: 'help',
          title: 'CakePing Slash Commands',
          reply: 'Available subcommands: set, upcoming, list, remove, channel, import, check, panel.',
          fields: SLASH_COMMAND_SPECS.map((s) => ({
            name: `/birthday ${s.subcommand}`,
            value: s.description,
          })),
        };
    }
  } catch (error) {
    await logger.error('discord_bot', 'slash_command_error', 'Slash command execution failed', {
      ownerUid,
      durationMs: Date.now() - startMs,
      metadata: { subcommand: invocation.subcommand, error },
    });
    return {
      ok: false,
      subcommand: invocation.subcommand,
      title: 'Command Execution Error',
      reply: error instanceof Error ? error.message : 'Unable to execute command.',
    };
  }
}

function buildDiscordSlashCommandsPayload() {
  const birthdayCommand = new SlashCommandBuilder()
    .setName('birthday')
    .setDescription('Manage server member birthdays, timezones, and reminders')
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('Register or update a member birthday')
        .addStringOption((opt) =>
          opt.setName('date').setDescription('YYYY-MM-DD, MM-DD, or "Nov 28"').setRequired(true)
        )
        .addStringOption((opt) =>
          opt.setName('user').setDescription('Member username (defaults to you)').setRequired(false)
        )
        .addStringOption((opt) =>
          opt.setName('timezone').setDescription('UTC offset e.g. UTC-05:00, EST, IST').setRequired(false)
        )
        .addStringOption((opt) =>
          opt.setName('notes').setDescription('Optional birthday note').setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('upcoming')
        .setDescription('View upcoming server birthdays')
        .addIntegerOption((opt) =>
          opt.setName('days').setDescription('Days to look ahead (1-90)').setMinValue(1).setMaxValue(90)
        )
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('List all scheduled server birthdays'))
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('Remove a member birthday')
        .addStringOption((opt) =>
          opt.setName('user').setDescription('Username to remove').setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('channel')
        .setDescription('Set the custom birthday notification channel')
        .addChannelOption((opt) =>
          opt.setName('target').setDescription('Discord channel for reminders').setRequired(true)
        )
        .addIntegerOption((opt) =>
          opt.setName('upcoming_days').setDescription('Advance reminder days (1-30)').setMinValue(1).setMaxValue(30)
        )
        .addIntegerOption((opt) =>
          opt.setName('hour').setDescription('Local celebration hour (0-23)').setMinValue(0).setMaxValue(23)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('import')
        .setDescription('Bulk collate usernames and dates')
        .addStringOption((opt) =>
          opt.setName('entries').setDescription('Semicolon-separated entries: alice: 04-15; bob: Nov 28').setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub.setName('check').setDescription('Trigger an immediate timezone-aware birthday notification check')
    )
    .addSubcommand((sub) =>
      sub
        .setName('panel')
        .setDescription('Post an interactive birthday button card so members can use a popup form')
    );

  return [birthdayCommand.toJSON()];
}

let discordClient: Client | null = null;
let discordBotReady = false;
let discordBotTag: string | null = null;

export function getDiscordBotStatus(): {
  configured: boolean;
  connected: boolean;
  botTag: string | null;
} {
  return {
    configured: Boolean(process.env.DISCORD_BOT_TOKEN?.trim()),
    connected: discordBotReady,
    botTag: discordBotTag,
  };
}

export async function sendDiscordChannelMessage(params: {
  channelId: string;
  title: string;
  description: string;
  notificationType: 'upcoming' | 'day_of';
}): Promise<{ status: 'sent' | 'simulated' | 'failed'; errorMessage?: string }> {
  if (!discordClient || !discordBotReady) {
    return { status: 'simulated' };
  }

  try {
    const channel = await discordClient.channels.fetch(params.channelId);
    if (!channel || !channel.isTextBased()) {
      return {
        status: 'failed',
        errorMessage: `Discord channel ${params.channelId} not found or not text-based.`,
      };
    }

    const embed = new EmbedBuilder()
      .setTitle(params.title)
      .setDescription(params.description)
      .setColor(params.notificationType === 'day_of' ? 0x4f46e5 : 0xd97706)
      .setTimestamp();

    await (channel as TextBasedChannel & { send: (opts: unknown) => Promise<unknown> }).send({
      embeds: [embed],
    });
    return { status: 'sent' };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Discord API dispatch failed';
    await logger.error('discord_bot', 'channel_send_failed', msg, {
      metadata: { channelId: params.channelId },
    });
    return { status: 'failed', errorMessage: msg };
  }
}

export interface ModalSubmissionInput {
  username: string;
  discordUserId?: string | null;
  dateInput: string;
  timezoneInput?: string | null;
  notes?: string | null;
}

export interface ModalSubmissionResult {
  ok: boolean;
  title: string;
  message: string;
  savedUsername?: string;
  formattedDate?: string;
  timezoneLabel?: string;
}

/**
 * Shared validation and persistence handler for both live Discord popup modals
 * and the admin dashboard's interactive Discord modal tester.
 */
export async function processDiscordModalSubmission(
  guild: GuildConfigRecord,
  input: ModalSubmissionInput
): Promise<ModalSubmissionResult> {
  const startMs = Date.now();
  const parsedDate = parseFlexibleDate(input.dateInput);
  if (!parsedDate) {
    return {
      ok: false,
      title: 'Invalid Birthday Date',
      message: `Could not understand "${input.dateInput}". Please enter YYYY-MM-DD (e.g. 1998-04-15), MM-DD (e.g. 04-15), or "Nov 28".`,
    };
  }

  const tzText = input.timezoneInput?.trim();
  const parsedTz = tzText ? parseTimezoneOffset(tzText) : null;
  if (tzText && !parsedTz) {
    return {
      ok: false,
      title: 'Unrecognized Time Zone',
      message: `Could not parse time zone "${tzText}". Try UTC-05:00, UTC+05:30, EST, PST, CET, IST, or JST.`,
    };
  }

  const saved = await upsertBirthday(guild.ownerUid, {
    guildConfigId: guild.id,
    username: input.username,
    discordUserId: input.discordUserId ?? null,
    birthMonth: parsedDate.month,
    birthDay: parsedDate.day,
    birthYear: parsedDate.year,
    timezoneOffset: parsedTz?.offsetMinutes ?? guild.defaultTimezoneOffset,
    notes: input.notes?.trim() || null,
    source: 'discord_modal',
  });

  const formattedDate = formatBirthdayDisplay(saved.birthMonth, saved.birthDay, saved.birthYear);
  await logger.info(
    'discord_bot',
    'discord_modal_saved',
    `Saved birthday for ${saved.username} via Discord popup form`,
    {
      ownerUid: guild.ownerUid,
      durationMs: Date.now() - startMs,
      metadata: { guildConfigId: guild.id, timezone: saved.timezoneLabel },
    }
  );

  return {
    ok: true,
    title: 'Birthday Saved',
    message: `Your birthday (${formattedDate}, ${saved.timezoneLabel}) is now scheduled in ${guild.guildName} (${guild.notificationChannelName}).`,
    savedUsername: saved.username,
    formattedDate,
    timezoneLabel: saved.timezoneLabel,
  };
}

export async function postBirthdayPanelToChannel(
  guild: GuildConfigRecord,
  options: { channelId?: string; webSubmitUrl?: string } = {}
): Promise<{
  status: 'sent' | 'simulated' | 'failed';
  channelId: string;
  channelName: string;
  errorMessage?: string;
}> {
  const targetChannelId = options.channelId?.trim() || guild.notificationChannelId;
  const targetChannelName = guild.notificationChannelName;

  if (!discordClient || !discordBotReady) {
    await logger.info(
      'discord_bot',
      'panel_post_simulated',
      `Simulated posting interactive birthday button card for ${guild.guildName}`,
      { ownerUid: guild.ownerUid, metadata: { guildConfigId: guild.id, channelId: targetChannelId } }
    );
    return {
      status: 'simulated',
      channelId: targetChannelId,
      channelName: targetChannelName,
    };
  }

  try {
    const channel = await discordClient.channels.fetch(targetChannelId);
    if (!channel || !channel.isTextBased()) {
      return {
        status: 'failed',
        channelId: targetChannelId,
        channelName: targetChannelName,
        errorMessage: `Discord channel ${targetChannelId} was not found or is not a text channel.`,
      };
    }

    const embed = new EmbedBuilder()
      .setTitle(`${guild.guildName} · Server Birthdays`)
      .setDescription(
        'Click **Add / Update My Birthday** below to open a quick popup form—no slash commands needed. You can optionally include your birth year and local time zone so reminders arrive on your exact calendar day.'
      )
      .setColor(0x4f46e5)
      .setFooter({ text: 'CakePing · Pin this message so new members can add their birthday anytime' });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(DISCORD_BUTTON_OPEN_MODAL)
        .setLabel('Add / Update My Birthday')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(DISCORD_BUTTON_REMOVE_SELF)
        .setLabel('Remove My Birthday')
        .setStyle(ButtonStyle.Secondary)
    );

    if (
      guild.submissionEnabled &&
      options.webSubmitUrl &&
      /^https?:\/\//i.test(options.webSubmitUrl)
    ) {
      row.addComponents(
        new ButtonBuilder()
          .setLabel('Open Web Form')
          .setStyle(ButtonStyle.Link)
          .setURL(options.webSubmitUrl)
      );
    }

    await (channel as TextBasedChannel & { send: (opts: unknown) => Promise<unknown> }).send({
      embeds: [embed],
      components: [row],
    });

    await logger.info(
      'discord_bot',
      'panel_posted',
      `Posted interactive birthday button card to ${targetChannelName}`,
      { ownerUid: guild.ownerUid, metadata: { guildConfigId: guild.id, channelId: targetChannelId } }
    );

    return {
      status: 'sent',
      channelId: targetChannelId,
      channelName: targetChannelName,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to post Discord birthday card';
    await logger.error('discord_bot', 'panel_post_failed', msg, {
      ownerUid: guild.ownerUid,
      metadata: { guildConfigId: guild.id, channelId: targetChannelId },
    });
    return {
      status: 'failed',
      channelId: targetChannelId,
      channelName: targetChannelName,
      errorMessage: msg,
    };
  }
}

async function handleLiveButtonInteraction(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({ content: 'This button can only be used inside a Discord server.', ephemeral: true });
    return;
  }

  const guildConfig = await findGuildByDiscordId(interaction.guildId);
  if (!guildConfig) {
    await interaction.reply({
      content: `This server (${interaction.guildId}) is not linked in the CakePing dashboard yet.`,
      ephemeral: true,
    });
    return;
  }

  if (interaction.customId === DISCORD_BUTTON_OPEN_MODAL) {
    const modal = new ModalBuilder()
      .setCustomId(DISCORD_MODAL_SUBMIT_ID)
      .setTitle('Add or Update Your Birthday');

    const dateField = new TextInputBuilder()
      .setCustomId('birth_date')
      .setLabel('Birthday (YYYY-MM-DD, MM-DD, or Nov 28)')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('e.g. 1998-04-15 or Nov 28')
      .setRequired(true)
      .setMaxLength(32);

    const tzField = new TextInputBuilder()
      .setCustomId('timezone')
      .setLabel('Time Zone Offset (Optional)')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder(`Default: ${guildConfig.defaultTimezoneLabel} (e.g. EST, UTC+05:30, JST)`)
      .setRequired(false)
      .setMaxLength(24);

    const notesField = new TextInputBuilder()
      .setCustomId('notes')
      .setLabel('Optional Note')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('e.g. Prefers morning greeting')
      .setRequired(false)
      .setMaxLength(160);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(dateField),
      new ActionRowBuilder<TextInputBuilder>().addComponents(tzField),
      new ActionRowBuilder<TextInputBuilder>().addComponents(notesField)
    );

    await interaction.showModal(modal);
    return;
  }

  if (interaction.customId === DISCORD_BUTTON_REMOVE_SELF) {
    const removed = await deleteBirthdayByUsername(
      guildConfig.ownerUid,
      guildConfig.id,
      interaction.user.username
    );
    await interaction.reply({
      content: removed
        ? 'Your birthday has been removed from this server’s schedule.'
        : 'No scheduled birthday was found under your Discord username.',
      ephemeral: true,
    });
  }
}

async function handleLiveModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
  if (interaction.customId !== DISCORD_MODAL_SUBMIT_ID) return;
  if (!interaction.guildId) {
    await interaction.reply({ content: 'This form must be submitted from a Discord server.', ephemeral: true });
    return;
  }

  const guildConfig = await findGuildByDiscordId(interaction.guildId);
  if (!guildConfig) {
    await interaction.reply({
      content: `This server (${interaction.guildId}) is not linked in the CakePing dashboard yet.`,
      ephemeral: true,
    });
    return;
  }

  const dateInput = interaction.fields.getTextInputValue('birth_date');
  const timezoneInput = interaction.fields.getTextInputValue('timezone');
  const notes = interaction.fields.getTextInputValue('notes');

  const result = await processDiscordModalSubmission(guildConfig, {
    username: interaction.user.username,
    discordUserId: interaction.user.id,
    dateInput,
    timezoneInput,
    notes,
  });

  const embed = new EmbedBuilder()
    .setTitle(result.title)
    .setDescription(result.message)
    .setColor(result.ok ? 0x16a34a : 0xdc2626);

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleLiveDiscordInteraction(interaction: ChatInputCommandInteraction): Promise<void> {
  if (interaction.commandName !== 'birthday') return;
  if (!interaction.guildId) {
    await interaction.reply({ content: 'CakePing commands must be used inside a Discord server.', ephemeral: true });
    return;
  }

  const guildConfig = await findGuildByDiscordId(interaction.guildId);
  if (!guildConfig) {
    await interaction.reply({
      content: `This server (${interaction.guildId}) is not registered in the CakePing dashboard yet.`,
      ephemeral: true,
    });
    return;
  }

  const subcommand = interaction.options.getSubcommand();
  if (subcommand === 'panel') {
    const appUrl = process.env.APP_URL?.trim().replace(/\/$/, '');
    const webSubmitUrl =
      appUrl && guildConfig.submissionSlug && guildConfig.submissionEnabled
        ? `${appUrl}/submit/${guildConfig.submissionSlug}`
        : undefined;
    const posted = await postBirthdayPanelToChannel(guildConfig, {
      channelId: interaction.channelId,
      webSubmitUrl,
    });
    await interaction.reply({
      content:
        posted.status === 'sent'
          ? 'Posted the interactive birthday card above! Tip: pin it so server members can add or update their birthday anytime.'
          : posted.errorMessage || 'Unable to post birthday card in this channel.',
      ephemeral: true,
    });
    return;
  }

  const args: Record<string, string> = {};

  if (subcommand === 'set') {
    args.user = interaction.options.getString('user') || interaction.user.username;
    args.date = interaction.options.getString('date', true);
    const tz = interaction.options.getString('timezone');
    if (tz) args.timezone = tz;
    const notes = interaction.options.getString('notes');
    if (notes) args.notes = notes;
  } else if (subcommand === 'upcoming') {
    const days = interaction.options.getInteger('days');
    if (days) args.days = String(days);
  } else if (subcommand === 'remove') {
    args.user = interaction.options.getString('user', true);
  } else if (subcommand === 'channel') {
    const target = interaction.options.getChannel('target', true);
    args.name = `#${target.name}`;
    args.channel_id = target.id;
    const upcomingDays = interaction.options.getInteger('upcoming_days');
    if (upcomingDays) args.upcoming_days = String(upcomingDays);
    const hour = interaction.options.getInteger('hour');
    if (hour !== null) args.hour = String(hour);
  } else if (subcommand === 'import') {
    args.entries = interaction.options.getString('entries', true);
  }

  const result = await executeSlashCommand(guildConfig, { subcommand, args });
  const embed = new EmbedBuilder()
    .setTitle(result.title)
    .setDescription(result.reply)
    .setColor(result.ok ? 0x4f46e5 : 0xdc2626);

  if (result.fields && result.fields.length > 0) {
    embed.addFields(
      result.fields.slice(0, 25).map((f) => ({
        name: f.name,
        value: f.value,
        inline: true,
      }))
    );
  }

  await interaction.reply({ embeds: [embed] });
}

export async function startDiscordBotIfConfigured(): Promise<void> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  if (!token) {
    return;
  }

  try {
    if (clientId) {
      const rest = new REST({ version: '10' }).setToken(token);
      await rest.put(Routes.applicationCommands(clientId), {
        body: buildDiscordSlashCommandsPayload(),
      });
      await logger.info('discord_bot', 'slash_commands_registered', 'Registered /birthday slash commands globally');
    }

    const client = new Client({
      intents: [GatewayIntentBits.Guilds],
    });

    client.once('ready', async (readyClient) => {
      discordBotReady = true;
      discordBotTag = readyClient.user.tag;
      await logger.info('discord_bot', 'bot_ready', `Connected to Discord as ${readyClient.user.tag}`);
    });

    client.on('interactionCreate', async (interaction) => {
      try {
        if (interaction.isChatInputCommand()) {
          await handleLiveDiscordInteraction(interaction);
        } else if (interaction.isButton()) {
          await handleLiveButtonInteraction(interaction);
        } else if (interaction.isModalSubmit()) {
          await handleLiveModalSubmit(interaction);
        }
      } catch (err) {
        await logger.error('discord_bot', 'interaction_failed', 'Failed to handle Discord interaction', {
          metadata: { error: err },
        });
        if (
          (interaction.isChatInputCommand() || interaction.isButton() || interaction.isModalSubmit()) &&
          !interaction.replied &&
          !interaction.deferred
        ) {
          await interaction.reply({
            content: 'An internal error occurred while processing this interaction.',
            ephemeral: true,
          });
        }
      }
    });

    client.on('error', async (err) => {
      await logger.error('discord_bot', 'client_error', err.message);
    });

    discordClient = client;
    await client.login(token);
  } catch (error) {
    discordBotReady = false;
    await logger.error('discord_bot', 'bot_startup_failed', 'Failed to start Discord bot client', {
      metadata: { error },
    });
  }
}

export async function stopDiscordBot(): Promise<void> {
  if (discordClient) {
    discordClient.destroy();
    discordClient = null;
    discordBotReady = false;
    discordBotTag = null;
  }
}

export { formatTimezoneOffset };
