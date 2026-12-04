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
const verificationRoutes = require('./routes/verification');
const adminAuthRoutes = require('./routes/adminAuth');
const adminCampaignRoutes = require('./routes/adminCampaigns');
const adminRoutes = require('./routes/admin');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  if (process.env.NODE_ENV === 'production' && !allowedOrigins) {
    console.warn('[Security] ALLOWED_ORIGINS is not configured in production; restricting CORS.');
  }
  app.use(
    cors(
      allowedOrigins
        ? { origin: allowedOrigins, credentials: true }
        : process.env.NODE_ENV === 'production'
          ? { origin: ['https://affordating.workforme.space', 'https://admin.workforme.space'], credentials: true }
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
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(media.data);
    }),
  );

  app.get('/terms', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Affordating Terms of Service</title></head>
    <body style="font-family:-apple-system,sans-serif;max-width:720px;margin:0 auto;padding:28px 20px;background:#fdf9f8;color:#1c1515;line-height:1.6">
      <div style="display:inline-block;background:#ff5459;color:#fff;font-weight:800;padding:6px 14px;border-radius:999px">Affordating</div>
      <h1>Terms of Service</h1>
      <p>Effective November 2026 • Domain: workforme.space</p>
      <h3>1. Eligibility</h3>
      <p>You must be at least 18 years old to register or participate in Discover, Blind Date, or Hangouts.</p>
      <h3>2. Respectful Conduct</h3>
      <p>Harassment, spam, impersonation, automated scraping, or unsafe behavior results in account suspension.</p>
      <h3>3. Safety & Real-Life Hangouts</h3>
      <p>Always meet in public places and inform a trusted friend. Affordating does not share your exact GPS coordinates publicly.</p>
      <p style="margin-top:28px;color:#6e6262">Questions? Contact support@workforme.space</p>
    </body></html>`);
  });

  app.get('/privacy', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Affordating Privacy Policy</title></head>
    <body style="font-family:-apple-system,sans-serif;max-width:720px;margin:0 auto;padding:28px 20px;background:#fdf9f8;color:#1c1515;line-height:1.6">
      <div style="display:inline-block;background:#ff5459;color:#fff;font-weight:800;padding:6px 14px;border-radius:999px">Affordating</div>
      <h1>Privacy Policy</h1>
      <p>Effective November 2026 • Domain: workforme.space</p>
      <h3>1. Data We Collect</h3>
      <p>Account email, profile info, photos you upload, approximate city coordinates, and match/message activity.</p>
      <h3>2. Location Privacy</h3>
      <p>Other users only see approximate distance (km) or city/neighborhood when enabled—never raw GPS coordinates.</p>
      <h3>3. Selfies & Verification</h3>
      <p>Liveness checks confirm profile authenticity and are never displayed publicly without your choice.</p>
      <h3>4. Account Control & Deletion</h3>
      <p>You may deactivate (recover anytime by signing back in) or permanently delete your account in Settings → Account Settings.</p>
      <p style="margin-top:28px;color:#6e6262">Privacy requests: support@workforme.space</p>
    </body></html>`);
  });

  app.get('/guidelines', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Affordating Community Guidelines</title></head>
    <body style="font-family:-apple-system,sans-serif;max-width:720px;margin:0 auto;padding:28px 20px;background:#fdf9f8;color:#1c1515;line-height:1.6">
      <div style="display:inline-block;background:#ff5459;color:#fff;font-weight:800;padding:6px 14px;border-radius:999px">Affordating</div>
      <h1>Community Guidelines</h1>
      <ul><li>Use real, recent photos of yourself.</li><li>No hate speech, spam links, or solicitation.</li><li>Honor boundaries—blocking & reporting tools are available on every profile, chat, hangout, and story.</li></ul>
    </body></html>`);
  });

  app.get('/admin', (_req, res) => {
    const adminPortal = process.env.ADMIN_PANEL_URL || 'https://admin.workforme.space';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Affordating Admin Portal</title></head>` +
        `<body style="font-family:-apple-system,sans-serif;max-width:520px;margin:64px auto;padding:24px;text-align:center;color:#1c1515">` +
        `<h2>Affordating Admin Console Moved</h2>` +
        `<p>Use the authenticated Next.js RBAC Admin Console at <a href="${adminPortal}">${adminPortal}</a>.</p>` +
        `</body></html>`,
    );
  });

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
  app.use('/api/verification', verificationRoutes);
  app.use('/api/admin/auth', adminAuthRoutes);
  app.use('/api/admin', adminCampaignRoutes);
  app.use('/api/admin', adminRoutes);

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
  const socketOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : process.env.NODE_ENV === 'production'
      ? ['https://api.affordating.co', 'https://admin.affordating.co']
      : '*';
  const io = initSocketIo(server, socketOrigins);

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
