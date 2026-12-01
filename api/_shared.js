const crypto = require('node:crypto');

function sendJson(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server environment variable: ${name}`);
  return value;
}

async function telegram(method, payload) {
  const token = requiredEnv('TELEGRAM_BOT_TOKEN');
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(`Telegram API request failed: ${result.description || response.status}`);
  }
  return result.result;
}

async function redis(command) {
  const baseUrl = requiredEnv('UPSTASH_REDIS_REST_URL').replace(/\/$/, '');
  const token = requiredEnv('UPSTASH_REDIS_REST_TOKEN');
  const response = await fetch(`${baseUrl}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([command])
  });
  const result = await response.json();
  if (!response.ok || !Array.isArray(result) || result[0]?.error) {
    throw new Error('Redis request failed');
  }
  return result[0]?.result;
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { sendJson, requiredEnv, telegram, redis, sha256, safeEqual };
