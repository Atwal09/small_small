const crypto = require('node:crypto');
const express = require('express');
const { requireAuth } = require('../auth');
const { checkRateLimit } = require('../services/redis');
const { detectImageMagicMime } = require('../services/evidenceVault');
const { resolveMediaUrl } = require('../serializers');
const { uploadMediaObject } = require('../services/storage');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rate = await checkRateLimit(`upload:${req.user.id}`, 40, 3600);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many uploads. Please wait before trying again.' });
    }

    const { base64 } = req.body || {};
    if (!base64 || typeof base64 !== 'string') {
      return res.status(400).json({ error: 'Image base64 payload is required.' });
    }

    const cleanBase64 = base64.replace(/^data:image\/[a-z+]+;base64,/i, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length < 32 || buffer.length > 6 * 1024 * 1024) {
      return res
        .status(400)
        .json({ error: 'Image must be between 32 bytes and 6 MB.' });
    }

    const detectedMime = detectImageMagicMime(buffer);
    if (!detectedMime) {
      return res.status(400).json({
        error: 'Unsupported image format. Only valid JPEG, PNG, and WebP images are allowed.',
      });
    }

    const ext = MIME_TO_EXT[detectedMime];
    // Full 128-bit unpredictable UUID without leaking userId in path
    const id = `${crypto.randomUUID()}.${ext}`;

    const stored = await uploadMediaObject({
      id,
      userId: req.user.id,
      mimeType: detectedMime,
      buffer,
    });

    const relativeUrl = stored.relativeUrl || `/uploads/${id}`;
    const url = stored.url || resolveMediaUrl(req, relativeUrl);

    res.status(201).json({
      relativeUrl,
      url,
    });
  }),
);

module.exports = router;
