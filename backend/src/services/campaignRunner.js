const crypto = require('node:crypto');
const { evaluateAudience } = require('./audienceEngine');
const { sendPushToUser } = require('./fcm');
const { emitToUser } = require('../realtime');
const { cacheGetJson, cacheSetJson } = require('./redis');
const {
  createInAppNotification,
  getCampaignById,
  saveCampaign,
} = require('../stores/adminStore');

async function executeCampaignDelivery(campaignId) {
  const campaign = await getCampaignById(campaignId);
  if (!campaign || campaign.status === 'cancelled' || campaign.status === 'sent') {
    return;
  }

  await saveCampaign({ ...campaign, status: 'sending' });

  const isMandatorySecurity = campaign.category === 'security';
  const { eligibleUsers } = await evaluateAudience(campaign.rules || {}, {
    respectNotificationPrefs: !isMandatorySecurity,
    promotional: !isMandatorySecurity,
  });

  let delivered = 0;
  let failed = 0;

  for (const u of eligibleUsers) {
    // 24h promotional cooldown per user
    if (!isMandatorySecurity) {
      const recent = await cacheGetJson(`campaign_cooldown:${u.id}`);
      if (recent) continue;
    }

    try {
      if (campaign.channel === 'in_app' || campaign.channel === 'both') {
        const notif = await createInAppNotification({
          id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
          userId: u.id,
          campaignId: campaign.id,
          title: campaign.title,
          body: campaign.body,
          imageUrl: campaign.imageUrl,
          deepLink: campaign.deepLink,
          category: isMandatorySecurity ? 'security' : 'announcement',
          createdAt: Date.now(),
        });
        emitToUser(u.id, 'notification:campaign', notif);
      }

      if (campaign.channel === 'push' || campaign.channel === 'both') {
        await sendPushToUser(u.id, {
          title: campaign.title,
          body: campaign.body,
          data: {
            type: 'campaign',
            campaignId: campaign.id,
            deepLink: campaign.deepLink || '/(tabs)/discover',
          },
        });
      }

      if (!isMandatorySecurity) {
        await cacheSetJson(`campaign_cooldown:${u.id}`, { sentAt: Date.now() }, 86400);
      }
      delivered += 1;
    } catch {
      failed += 1;
    }
  }

  await saveCampaign({
    ...campaign,
    status: 'sent',
    eligibleCount: eligibleUsers.length,
    deliveredCount: delivered,
    failedCount: failed,
    sentAt: Date.now(),
  });
}

module.exports = {
  executeCampaignDelivery,
};
