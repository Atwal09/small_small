const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

router.post(
  '/register',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { token, platform = 'android' } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Device push token is required.' });
    }
    await getStore().saveDeviceToken({
      userId: req.user.id,
      token: token.trim(),
      platform,
    });
    res.json({ ok: true });
  }),
);

router.delete(
  '/register',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { token } = req.body || {};
    if (token && typeof token === 'string') {
      await getStore().removeDeviceToken(token.trim());
    }
    res.json({ ok: true });
  }),
);

module.exports = router;

