import { db } from '../db/index.ts';
import { serviceLogs } from '../db/schema.ts';

export type LogLevel = 'info' | 'warn' | 'error';
export type LogServiceName =
  | 'api'
  | 'database'
  | 'redis'
  | 'discord_bot'
  | 'scheduler'
  | 'auth'
  | 'import';

export interface LogEntryInput {
  ownerUid?: string | null;
  level: LogLevel;
  service: LogServiceName;
  action: string;
  message: string;
  metadata?: Record<string, unknown>;
  durationMs?: number;
}

const SENSITIVE_KEY_PATTERN = /(token|secret|password|authorization|cookie|key)/i;

export function sanitizeMetadata(
  input?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!input) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      cleaned[k] = '[REDACTED]';
    } else if (v instanceof Error) {
      cleaned[k] = { name: v.name, message: v.message };
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      cleaned[k] = sanitizeMetadata(v as Record<string, unknown>);
    } else {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

class ServiceLogger {
  private persistEnabled = process.env.NODE_ENV !== 'test' && !process.env.VITEST;

  setPersistEnabled(enabled: boolean): void {
    this.persistEnabled = enabled;
  }

  async log(entry: LogEntryInput): Promise<void> {
    const safeMeta = sanitizeMetadata(entry.metadata);
    const payload = {
      timestamp: new Date().toISOString(),
      level: entry.level,
      service: entry.service,
      action: entry.action,
      message: entry.message,
      durationMs: entry.durationMs,
      ...(safeMeta ? { metadata: safeMeta } : {}),
    };

    if (entry.level === 'error') {
      console.error(JSON.stringify(payload));
    } else if (entry.level === 'warn') {
      console.warn(JSON.stringify(payload));
    } else {
      console.log(JSON.stringify(payload));
    }

    if (!this.persistEnabled) {
      return;
    }

    try {
      await db.insert(serviceLogs).values({
        ownerUid: entry.ownerUid ?? null,
        level: entry.level,
        service: entry.service,
        action: entry.action,
        message: entry.message.slice(0, 1000),
        metadata: safeMeta ? JSON.stringify(safeMeta).slice(0, 4000) : null,
        durationMs: entry.durationMs ?? null,
      });
    } catch (dbErr) {
      // Never allow logging failures to cascade into request failures
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          service: 'database',
          action: 'service_log_persist_failed',
          message: dbErr instanceof Error ? dbErr.message : 'Unknown log persistence error',
        })
      );
    }
  }

  info(
    service: LogServiceName,
    action: string,
    message: string,
    opts?: { ownerUid?: string | null; metadata?: Record<string, unknown>; durationMs?: number }
  ): Promise<void> {
    return this.log({ level: 'info', service, action, message, ...opts });
  }

  warn(
    service: LogServiceName,
    action: string,
    message: string,
    opts?: { ownerUid?: string | null; metadata?: Record<string, unknown>; durationMs?: number }
  ): Promise<void> {
    return this.log({ level: 'warn', service, action, message, ...opts });
  }

  error(
    service: LogServiceName,
    action: string,
    message: string,
    opts?: { ownerUid?: string | null; metadata?: Record<string, unknown>; durationMs?: number }
  ): Promise<void> {
    return this.log({ level: 'error', service, action, message, ...opts });
  }
}

export const logger = new ServiceLogger();
