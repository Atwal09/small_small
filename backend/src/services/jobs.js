const { Queue, Worker } = require('bullmq');
const { createRedisConnection, getRedisClient, isRedisEnabled } = require('./redis');
const { sendPushToUser } = require('./fcm');

let queue = null;
let worker = null;
let workerConnection = null;

function initJobs() {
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
  enqueuePushNotification,
  enqueueCampaignJob,
  closeJobs,
};
