# Vercel setup: Telegram join requests + Meta Conversions API

The page creates a short-lived Telegram invite link that requires admin approval. When Telegram delivers a `chat_join_request` update, the webhook sends one Meta standard `Subscribe` event through Conversions API. It does **not** wait for an admin to approve the request.

## 1. Create/configure the Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather) and keep its token private.
2. Add the bot to the target channel as an administrator with permission to invite users/manage invite links.
3. Get the channel ID (often a negative number such as `-100...`) or use its `@publicchannel` username.
4. Generate a webhook secret containing only letters, numbers, `_` or `-`.

## 2. Create Upstash Redis

Create a Redis database in Upstash and copy the REST URL and REST token. This small store links a click's Meta browser attribution to the Telegram invite name for 24 hours; it also deduplicates webhook retries.

## 3. Add Vercel environment variables

In **Vercel → Project → Settings → Environment Variables**, add these for Production (and Preview if needed):

- `TELEGRAM_BOT_TOKEN` — BotFather token; secret
- `TELEGRAM_CHANNEL_ID` — channel ID or `@channelusername`
- `TELEGRAM_WEBHOOK_SECRET` — your random webhook secret
- `UPSTASH_REDIS_REST_URL` — Upstash REST URL
- `UPSTASH_REDIS_REST_TOKEN` — Upstash REST token; secret
- `META_PIXEL_ID` — `1115578121196273` (or your correct dataset/pixel ID)
- `META_CAPI_ACCESS_TOKEN` — Meta Conversions API token; secret
- `META_GRAPH_VERSION` — optional Graph API version, defaults to `v23.0`; set a version supported by your Meta app

Never put the bot token, Meta token, or Redis token in `index.html` or commit them to Git.

## 4. Deploy and register the Telegram webhook

Connect this repository to Vercel and deploy the `telegram-join-requests-capi` branch (or merge it into your deployment branch). Redeploy after setting environment variables. Then register the webhook once, replacing the placeholders locally; do not paste a real token into a public issue or commit it:

```bash
curl -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  -H 'Content-Type: application/json' \
  -d "{\"url\":\"https://YOUR-VERCEL-DOMAIN/api/telegram-webhook\",\"secret_token\":\"${TELEGRAM_WEBHOOK_SECRET}\",\"allowed_updates\":[\"chat_join_request\"]}"
```

Run that command in a private terminal where `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` are set in your local shell. Confirm with Telegram's `getWebhookInfo` method that the webhook URL is registered and has no recent delivery errors.

## 5. Verify the flow

1. Click **JOIN TELEGRAM** on the deployed site. The API creates a 15-minute invite link with `creates_join_request: true`.
2. Submit the join request from a Telegram account.
3. Check Vercel Function logs and Meta Events Manager/Test Events for the `Subscribe` event. The event is sent on the join request, not on approval.

The event uses a SHA-256 hashed Telegram user ID as `external_id`. When available, `_fbp`, `_fbc`, click IP, user agent, and page URL are associated via Redis. Do not treat the hash as anonymous data: it remains a pseudonymous identifier. Update the site's privacy notice, obtain any consent required for your jurisdiction, and ensure the Meta data-sharing basis and channel purpose comply with applicable rules. The site currently displays a disclosure, but that text is not a substitute for legal review.
