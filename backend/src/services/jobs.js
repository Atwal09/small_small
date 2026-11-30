const { Queue, Worker } = require('bullmq');
const { getRedisClient, isRedisEnabled } = require('./redis');
const { sendPushToUser } = require('./fcm');

let queue = null;
let worker = null;

function initJobs() {
  if (!isRedisEnabled()) return;
  if (queue) return;

  const connection = getRedisClient();
  queue = new Queue('affordating-jobs', { connection });

  worker = new Worker(
    'affordating-jobs',
    async (job) => {
      if (job.name === 'send-push') {
        const { userId, title, body, data } = job.data;
        await sendPushToUser(userId, { title, body, data });
      }
    },
    { connection },
  );

  worker.on('failed', (job, err) => {
    console.warn(`[Jobs] Job ${job?.name} failed:`, err.message);
  });
}

async function enqueuePushNotification(userId, payload) {
  if (queue) {
    await queue.add(
      'send-push',
      { userId, ...payload },
      { attempts: 3, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: true },
    );
    return;
  }
  // Immediate async fallback when Redis/BullMQ is not configured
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
}

module.exports = {
  initJobs,
  enqueuePushNotification,
  closeJobs,
};

