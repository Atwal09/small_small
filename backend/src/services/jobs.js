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

async function enqueuePushNotification(userId, payload) {
  if (queue) {
    try {
      await queue.add(
        'send-push',
        { userId, ...payload },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: true,
          removeOnFail: 50,
        },
      );
      return;
    } catch (err) {
      console.warn('[Jobs] Enqueue failed, falling back to direct send:', err.message);
    }
  }
  sendPushToUser(userId, payload).catch((err) => {
    console.warn('[Push fallback]', err.message);
  });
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
  closeJobs,
};
