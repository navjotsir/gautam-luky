const { sendJson, requiredEnv, telegram, redis } = require('./_shared');
const crypto = require('node:crypto');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const channelId = requiredEnv('TELEGRAM_CHANNEL_ID');
    const requestId = crypto.randomBytes(10).toString('hex');
    const inviteName = `web_${requestId}`;
    const now = Math.floor(Date.now() / 1000);
    const invite = await telegram('createChatInviteLink', {
      chat_id: channelId,
      name: inviteName,
      creates_join_request: true,
      expire_date: now + 15 * 60
    });

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp = typeof forwardedFor === 'string' ? forwardedFor.split(',')[0].trim() : '';
    const metadata = {
      fbp: typeof body.fbp === 'string' ? body.fbp.slice(0, 500) : null,
      fbc: typeof body.fbc === 'string' ? body.fbc.slice(0, 500) : null,
      pageUrl: typeof body.pageUrl === 'string' ? body.pageUrl.slice(0, 2048) : null,
      clientIp: clientIp || null,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 1000) : null
    };

    // Keep click attribution briefly so the Telegram join-request webhook can match it.
    await redis(['SET', `invite:${inviteName}`, JSON.stringify(metadata), 'EX', '86400']);
    return sendJson(res, 200, { inviteLink: invite.invite_link });
  } catch (error) {
    console.error('Invite creation failed:', error.message);
    return sendJson(res, 500, { error: 'Invite creation is temporarily unavailable. Please try again.' });
  }
};
