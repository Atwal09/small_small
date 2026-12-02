const { Queue, Worker } = require('bullmq');
const { createRedisConnection, getRedisClient, isRedisEnabled } = require('./redis');
const { sendPushToUser } = require('./fcm');

let queue = null;
let worker = null;
let workerConnection = null;
let cleanupTimer = null;

async function runRetentionSweep() {
  try {
    const { getStore } = require('../db');
    const { purgeExpiredEvidenceFrames } = require('./evidenceVault');
    const { createInAppNotification } = require('../stores/adminStore');
    const { emitToUser, emitToAdmins } = require('../realtime');
    const crypto = require('node:crypto');

    const purgedVerifs = await purgeExpiredEvidenceFrames().catch(() => []);
    if (purgedVerifs.length > 0) {
      emitToAdmins('admin:verifications:updated', { purged: purgedVerifs });
    }

    const store = getStore();
    await store.init();
    const now = Date.now();

    // Notify owners once when their Story or Hangout times out (enters 3-day archive)
    const stories = await store.getActiveStories(0).catch(() => []);
    for (const s of stories) {
      if (s.expiryNotified) continue;
      const owner = await store.getUserById(s.userId);
      const expHours = Number(owner?.safetySettings?.storyExpiryHours || 24);
      const expiresAt = s.expiresAt || s.createdAt + expHours * 3600 * 1000;
      if (now >= expiresAt) {
        await store.markStoryExpiryNotified(s.id).catch(() => {});
        await createInAppNotification({
          id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
          userId: s.userId,
          title: 'Story Timed Out & Archived',
          body: 'Your story has ended and moved to your 3-day archive before automatic deletion.',
          deepLink: '/(tabs)/explore',
          category: 'system',
          createdAt: now,
        }).catch(() => {});
        emitToUser(s.userId, 'story:expired', { storyId: s.id });
      }
    }

    const hangouts = await store.getHangouts().catch(() => []);
    for (const h of hangouts) {
      if (h.expiryNotified || !h.expiresAt || now < h.expiresAt) continue;
      await store.markHangoutExpiryNotified(h.id).catch(() => {});
      await createInAppNotification({
        id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
        userId: h.hostId,
        title: 'Hangout Ended & Archived',
        body: `"${h.title}" reached its end time and is archived for 3 days.`,
        deepLink: '/(tabs)/explore',
        category: 'system',
        createdAt: now,
      }).catch(() => {});
      emitToUser(h.hostId, 'hangout:expired', { hangoutId: h.id });
    }

    if (typeof store.purgeExpiredContent === 'function') {
      await store.purgeExpiredContent().catch(() => {});
    }
  } catch (err) {
    console.warn('[RetentionSweep] Warning:', err.message);
  }
}

function initJobs() {
  if (!cleanupTimer) {
    cleanupTimer = setInterval(() => {
      void runRetentionSweep();
    }, 10 * 60 * 1000);
    if (typeof cleanupTimer.unref === 'function') {
      cleanupTimer.unref();
    }
  }
  if (!isRedisEnabled()) return;
  if (queue) return;

  const queueConnection = getRedisClient();
  workerConnection = createRedisConnection();

  queue = new Queue('affordating-jobs', { connection: queueConnection });

  worker = new Worker(
    'affordating-jobs',
    async (job) => {
      if (job.name === 'send-push') {
        const { userId, title, body, data } = job.data;
        await sendPushToUser(userId, { title, body, data });
      } else if (job.name === 'send-campaign') {
        const { executeCampaignDelivery } = require('./campaignRunner');
        await executeCampaignDelivery(job.data.campaignId);
      }
    },
    {
      connection: workerConnection,
      concurrency: 5,
      // Friendly defaults for hosted Redis (e.g. Upstash free tier)
      drainDelay: 10,
      stalledInterval: 120000,
    },
  );

  worker.on('failed', (job, err) => {
    console.warn(`[Jobs] Job ${job?.name} failed:`, err.message);
  });
  worker.on('error', (err) => {
    console.warn('[Jobs] Worker warning:', err.message);
  });
}

function enqueuePushNotification(userId, payload) {
  if (queue) {
    const enqueuePromise = queue.add(
      'send-push',
      { userId, ...payload },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: true,
        removeOnFail: 50,
      },
    );
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Push enqueue timeout')), 1500),
    );
    Promise.race([enqueuePromise, timeoutPromise]).catch((err) => {
      console.warn('[Jobs] Enqueue fallback:', err.message);
      sendPushToUser(userId, payload).catch(() => {});
    });
    return;
  }
  sendPushToUser(userId, payload).catch((err) => {
    console.warn('[Push fallback]', err.message);
  });
}

function enqueueCampaignJob(campaignId, delayMs = 0) {
  const { executeCampaignDelivery } = require('./campaignRunner');
  if (queue) {
    queue
      .add(
        'send-campaign',
        { campaignId },
        {
          jobId: `campaign_${campaignId}`,
          delay: Math.max(0, Number(delayMs) || 0),
          attempts: 2,
          removeOnComplete: true,
        },
      )
      .catch(() => {
        if (delayMs <= 0) {
          executeCampaignDelivery(campaignId).catch(() => {});
        } else {
          setTimeout(() => executeCampaignDelivery(campaignId).catch(() => {}), delayMs);
        }
      });
    return;
  }
  if (delayMs <= 0) {
    setImmediate(() => executeCampaignDelivery(campaignId).catch(() => {}));
  } else {
    setTimeout(() => executeCampaignDelivery(campaignId).catch(() => {}), delayMs);
  }
}

async function closeJobs() {
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = null;
  }
  if (worker) {
    await worker.close().catch(() => {});
    worker = null;
  }
  if (queue) {
    await queue.close().catch(() => {});
    queue = null;
  }
  if (workerConnection) {
    await workerConnection.quit().catch(() => {});
    workerConnection = null;
  }
}

module.exports = {
  initJobs,
  runRetentionSweep,
  enqueuePushNotification,
  enqueueCampaignJob,
  closeJobs,
};
