const crypto = require('node:crypto');
const express = require('express');
const { authenticateAdmin, requireRole } = require('../middleware/adminAuth');
const { evaluateAudience } = require('../services/audienceEngine');
const { enqueueCampaignJob } = require('../services/jobs');
const {
  appendAdminAuditLog,
  getCampaignById,
  listCampaigns,
  listSavedAudiences,
  saveAudience,
  saveCampaign,
} = require('../stores/adminStore');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

router.use(authenticateAdmin);

router.get(
  '/audiences',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (_req, res) => {
    const audiences = await listSavedAudiences();
    res.json({ audiences });
  }),
);

router.post(
  '/audiences/preview',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (req, res) => {
    const { rules = {}, promotional = true } = req.body || {};
    const preview = await evaluateAudience(rules, {
      respectNotificationPrefs: promotional,
      promotional,
    });
    res.json({
      totalUsers: preview.totalUsers,
      eligibleCount: preview.eligibleCount,
      excludedCount: preview.excludedCount,
      excludedBreakdown: preview.excludedBreakdown,
      sampleRecipients: preview.sampleRecipients,
    });
  }),
);

router.post(
  '/audiences',
  requireRole(['moderator', 'support_admin']),
  asyncHandler(async (req, res) => {
    const { name, rules = {}, rulesSummary = '' } = req.body || {};
    if (!name) {
      return res.status(400).json({ error: 'Audience name is required.' });
    }
    const preview = await evaluateAudience(rules);
    const audience = await saveAudience({
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      name: String(name).trim(),
      rules,
      rulesSummary: String(rulesSummary || 'Custom rule segment'),
      lastEligibleCount: preview.eligibleCount,
      createdBy: req.adminActor.id,
      updatedAt: Date.now(),
    });
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'AUDIENCE_SAVED',
      targetResource: `audience:${audience.id}`,
      newValue: { name: audience.name, eligibleCount: audience.lastEligibleCount },
      ipAddress: req.ip || '',
    });
    res.status(201).json({ audience });
  }),
);

router.get(
  '/campaigns',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (_req, res) => {
    const campaigns = await listCampaigns();
    res.json({ campaigns });
  }),
);

router.post(
  '/campaigns',
  requireRole(['moderator', 'support_admin']),
  asyncHandler(async (req, res) => {
    const {
      name,
      title,
      body,
      imageUrl,
      deepLink,
      channel = 'both',
      audienceId,
      rules = {},
      scheduledFor,
      promotional = true,
    } = req.body || {};

    if (!name || !title || !body) {
      return res.status(400).json({
        error: 'Campaign name, notification title, and message body are required.',
      });
    }

    const preview = await evaluateAudience(rules, {
      respectNotificationPrefs: promotional,
      promotional,
    });

    const now = Date.now();
    const isScheduled = scheduledFor && Number(scheduledFor) > now;
    const campaign = await saveCampaign({
      id: `cmp_${crypto.randomUUID().slice(0, 8)}`,
      name: String(name).trim(),
      title: String(title).trim(),
      body: String(body).trim(),
      imageUrl: imageUrl ? String(imageUrl).trim() : undefined,
      deepLink: deepLink ? String(deepLink).trim() : '/(tabs)/discover',
      channel,
      audienceId: audienceId || undefined,
      rules,
      status: isScheduled ? 'scheduled' : 'sending',
      scheduledFor: isScheduled ? Number(scheduledFor) : null,
      eligibleCount: preview.eligibleCount,
      deliveredCount: 0,
      failedCount: 0,
      openedCount: 0,
      clickedCount: 0,
      createdBy: req.adminActor.id,
      createdAt: now,
      sentAt: null,
    });

    const delayMs = isScheduled ? Number(scheduledFor) - now : 0;
    enqueueCampaignJob(campaign.id, delayMs);

    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: isScheduled ? 'CAMPAIGN_SCHEDULED' : 'CAMPAIGN_LAUNCHED',
      targetResource: `campaign:${campaign.id}`,
      newValue: {
        name: campaign.name,
        channel: campaign.channel,
        eligibleCount: campaign.eligibleCount,
      },
      ipAddress: req.ip || '',
    });

    res.status(201).json({ campaign });
  }),
);

router.post(
  '/campaigns/:id/cancel',
  requireRole(['moderator', 'support_admin']),
  asyncHandler(async (req, res) => {
    const campaign = await getCampaignById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found.' });
    }
    if (campaign.status !== 'scheduled' && campaign.status !== 'draft') {
      return res.status(400).json({ error: 'Only scheduled campaigns can be cancelled.' });
    }
    const updated = await saveCampaign({ ...campaign, status: 'cancelled' });
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'CAMPAIGN_CANCELLED',
      targetResource: `campaign:${campaign.id}`,
      ipAddress: req.ip || '',
    });
    res.json({ campaign: updated });
  }),
);

module.exports = router;
