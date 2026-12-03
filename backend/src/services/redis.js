const Redis = require('ioredis');

let client = null;
const extraConnections = new Set();
const memoryCache = new Map();
const memoryRateLimits = new Map();

function isRedisEnabled() {
  return Boolean(process.env.REDIS_URL);
}

function buildRedisOptions(url, overrides = {}) {
  const isTls = String(url || '').startsWith('rediss://');
  const strictTls =
    Boolean(process.env.REDIS_CA_CERT || process.env.REDIS_SSL_STRICT === 'true') &&
    process.env.REDIS_SSL_REJECT_UNAUTHORIZED !== 'false';
  return {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
    ...(isTls
      ? {
          tls: {
            rejectUnauthorized: strictTls,
            ...(process.env.REDIS_CA_CERT ? { ca: process.env.REDIS_CA_CERT } : {}),
          },
        }
      : {}),
    ...overrides,
  };
}

function createRedisConnection(overrides = {}) {
  if (!process.env.REDIS_URL) return null;
  const conn = new Redis(
    process.env.REDIS_URL,
    buildRedisOptions(process.env.REDIS_URL, overrides),
  );
  conn.on('error', (err) => {
    console.warn('[Redis] Connection warning:', err.message);
  });
  extraConnections.add(conn);
  return conn;
}

function getRedisClient() {
  if (!process.env.REDIS_URL) return null;
  if (!client) {
    client = new Redis(
      process.env.REDIS_URL,
      buildRedisOptions(process.env.REDIS_URL),
    );
    client.on('error', (err) => {
      console.warn('[Redis] Connection warning:', err.message);
    });
  }
  return client;
}

function isRedisReady(redis) {
  return Boolean(redis && redis.status === 'ready');
}

async function cacheGetJson(key) {
  const redis = getRedisClient();
  if (isRedisReady(redis)) {
    try {
      const raw = await redis.get(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      // Fallback cleanly to memory cache
    }
  }
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

async function cacheSetJson(key, value, ttlSeconds = 60) {
  const redis = getRedisClient();
  if (isRedisReady(redis)) {
    try {
      await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      return;
    } catch {
      // Fallback cleanly to memory cache
    }
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

async function cacheDel(key) {
  memoryCache.delete(key);
  const redis = getRedisClient();
  if (isRedisReady(redis)) {
    await redis.del(key).catch(() => {});
  }
}

async function cacheDelPrefix(prefix) {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
  const redis = getRedisClient();
  if (!isRedisReady(redis)) return;

  try {
    let cursor = '0';
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        'MATCH',
        `${prefix}*`,
        'COUNT',
        50,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
  } catch {
    // Non-fatal cache invalidation failure
  }
}

/**
 * Sliding/fixed window counter backed by Redis INCR+EXPIRE (with memory fallback).
 */
async function checkRateLimit(key, maxRequests, windowSeconds) {
  const redis = getRedisClient();
  if (isRedisReady(redis)) {
    try {
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }
      return {
        allowed: count <= maxRequests,
        remaining: Math.max(0, maxRequests - count),
      };
    } catch {
      // Fallback to in-memory limiter if Redis blips
    }
  }

  const now = Date.now();
  if (memoryRateLimits.size > 2000) {
    for (const [k, v] of memoryRateLimits.entries()) {
      if (v.expiresAt < now) memoryRateLimits.delete(k);
    }
  }
  const entry = memoryRateLimits.get(key);
  if (!entry || entry.expiresAt < now) {
    memoryRateLimits.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
    return { allowed: true, remaining: maxRequests - 1 };
  }
  entry.count += 1;
  return {
    allowed: entry.count <= maxRequests,
    remaining: Math.max(0, maxRequests - entry.count),
  };
}

async function pingRedis(timeoutMs = 1500) {
  const redis = getRedisClient();
  if (!redis || redis.status !== 'ready') {
    throw new Error(`Redis not ready (status: ${redis?.status || 'uninitialized'})`);
  }
  const t0 = Date.now();
  await Promise.race([
    redis.ping(),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), timeoutMs)),
  ]);
  return Date.now() - t0;
}

async function closeRedis() {
  if (client) {
    await client.quit().catch(() => {});
    client = null;
  }
  for (const conn of extraConnections) {
    await conn.quit().catch(() => {});
  }
  extraConnections.clear();
}

module.exports = {
  isRedisEnabled,
  isRedisReady,
  getRedisClient,
  createRedisConnection,
  cacheGetJson,
  cacheSetJson,
  cacheDel,
  cacheDelPrefix,
  checkRateLimit,
  pingRedis,
  closeRedis,
};
