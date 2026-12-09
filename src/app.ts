import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { adminAuth } from './lib/firebase-admin.ts';
import { getOrCreateUser } from './db/users.ts';
import {
  bulkCollateBirthdays,
  createBirthdaySubmission,
  createGuildConfig,
  deleteBirthdayById,
  deleteGuildConfig,
  ensureStarterGuildForOwner,
  findGuildBySubmissionSlug,
  getGuildForOwner,
  listBirthdaysForGuild,
  listDeliveriesForGuild,
  listGuildsForOwner,
  listServiceLogsForOwner,
  listSubmissionsForGuild,
  reviewBirthdaySubmission,
  rotateGuildSubmissionSlug,
  updateBirthdayById,
  updateGuildConfig,
  upsertBirthday,
} from './db/repository.ts';
import { requireAuth, type AuthRequest } from './middleware/auth.ts';
import {
  computeBirthdaySchedule,
  formatBirthdayDisplay,
  isValidBirthdayDate,
  parseBirthdayBatch,
  parseTimezoneOffset,
  TIMEZONE_OPTIONS,
} from './services/birthdayEngine.ts';
import { cacheService } from './services/cache.ts';
import {
  executeSlashCommand,
  getDiscordBotStatus,
  parseSlashCommandInput,
  postBirthdayPanelToChannel,
  processDiscordModalSubmission,
  SLASH_COMMAND_SPECS,
} from './services/discordBot.ts';
import { issueJwtSession, revokeJwtSession } from './services/jwtSession.ts';
import { logger } from './services/logger.ts';
import { runNotificationSweepForGuild } from './services/scheduler.ts';

const createGuildSchema = z.object({
  guildId: z.string().trim().min(4).max(32),
  guildName: z.string().trim().min(2).max(80),
  notificationChannelId: z.string().trim().min(4).max(32),
  notificationChannelName: z.string().trim().min(1).max(64),
  upcomingChannelId: z.string().trim().max(32).optional().nullable(),
  upcomingChannelName: z.string().trim().max(64).optional().nullable(),
  upcomingDaysBefore: z.number().int().min(1).max(30).optional(),
  dayOfHour: z.number().int().min(0).max(23).optional(),
  defaultTimezoneOffset: z.number().int().min(-720).max(840).optional(),
  dayOfTemplate: z.string().trim().min(4).max(500).optional(),
  upcomingTemplate: z.string().trim().min(4).max(500).optional(),
  mentionEveryone: z.boolean().optional(),
  isActive: z.boolean().optional(),
  submissionEnabled: z.boolean().optional(),
  requireApproval: z.boolean().optional(),
});

const updateGuildSchema = createGuildSchema.partial().omit({ guildId: true });

const birthdayInputSchema = z
  .object({
    username: z.string().trim().min(1).max(64),
    discordUserId: z
      .string()
      .trim()
      .regex(/^(\d{15,22})?$/, 'Discord User ID must be 15–22 digits.')
      .optional()
      .nullable(),
    birthMonth: z.number().int().min(1).max(12),
    birthDay: z.number().int().min(1).max(31),
    birthYear: z.number().int().min(1900).max(2100).optional().nullable(),
    timezoneOffset: z.number().int().min(-720).max(840).optional(),
    timezone: z.string().trim().max(32).optional(),
    notes: z.string().trim().max(240).optional().nullable(),
  })
  .refine((val) => isValidBirthdayDate(val.birthMonth, val.birthDay, val.birthYear), {
    message: 'Invalid calendar date for birthday.',
  });

const collateRequestSchema = z.object({
  rawText: z.string().min(1).max(200000),
  defaultTimezoneOffset: z.number().int().min(-720).max(840).optional(),
  conflictStrategy: z.enum(['skip', 'overwrite']).optional(),
});

const slashCommandRequestSchema = z.object({
  command: z.string().trim().min(3).max(2000),
});

