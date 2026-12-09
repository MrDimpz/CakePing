import Redis from 'ioredis';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

export interface CacheStats {
  backend: 'redis' | 'memory';
  connected: boolean;
  hits: number;
  misses: number;
  keys: number;
}

export class CacheService {
  private redis: Redis | null = null;
  private redisReady = false;
  private memoryStore = new Map<string, MemoryEntry>();
  private hits = 0;
  private misses = 0;
  private readonly maxMemoryKeys = 2000;

  constructor(redisUrl?: string) {
    const url = redisUrl ?? process.env.REDIS_URL;
    if (url && url.trim().length > 0) {
      try {
        this.redis = new Redis(url, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          connectTimeout: 3000,
          retryStrategy: () => null,
        });

        this.redis.on('ready', () => {
          this.redisReady = true;
        });

        this.redis.on('error', (err) => {
          this.redisReady = false;
          console.warn('Redis unavailable, falling back to in-memory cache:', err.message);
        });

        this.redis.on('close', () => {
          this.redisReady = false;
        });

        // Attempt a single non-blocking connect on startup if REDIS_URL was explicitly provided.
        this.redis.connect().catch((err) => {
          this.redisReady = false;
          console.warn('Redis initial connect skipped, using in-memory cache:', err.message);
        });
      } catch (err) {
        console.warn('Redis client initialization failed, using in-memory cache:', err);
        this.redis = null;
      }
    }
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, entry] of this.memoryStore.entries()) {
      if (entry.expiresAt <= now) {
        this.memoryStore.delete(k);
      }
    }
  }

  private evictIfFull(): void {
    if (this.memoryStore.size >= this.maxMemoryKeys) {
      this.pruneExpired();
      if (this.memoryStore.size >= this.maxMemoryKeys) {
        const firstKey = this.memoryStore.keys().next().value;
        if (firstKey !== undefined) {
          this.memoryStore.delete(firstKey);
        }
      }
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.redis && this.redisReady) {
      try {
        const raw = await this.redis.get(key);
        if (raw === null) {
          this.misses += 1;
          return null;
        }
        this.hits += 1;
        return JSON.parse(raw) as T;
      } catch {
        this.redisReady = false;
      }
    }

    const entry = this.memoryStore.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (entry.expiresAt <= Date.now()) {
      this.memoryStore.delete(key);
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    return JSON.parse(entry.value) as T;
  }

  async set<T>(key: string, value: T, ttlSeconds = 120): Promise<void> {
    const serialized = JSON.stringify(value);
    if (this.redis && this.redisReady) {
      try {
        await this.redis.set(key, serialized, 'EX', Math.max(1, Math.floor(ttlSeconds)));
        return;
      } catch {
        this.redisReady = false;
      }
    }

    this.evictIfFull();
    this.memoryStore.set(key, {
      value: serialized,
      expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
    });
  }

  async del(key: string): Promise<void> {
    if (this.redis && this.redisReady) {
      try {
        await this.redis.del(key);
      } catch {
        this.redisReady = false;
      }
    }
    this.memoryStore.delete(key);
  }

  async delByPrefix(prefix: string): Promise<void> {
    if (this.redis && this.redisReady) {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await this.redis.scan(
            cursor,
            'MATCH',
            `${prefix}*`,
            'COUNT',
            100
          );
          cursor = nextCursor;
          if (keys.length > 0) {
            await this.redis.del(...keys);
          }
        } while (cursor !== '0');
      } catch {
        this.redisReady = false;
      }
    }

    for (const key of Array.from(this.memoryStore.keys())) {
      if (key.startsWith(prefix)) {
        this.memoryStore.delete(key);
      }
    }
  }

  async getOrSet<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }
    const fresh = await fetcher();
    await this.set(key, fresh, ttlSeconds);
    return fresh;
  }

  getStats(): CacheStats {
    this.pruneExpired();
    return {
      backend: this.redis && this.redisReady ? 'redis' : 'memory',
      connected: this.redis ? this.redisReady : true,
      hits: this.hits,
      misses: this.misses,
      keys: this.memoryStore.size,
    };
  }

  async close(): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
      this.redisReady = false;
    }
    this.memoryStore.clear();
  }
}

export const cacheService = new CacheService();
