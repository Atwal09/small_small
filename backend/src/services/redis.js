const Redis = require('ioredis');

let client = null;
const memoryCache = new Map();
const memoryRateLimits = new Map();

function isRedisEnabled() {
  return Boolean(process.env.REDIS_URL);
}

function getRedisClient() {
  if (!process.env.REDIS_URL) return null;
  if (!client) {
    client = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
    client.on('error', (err) => {
      console.warn('[Redis] Connection warning:', err.message);
    });
  }
  return client;
}

async function cacheGetJson(key) {
  const redis = getRedisClient();
  if (redis) {
    const raw = await redis.get(key);
    return raw ? JSON.parse(raw) : null;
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
  if (redis) {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    return;
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

async function cacheDel(key) {
  const redis = getRedisClient();
  if (redis) {
    await redis.del(key);
    return;
  }
  memoryCache.delete(key);
}

/**
 * Simple sliding-window counter backed by Redis INCR+EXPIRE (or memory fallback).
 */
async function checkRateLimit(key, maxRequests, windowSeconds) {
  const redis = getRedisClient();
  if (redis) {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }
    return { allowed: count <= maxRequests, remaining: Math.max(0, maxRequests - count) };
  }

  const now = Date.now();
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

async function closeRedis() {
  if (client) {
    await client.quit().catch(() => {});
    client = null;
  }
}

module.exports = {
  isRedisEnabled,
  getRedisClient,
  cacheGetJson,
  cacheSetJson,
  cacheDel,
  checkRateLimit,
  closeRedis,
};