const discordModalTestSchema = z.object({
  username: z.string().trim().min(1).max(64),
  discordUserId: z
    .string()
    .trim()
    .regex(/^(\d{15,22})?$/, 'Discord User ID must be 15–22 digits.')
    .optional()
    .nullable(),
  dateInput: z.string().trim().min(1).max(40),
  timezoneInput: z.string().trim().max(32).optional().nullable(),
  notes: z.string().trim().max(160).optional().nullable(),
});

const reviewSubmissionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
});

const SUBMISSION_SLUG_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const PUBLIC_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const PUBLIC_RATE_LIMIT_MAX = 15;
const publicSubmissionBuckets = new Map<string, number[]>();

function isPublicSubmitRateLimited(key: string): boolean {
  const now = Date.now();
  const windowStart = now - PUBLIC_RATE_LIMIT_WINDOW_MS;
  const timestamps = (publicSubmissionBuckets.get(key) ?? []).filter((t) => t > windowStart);
  if (timestamps.length >= PUBLIC_RATE_LIMIT_MAX) {
    publicSubmissionBuckets.set(key, timestamps);
    return true;
  }
  timestamps.push(now);
  publicSubmissionBuckets.set(key, timestamps);
  if (publicSubmissionBuckets.size > 5000) {
    publicSubmissionBuckets.clear();
  }
  return false;
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Request latency & error instrumentation middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    const startMs = Date.now();
    res.on('finish', () => {
      if (!req.path.startsWith('/api')) return;
      const durationMs = Date.now() - startMs;
      if (res.statusCode >= 500) {
        void logger.error('api', `${req.method} ${req.path}`, `HTTP ${res.statusCode}`, {
          ownerUid: (req as AuthRequest).user?.uid ?? null,
          durationMs,
          metadata: { statusCode: res.statusCode },
        });
      }
    });
    next();
  });

  // Public health check (minimal, no sensitive details)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  // Exchange Firebase ID token for signed CakePing JWT session token
  app.post('/api/auth/session', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Firebase idToken is required.' });
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = decoded.email ?? `${decoded.uid}@users.cakeping.local`;
      const userRecord = await getOrCreateUser(
        decoded.uid,
        email,
        decoded.name ?? null,
        decoded.picture ?? null
      );

      const session = issueJwtSession({
        uid: userRecord.uid,
        email: userRecord.email,
        displayName: userRecord.displayName,
        role: userRecord.role,
      });

      await logger.info('auth', 'session_created', `Issued JWT session for ${userRecord.email}`, {
        ownerUid: userRecord.uid,
        durationMs: Date.now() - startMs,
      });

      res.json({
        token: session.token,
        sessionId: session.sessionId,
        expiresAt: session.expiresAt,
        expiresInSeconds: session.expiresInSeconds,
        user: {
          uid: userRecord.uid,
          email: userRecord.email,
          displayName: userRecord.displayName,
          photoUrl: userRecord.photoUrl,
          role: userRecord.role,
        },
      });
    } catch (error) {
      await logger.warn('auth', 'session_exchange_failed', 'Failed to verify Firebase ID token', {
        durationMs: Date.now() - startMs,
        metadata: { reason: error instanceof Error ? error.message : 'unknown' },
      });
      res.status(401).json({ error: 'Unable to authenticate Google sign-in token.' });
    }
  });

  // Refresh active JWT session
  app.post('/api/auth/refresh', requireAuth, async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    const session = issueJwtSession({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
    });

    await logger.info('auth', 'session_refreshed', `Refreshed JWT session for ${user.email}`, {
      ownerUid: user.uid,
    });

    res.json(session);
  });

  // Revoke current JWT session via Redis/cache blocklist
  app.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res: Response) => {
    const user = req.user!;
    if (user.sessionId) {
      const remaining = user.tokenExp
        ? Math.max(60, user.tokenExp - Math.floor(Date.now() / 1000))
        : undefined;
      await revokeJwtSession(user.sessionId, remaining);
    }

    await logger.info('auth', 'session_revoked', `Signed out ${user.email}`, {
      ownerUid: user.uid,
    });

    res.json({ ok: true });
  });

  // Current authenticated session metadata + reference lists
  app.get('/api/meta', requireAuth, async (req: AuthRequest, res: Response) => {
    res.json({
      user: req.user,
      timezones: TIMEZONE_OPTIONS,
      slashCommands: SLASH_COMMAND_SPECS,
      discordBot: getDiscordBotStatus(),
      cache: cacheService.getStats(),
    });
  });

  // List Discord servers owned by the signed-in admin (seeds starter guild on first login)
  app.get('/api/guilds', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const guilds = await ensureStarterGuildForOwner(req.user!.uid);
      res.json({ guilds });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load Discord servers.',
      });
    }
  });

  // Create a new Discord server config
  app.post('/api/guilds', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = createGuildSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid server configuration.' });
      return;
    }

    try {
      const guild = await createGuildConfig({
        ownerUid: req.user!.uid,
        ...parsed.data,
      });
      await logger.info('api', 'guild_created', `Added Discord server ${guild.guildName}`, {
        ownerUid: req.user!.uid,
        metadata: { guildConfigId: guild.id, guildId: guild.guildId },
      });
      res.status(201).json({ guild });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to create server configuration.',
      });
    }
  });

  // Update server notification channel, templates, or schedule settings
  app.patch('/api/guilds/:guildConfigId', requireAuth, async (req: AuthRequest, res: Response) => {
    const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
    if (!guildConfigId) {
      res.status(400).json({ error: 'Invalid server identifier.' });
      return;
    }

    const parsed = updateGuildSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update fields.' });
      return;
    }

    try {
      const updated = await updateGuildConfig(req.user!.uid, guildConfigId, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Server configuration not found.' });
        return;
      }

      await logger.info('api', 'guild_updated', `Updated settings for ${updated.guildName}`, {
        ownerUid: req.user!.uid,
        metadata: { guildConfigId: updated.id, channel: updated.notificationChannelName },
      });
      res.json({ guild: updated });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to update server configuration.',
      });
    }
  });

  // Delete server config
  app.delete('/api/guilds/:guildConfigId', requireAuth, async (req: AuthRequest, res: Response) => {
    const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
    if (!guildConfigId) {
      res.status(400).json({ error: 'Invalid server identifier.' });
      return;
    }

    try {
      const existing = await listGuildsForOwner(req.user!.uid);
      if (existing.length <= 1) {
        res.status(400).json({ error: 'At least one server configuration must remain active.' });
        return;
      }
      const deleted = await deleteGuildConfig(req.user!.uid, guildConfigId);
      if (!deleted) {
        res.status(404).json({ error: 'Server configuration not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to delete server.',
      });
    }
  });

  // List birthdays for a guild enriched with timezone-aware countdowns & KPIs
  app.get('/api/guilds/:guildConfigId/birthdays', requireAuth, async (req: AuthRequest, res: Response) => {
    const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
    if (!guildConfigId) {
      res.status(400).json({ error: 'Invalid server identifier.' });
      return;
    }

    try {
      const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
      if (!guild) {
        res.status(404).json({ error: 'Server configuration not found.' });
        return;
      }

      const [entries, deliveries] = await Promise.all([
        listBirthdaysForGuild(guild.id),
        listDeliveriesForGuild(guild.id, 30),
      ]);

      const now = new Date();
      const enriched = entries.map((entry) => {
        const schedule = computeBirthdaySchedule(entry, guild.upcomingDaysBefore, now);
        return {
          ...entry,
          schedule,
        };
      });

      enriched.sort((a, b) => a.schedule.daysUntil - b.schedule.daysUntil);

      const metrics = {
        totalMembers: enriched.length,
        todayCount: enriched.filter((b) => b.schedule.isToday).length,
        upcomingCount: enriched.filter((b) => b.schedule.isUpcoming).length,
        nextSevenDaysCount: enriched.filter((b) => b.schedule.daysUntil <= 7).length,
        deliveriesSentCount: deliveries.filter((d) => d.status !== 'failed').length,
      };

      res.json({
        guild,
        birthdays: enriched,
        metrics,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load birthdays.',
      });
    }
  });

  // Add or upsert a single birthday entry
  app.post('/api/guilds/:guildConfigId/birthdays', requireAuth, async (req: AuthRequest, res: Response) => {
    const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
    if (!guildConfigId) {
      res.status(400).json({ error: 'Invalid server identifier.' });
      return;
    }

    const parsed = birthdayInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid birthday input.' });
      return;
    }

    try {
      const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
      if (!guild) {
        res.status(404).json({ error: 'Server configuration not found.' });
        return;
      }

      let tzOffset = parsed.data.timezoneOffset ?? guild.defaultTimezoneOffset;
      if (parsed.data.timezone) {
        const parsedTz = parseTimezoneOffset(parsed.data.timezone);
        if (!parsedTz) {
          res.status(400).json({ error: `Invalid timezone "${parsed.data.timezone}".` });
          return;
        }
        tzOffset = parsedTz.offsetMinutes;
      }

      const saved = await upsertBirthday(req.user!.uid, {
        guildConfigId: guild.id,
        username: parsed.data.username,
        discordUserId: parsed.data.discordUserId ?? null,
        birthMonth: parsed.data.birthMonth,
        birthDay: parsed.data.birthDay,
        birthYear: parsed.data.birthYear ?? null,
        timezoneOffset: tzOffset,
        notes: parsed.data.notes ?? null,
        source: 'dashboard',
      });

      await logger.info('api', 'birthday_saved', `Scheduled birthday for ${saved.username}`, {
        ownerUid: req.user!.uid,
        metadata: { guildConfigId: guild.id, birthdayId: saved.id },
      });

      res.status(201).json({ birthday: saved });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save birthday.',
      });
    }
  });

  // Update a birthday entry by ID
  app.patch(
    '/api/guilds/:guildConfigId/birthdays/:birthdayId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      const birthdayId = parsePositiveInt(String(req.params.birthdayId));
      if (!guildConfigId || !birthdayId) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const parsed = birthdayInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid birthday input.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const tzOffset = parsed.data.timezone
          ? parseTimezoneOffset(parsed.data.timezone)?.offsetMinutes ?? guild.defaultTimezoneOffset
          : parsed.data.timezoneOffset ?? guild.defaultTimezoneOffset;

        const updated = await updateBirthdayById(req.user!.uid, guild.id, birthdayId, {
          username: parsed.data.username,
          discordUserId: parsed.data.discordUserId ?? null,
          birthMonth: parsed.data.birthMonth,
          birthDay: parsed.data.birthDay,
          birthYear: parsed.data.birthYear ?? null,
          timezoneOffset: tzOffset,
          notes: parsed.data.notes ?? null,
        });

        if (!updated) {
          res.status(404).json({ error: 'Birthday entry not found.' });
          return;
        }

        res.json({ birthday: updated });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to update birthday.',
        });
      }
    }
  );

  // Delete a birthday entry
  app.delete(
    '/api/guilds/:guildConfigId/birthdays/:birthdayId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      const birthdayId = parsePositiveInt(String(req.params.birthdayId));
      if (!guildConfigId || !birthdayId) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const removed = await deleteBirthdayById(req.user!.uid, guild.id, birthdayId);
        if (!removed) {
          res.status(404).json({ error: 'Birthday entry not found.' });
          return;
        }

        await logger.info('api', 'birthday_deleted', `Removed birthday #${birthdayId}`, {
          ownerUid: req.user!.uid,
          metadata: { guildConfigId: guild.id },
        });
        res.json({ ok: true });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to delete birthday.',
        });
      }
    }
  );

  // Bulk Collate Preview (parses CSV/text/JSON without mutating DB)
  app.post(
    '/api/guilds/:guildConfigId/collate/preview',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      const parsed = collateRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Provide member entries to collate.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const existing = await listBirthdaysForGuild(guild.id);
        const preview = parseBirthdayBatch(parsed.data.rawText, {
          defaultTimezoneOffset: parsed.data.defaultTimezoneOffset ?? guild.defaultTimezoneOffset,
          existingNormalizedUsernames: new Set(existing.map((b) => b.normalizedUsername)),
        });

        res.json({ preview });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to preview batch collation.',
        });
      }
    }
  );

  // Bulk Collate Commit (persists parsed member birthdays to PostgreSQL & invalidates Redis)
  app.post(
    '/api/guilds/:guildConfigId/collate/commit',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const startMs = Date.now();
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      const parsed = collateRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Provide member entries to collate.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const existing = await listBirthdaysForGuild(guild.id);
        const preview = parseBirthdayBatch(parsed.data.rawText, {
          defaultTimezoneOffset: parsed.data.defaultTimezoneOffset ?? guild.defaultTimezoneOffset,
          existingNormalizedUsernames: new Set(existing.map((b) => b.normalizedUsername)),
        });

        if (preview.validRows.length === 0) {
          res.status(400).json({
            error: 'No valid birthday entries found in batch.',
            invalidRows: preview.invalidRows,
          });
          return;
        }

        const strategy = parsed.data.conflictStrategy ?? 'overwrite';
        const result = await bulkCollateBirthdays(
          req.user!.uid,
          guild.id,
          preview.validRows,
          strategy
        );

        await logger.info(
          'import',
          'bulk_collate_committed',
          `Collated ${preview.validRows.length} entries (${result.inserted} new, ${result.updated} updated, ${result.skipped} skipped)`,
          {
            ownerUid: req.user!.uid,
            durationMs: Date.now() - startMs,
            metadata: {
              guildConfigId: guild.id,
              strategy,
              invalidCount: preview.invalidRows.length,
            },
          }
        );

        res.json({
          result,
          invalidCount: preview.invalidRows.length,
        });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to commit collated entries.',
        });
      }
    }
  );

  // Trigger timezone-aware notification check for a guild
  app.post(
    '/api/guilds/:guildConfigId/notifications/run',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      const force = Boolean(req.body?.force);

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const summary = await runNotificationSweepForGuild(guild, { force });
        res.json({ summary });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to execute notification check.',
        });
      }
    }
  );

  // List notification deliveries for a guild
  app.get(
    '/api/guilds/:guildConfigId/notifications',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const deliveries = await listDeliveriesForGuild(guild.id, 60);
        res.json({ deliveries });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to load notification history.',
        });
      }
    }
  );

  // Execute a Discord slash command from the interactive Slash Command Console
  app.post(
    '/api/guilds/:guildConfigId/slash-commands',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      const parsed = slashCommandRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter a valid /birthday slash command.' });
        return;
      }

      const invocation = parseSlashCommandInput(parsed.data.command);
      if (!invocation) {
        res.status(400).json({ error: 'Commands must begin with /birthday (e.g. /birthday upcoming).' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const result = await executeSlashCommand(guild, invocation, req.user!.uid);
        res.json({ result });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to execute slash command.',
        });
      }
    }
  );

  // Public member birthday submission form metadata (strictly minimal, no private guild IDs or member lists)
  app.get('/api/submit/:slug', async (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    if (!SUBMISSION_SLUG_PATTERN.test(slug)) {
      res.status(404).json({ error: 'This birthday submission link is invalid or disabled.' });
      return;
    }

    try {
      const guild = await findGuildBySubmissionSlug(slug);
      if (!guild) {
        res.status(404).json({ error: 'This birthday submission link is invalid or disabled.' });
        return;
      }

      res.json({
        guildName: guild.guildName,
        defaultTimezoneOffset: guild.defaultTimezoneOffset,
        defaultTimezoneLabel: guild.defaultTimezoneLabel,
        requireApproval: guild.requireApproval,
        timezones: TIMEZONE_OPTIONS,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load submission form.',
      });
    }
  });

  // Public member birthday submission handler (rate-limited + validated)
  app.post('/api/submit/:slug', async (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').trim();
    if (!SUBMISSION_SLUG_PATTERN.test(slug)) {
      res.status(404).json({ error: 'This birthday submission link is invalid or disabled.' });
      return;
    }

    const clientIp = req.ip || 'unknown';
    if (isPublicSubmitRateLimited(`${clientIp}:${slug}`)) {
      res.status(429).json({ error: 'Too many submissions from this address. Please try again later.' });
      return;
    }

    const parsed = birthdayInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Please enter a valid birthday.' });
      return;
    }

    try {
      const guild = await findGuildBySubmissionSlug(slug);
      if (!guild) {
        res.status(404).json({ error: 'This birthday submission link is invalid or disabled.' });
        return;
      }

      const tzOffset = parsed.data.timezone
        ? parseTimezoneOffset(parsed.data.timezone)?.offsetMinutes ?? guild.defaultTimezoneOffset
        : parsed.data.timezoneOffset ?? guild.defaultTimezoneOffset;

      const formattedDate = formatBirthdayDisplay(
        parsed.data.birthMonth,
        parsed.data.birthDay,
        parsed.data.birthYear
      );

      if (guild.requireApproval) {
        const queued = await createBirthdaySubmission({
          guildConfigId: guild.id,
          username: parsed.data.username,
          discordUserId: parsed.data.discordUserId || null,
          birthMonth: parsed.data.birthMonth,
          birthDay: parsed.data.birthDay,
          birthYear: parsed.data.birthYear ?? null,
          timezoneOffset: tzOffset,
          notes: parsed.data.notes ?? null,
        });

        await logger.info(
          'api',
          'web_submission_queued',
          `Queued member birthday submission for ${queued.username} pending admin approval`,
          { ownerUid: guild.ownerUid, metadata: { guildConfigId: guild.id, submissionId: queued.id } }
        );

        res.status(201).json({
          status: 'pending_approval',
          message: `Thanks, @${queued.username}! Your birthday (${formattedDate}) was sent to the ${guild.guildName} admins for quick approval.`,
        });
        return;
      }

      const saved = await upsertBirthday(guild.ownerUid, {
        guildConfigId: guild.id,
        username: parsed.data.username,
        discordUserId: parsed.data.discordUserId || null,
        birthMonth: parsed.data.birthMonth,
        birthDay: parsed.data.birthDay,
        birthYear: parsed.data.birthYear ?? null,
        timezoneOffset: tzOffset,
        notes: parsed.data.notes ?? null,
        source: 'web_form',
      });

      await logger.info(
        'api',
        'web_submission_saved',
        `Saved member birthday for ${saved.username} via shareable web form`,
        { ownerUid: guild.ownerUid, metadata: { guildConfigId: guild.id, birthdayId: saved.id } }
      );

      res.status(201).json({
        status: 'scheduled',
        message: `You're all set, @${saved.username}! Your birthday (${formattedDate}, ${saved.timezoneLabel}) is scheduled for ${guild.guildName}.`,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to submit birthday.',
      });
    }
  });

  // Rotate a guild's shareable web submission link
  app.post(
    '/api/guilds/:guildConfigId/submission-link/rotate',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      try {
        const updated = await rotateGuildSubmissionSlug(req.user!.uid, guildConfigId);
        if (!updated) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }
        await logger.info(
          'api',
          'submission_link_rotated',
          `Rotated shareable submission link for ${updated.guildName}`,
          { ownerUid: req.user!.uid, metadata: { guildConfigId: updated.id } }
        );
        res.json({ guild: updated });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to rotate link.',
        });
      }
    }
  );

  // Post interactive Discord Button + Modal birthday card to configured channel
  app.post(
    '/api/guilds/:guildConfigId/discord-panel',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const channelId =
          typeof req.body?.channelId === 'string' && req.body.channelId.trim()
            ? req.body.channelId.trim()
            : undefined;
        const origin =
          typeof req.body?.webSubmitUrl === 'string' && /^https?:\/\//i.test(req.body.webSubmitUrl)
            ? req.body.webSubmitUrl.trim()
            : undefined;

        const posted = await postBirthdayPanelToChannel(guild, {
          channelId,
          webSubmitUrl: origin,
        });

        res.json({ posted });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to post Discord birthday card.',
        });
      }
    }
  );

  // Test the Discord native popup modal handler directly from the dashboard
  app.post(
    '/api/guilds/:guildConfigId/discord-modal-test',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      const parsed = discordModalTestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid modal fields.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const result = await processDiscordModalSubmission(guild, parsed.data);
        res.status(result.ok ? 200 : 400).json({ result });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to test Discord modal submission.',
        });
      }
    }
  );

  // List web form submissions awaiting admin review
  app.get(
    '/api/guilds/:guildConfigId/submissions',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      if (!guildConfigId) {
        res.status(400).json({ error: 'Invalid server identifier.' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const statusParam =
          req.query.status === 'pending' ||
          req.query.status === 'approved' ||
          req.query.status === 'rejected'
            ? req.query.status
            : undefined;

        const submissions = await listSubmissionsForGuild(guild.id, statusParam);
        res.json({ submissions });
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to load member submissions.',
        });
      }
    }
  );

  // Approve or reject a pending member submission
  app.post(
    '/api/guilds/:guildConfigId/submissions/:submissionId/review',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const guildConfigId = parsePositiveInt(String(req.params.guildConfigId));
      const submissionId = parsePositiveInt(String(req.params.submissionId));
      if (!guildConfigId || !submissionId) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }

      const parsed = reviewSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
        return;
      }

      try {
        const guild = await getGuildForOwner(req.user!.uid, guildConfigId);
        if (!guild) {
          res.status(404).json({ error: 'Server configuration not found.' });
          return;
        }

        const reviewed = await reviewBirthdaySubmission(
          req.user!.uid,
          guild.id,
          submissionId,
          parsed.data.decision
        );
        if (!reviewed) {
          res.status(404).json({ error: 'Submission not found.' });
          return;
        }

        await logger.info(
          'api',
          `submission_${parsed.data.decision}d`,
          `${parsed.data.decision === 'approve' ? 'Approved' : 'Rejected'} birthday submission for ${reviewed.submission.username}`,
          { ownerUid: req.user!.uid, metadata: { guildConfigId: guild.id, submissionId } }
        );

        res.json(reviewed);
      } catch (error) {
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Unable to review submission.',
        });
      }
    }
  );

  // Query persisted structured service & error logs
  app.get('/api/logs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const level = typeof req.query.level === 'string' ? req.query.level : undefined;
      const service = typeof req.query.service === 'string' ? req.query.service : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const limit =
        typeof req.query.limit === 'string' && /^\d+$/.test(req.query.limit)
          ? Number(req.query.limit)
          : 100;

      const logs = await listServiceLogsForOwner(req.user!.uid, {
        level,
        service,
        search,
        limit,
      });
      res.json({ logs });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to load service logs.',
      });
    }
  });

  // Global Express error handler (sanitized JSON response)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    void logger.error('api', 'unhandled_route_error', err instanceof Error ? err.message : 'Unhandled error', {
      ownerUid: (req as AuthRequest).user?.uid ?? null,
      metadata: { path: req.path, method: req.method },
    });
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
