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
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Affordating Verification Admin</title>
    <style>
      body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#fdf9f8;color:#1c1515;margin:0;padding:24px}
      .wrap{max-width:1160px;margin:0 auto}
      .hdr{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:20px}
      .badge{background:#ff5459;color:#fff;padding:6px 14px;border-radius:999px;font-weight:800;font-size:13px}
      input,button{font:inherit;padding:9px 14px;border-radius:10px;border:1px solid #eadddd}
      button{background:#a91d2e;color:#fff;border:none;cursor:pointer;font-weight:600}
      button.sec{background:#fdeceb;color:#a91d2e}
      button.warn{background:#dc2626;color:#fff}
      table{width:100%;border-collapse:collapse;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px rgba(28,21,21,0.06)}
      th,td{padding:12px;text-align:left;border-bottom:1px solid #f2e8e8;font-size:13px;vertical-align:top}
      th{background:#fdf2f2;font-weight:700}
      .pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700}
      .VERIFIED{background:#d9fbe8;color:#107a4d}.MANUAL_REVIEW{background:#fef3c7;color:#d97706}.FAILED,.RETRY_REQUIRED{background:#fee2e2;color:#dc2626}
    </style></head><body><div class="wrap">
      <div class="hdr">
        <div><span class="badge">Affordating</span><h2 style="margin:8px 0 0">Biometric Verification & PAD Admin Review</h2></div>
        <div><input id="key" type="password" placeholder="Admin API Key (x-admin-key)" /><button onclick="load()">Load Records</button></div>
      </div>
      <div id="msg" style="margin-bottom:12px;color:#6e6262;font-size:13px"></div>
      <table><thead><tr><th>Verification / User</th><th>Status</th><th>Active Challenges</th><th>Passive PAD & Risks</th><th>Confidence / Retries</th><th>Actions</th></tr></thead><tbody id="rows"></tbody></table>
    </div>
    <script>
      async function load(){
        const key=document.getElementById('key').value.trim();
        const r=await fetch('/api/admin/verifications',{headers:{'x-admin-key':key}});
        const j=await r.json();
        if(!r.ok){document.getElementById('msg').textContent=j.error||'Unauthorized';return;}
        document.getElementById('msg').textContent=j.records.length+' verification records loaded';
        document.getElementById('rows').innerHTML=j.records.map(rec=>\`<tr>
          <td><b>\${rec.verificationId}</b><br/>\${rec.userLabel}<br/><small>User: \${rec.userId} | Declared: \${rec.declaredGender}, \${rec.declaredAge}</small><br/><small>\${new Date(rec.timestamp).toLocaleString()}</small></td>
          <td><span class="pill \${rec.status}">\${rec.status}</span><br/><small>Review: \${rec.manualReviewStatus}</small><br/><small style="color:#dc2626">\${rec.failedReason||''}</small></td>
          <td>\${(rec.activeChallengeResults||[]).map(c=>\`<div>\${c.type}: <b>\${c.completed?'PASS':'FAIL'}</b> (\${c.confirmingFrames}f)</div>\`).join('')||'-'}</td>
          <td>PAD Model: \${rec.padResult?.padModelLoaded?'Loaded':'Not Loaded'}<br/>Live Conf: \${rec.padResult?.liveConfidence ?? '-'}<br/>Risks: \${(rec.riskIndicators||[]).join(', ')||'None'}<br/>Suspicious: \${(rec.suspiciousIndicators||[]).join(', ')||'None'}</td>
          <td>Score: <b>\${rec.confidenceScore}</b><br/>Retries: \${rec.retryCount}</td>
          <td><div style="display:flex;flex-direction:column;gap:6px">
            <button onclick="decide('\${rec.verificationId}','approve')">Approve</button>
            <button class="sec" onclick="decide('\${rec.verificationId}','request_reverification')">Re-verify</button>
            <button class="warn" onclick="decide('\${rec.verificationId}','reject')">Reject</button>
          </div></td>
        </tr>\`).join('');
      }
      async function decide(id,decision){
        const key=document.getElementById('key').value.trim();
        const reason=prompt('Audit reason for '+decision+':','')||'';
        const r=await fetch('/api/admin/verifications/'+encodeURIComponent(id)+'/decision',{
          method:'POST',headers:{'Content-Type':'application/json','x-admin-key':key},body:JSON.stringify({decision,reason})
        });
        const j=await r.json();
        if(!r.ok){alert(j.error||'Failed');return;}
        load();
      }
    </script></body></html>`);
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
