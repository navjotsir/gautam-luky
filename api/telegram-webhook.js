const { sendJson, requiredEnv, redis, sha256, safeEqual } = require('./_shared');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const receivedSecret = req.headers['x-telegram-bot-api-secret-token'];
  if (!expectedSecret || !safeEqual(receivedSecret, expectedSecret)) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  const update = req.body;
  const joinRequest = update && update.chat_join_request;
  if (!joinRequest) return sendJson(res, 200, { ok: true });

  let dedupeKey;
  try {
    const configuredChannel = requiredEnv('TELEGRAM_CHANNEL_ID');
    if (String(joinRequest.chat?.id) !== String(configuredChannel)) {
      return sendJson(res, 200, { ok: true });
    }

    const updateId = String(update.update_id || `${joinRequest.from?.id}_${joinRequest.date || Date.now()}`);
    dedupeKey = `telegram-update:${updateId}`;
    const lock = await redis(['SET', dedupeKey, 'processing', 'NX', 'EX', '86400']);
    if (lock !== 'OK') return sendJson(res, 200, { ok: true, duplicate: true });

    const pixelId = requiredEnv('META_PIXEL_ID');
    const accessToken = requiredEnv('META_CAPI_ACCESS_TOKEN');
    const graphVersion = process.env.META_GRAPH_VERSION || 'v23.0';
    let clickData = {};
    const inviteName = joinRequest.invite_link?.name;
    if (inviteName) {
      const saved = await redis(['GET', `invite:${inviteName}`]);
      if (saved) {
        try { clickData = JSON.parse(saved); } catch { clickData = {}; }
      }
    }

    const userData = {
      external_id: [sha256(joinRequest.from.id)]
    };
    if (clickData.fbp) userData.fbp = clickData.fbp;
    if (clickData.fbc) userData.fbc = clickData.fbc;
    if (clickData.clientIp) userData.client_ip_address = clickData.clientIp;
    if (clickData.userAgent) userData.client_user_agent = clickData.userAgent;

    const eventTime = Number(joinRequest.date) || Math.floor(Date.now() / 1000);
    const event = {
      event_name: 'Subscribe',
      event_time: eventTime,
      event_id: `telegram_join_${updateId}`,
      action_source: 'website',
      user_data: userData,
      custom_data: {
        source: 'telegram_join_request',
        channel_id: String(joinRequest.chat.id)
      }
    };
    if (clickData.pageUrl) event.event_source_url = clickData.pageUrl;

    const url = new URL(`https://graph.facebook.com/${graphVersion}/${pixelId}/events`);
    url.searchParams.set('access_token', accessToken);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [event] })
    });
    const result = await response.json();
    if (!response.ok || result.error) {
      throw new Error(`Meta CAPI request failed: ${result.error?.message || response.status}`);
    }

    return sendJson(res, 200, { ok: true });
  } catch (error) {
    if (dedupeKey) {
      try { await redis(['DEL', dedupeKey]); } catch { /* Allow Telegram to retry if possible. */ }
    }
    console.error('Telegram webhook processing failed:', error.message);
    return sendJson(res, 500, { error: 'Webhook processing failed' });
  }
};
