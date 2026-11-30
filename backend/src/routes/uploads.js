const crypto = require('node:crypto');
const express = require('express');
const { requireAuth } = require('../auth');
const { resolveMediaUrl } = require('../serializers');
const { uploadMediaObject } = require('../services/storage');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { base64, mimeType } = req.body || {};
    if (!base64 || typeof base64 !== 'string') {
      return res.status(400).json({ error: 'Image base64 payload is required.' });
    }

    const cleanBase64 = base64.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
      return res
        .status(400)
        .json({ error: 'Image must be between 1 byte and 6 MB.' });
    }

    const safeMime = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
    const ext = safeMime === 'image/png' ? 'png' : 'jpg';
    const id = `${req.user.id}_${crypto.randomUUID().slice(0, 8)}.${ext}`;

    const stored = await uploadMediaObject({
      id,
      userId: req.user.id,
      mimeType: safeMime,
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
