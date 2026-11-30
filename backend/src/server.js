const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const express = require('express');
const cors = require('cors');
const { initSocketIo, closeSocketIo } = require('./realtime');
const { initDb, isUsingPostgres } = require('./db');
const { isRedisEnabled, closeRedis } = require('./services/redis');
const { initJobs, closeJobs } = require('./services/jobs');
const { isFcmConfigured } = require('./services/fcm');
const { isS3Enabled, getMediaObject } = require('./services/storage');
const { getMailProvider } = require('./services/mailer');
const { asyncHandler } = require('./asyncHandler');

const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const discoverRoutes = require('./routes/discover');
const connectionsRoutes = require('./routes/connections');
const messagesRoutes = require('./routes/messages');
const exploreRoutes = require('./routes/explore');
const safetyRoutes = require('./routes/safety');
const uploadsRoutes = require('./routes/uploads');
const notificationsRoutes = require('./routes/notifications');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  app.use(
    cors(
      allowedOrigins
        ? { origin: allowedOrigins, credentials: true }
        : undefined,
    ),
  );
  app.use(express.json({ limit: '10mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'affordating-api',
      stack: {
        database: isUsingPostgres() ? 'postgresql+postgis' : 'local-json',
        cacheAndJobs: isRedisEnabled() ? 'redis+bullmq' : 'in-memory',
        realtime: 'socket.io',
        pushNotifications: isFcmConfigured() ? 'fcm' : 'dev-log',
        mediaStorage: isS3Enabled() ? 's3' : 'db-media',
        emailDelivery: getMailProvider(),
        googleOAuth:
          Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      },
      timestamp: Date.now(),
    });
  });

  app.get(
    '/uploads/:id',
    asyncHandler(async (req, res) => {
      const media = await getMediaObject(req.params.id);
      if (!media) {
        return res.status(404).json({ error: 'Media not found.' });
      }
      res.setHeader('Content-Type', media.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(media.data);
    }),
  );

  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/settings', profileRoutes);
  app.use('/api/discover', discoverRoutes);
  app.use('/api/connections', connectionsRoutes);
  app.use('/api/messages', messagesRoutes);
  app.use('/api/explore', exploreRoutes);
  app.use('/api/safety', safetyRoutes);
  app.use('/api/uploads', uploadsRoutes);
  app.use('/api/notifications', notificationsRoutes);

  app.use((err, _req, res, _next) => {
    console.error('[API Error]', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

async function startServer(port = Number(process.env.PORT || 8787)) {
  await initDb();
  initJobs();

  const app = createApp();
  const server = http.createServer(app);
  const io = initSocketIo(
    server,
    process.env.ALLOWED_ORIGINS
      ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim())
      : '*',
  );

  return new Promise((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      const addr = server.address();
      const dbType = isUsingPostgres() ? 'PostgreSQL+PostGIS' : 'Local JSON fallback';
      const cacheType = isRedisEnabled() ? 'Redis+BullMQ' : 'In-memory';
      const storageType = isS3Enabled() ? 'S3' : 'DB media';
      console.log(
        `Affordating API listening on http://localhost:${addr.port} [DB: ${dbType} | Queue: ${cacheType} | RT: Socket.IO | Media: ${storageType}]`,
      );
      const nets = os.networkInterfaces();
      for (const list of Object.values(nets)) {
        for (const net of list || []) {
          if (net.family === 'IPv4' && !net.internal) {
            console.log(`  LAN URL (for phone/APK): http://${net.address}:${addr.port}`);
          }
        }
      }
      resolve({
        app,
        server,
        io,
        port: addr.port,
        closeAll: async () => {
          closeSocketIo();
          await closeJobs();
          await closeRedis();
          server.closeAllConnections?.();
          await new Promise((r) => server.close(r));
        },
      });
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start Affordating API:', err);
    process.exit(1);
  });
}

module.exports = {
  createApp,
  startServer,
};
