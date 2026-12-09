import { describe, expect, it } from 'vitest';
import { CacheService } from '../src/services/cache.ts';
import {
  issueJwtSession,
  revokeJwtSession,
  verifyJwtSession,
} from '../src/services/jwtSession.ts';
import { sanitizeMetadata } from '../src/services/logger.ts';

describe('CacheService (Redis with memory fallback)', () => {
  it('stores, retrieves, expires, and invalidates entries by prefix', async () => {
    const cache = new CacheService('');
    await cache.set('guild:1:birthdays', [{ username: 'alice' }], 60);
    await cache.set('guild:1:config', { guildName: 'HQ' }, 60);
    await cache.set('guild:2:birthdays', [{ username: 'bob' }], 60);

    const hit = await cache.get<Array<{ username: string }>>('guild:1:birthdays');
    expect(hit).toEqual([{ username: 'alice' }]);

    await cache.delByPrefix('guild:1:');
    expect(await cache.get('guild:1:birthdays')).toBeNull();
    expect(await cache.get('guild:1:config')).toBeNull();
    expect(await cache.get('guild:2:birthdays')).toEqual([{ username: 'bob' }]);

    const stats = cache.getStats();
    expect(stats.backend).toBe('memory');
    expect(stats.hits).toBeGreaterThanOrEqual(2);
    expect(stats.misses).toBeGreaterThanOrEqual(2);
    await cache.close();
  });

  it('uses getOrSet to memoize repeated queries', async () => {
    const cache = new CacheService('');
    let fetchCount = 0;
    const fetcher = async () => {
      fetchCount += 1;
      return { total: 42 };
    };

    const first = await cache.getOrSet('memo:key', 60, fetcher);
    const second = await cache.getOrSet('memo:key', 60, fetcher);
    expect(first).toEqual({ total: 42 });
    expect(second).toEqual({ total: 42 });
    expect(fetchCount).toBe(1);
    await cache.close();
  });
});

describe('JWT session management', () => {
  it('issues, verifies, and revokes JWT sessions', async () => {
    const issued = issueJwtSession({
      uid: 'uid_test_123',
      email: 'admin@example.com',
      displayName: 'Test Admin',
      role: 'admin',
    });

    const verified = await verifyJwtSession(issued.token);
    expect(verified.sub).toBe('uid_test_123');
    expect(verified.email).toBe('admin@example.com');
    expect(verified.jti).toBe(issued.sessionId);

    await revokeJwtSession(issued.sessionId, 120);
    await expect(verifyJwtSession(issued.token)).rejects.toThrow(/revoked/i);
  });
});

describe('ServiceLogger metadata sanitization', () => {
  it('redacts sensitive keys before persisting or printing logs', () => {
    const sanitized = sanitizeMetadata({
      guildId: '12345',
      authorization: 'Bearer secret_jwt',
      discordToken: 'bot_token_123',
      nested: {
        apiKey: 'secret',
        safeField: 'visible',
      },
    });

    expect(sanitized).toEqual({
      guildId: '12345',
      authorization: '[REDACTED]',
      discordToken: '[REDACTED]',
      nested: {
        apiKey: '[REDACTED]',
        safeField: 'visible',
      },
    });
  });
});
