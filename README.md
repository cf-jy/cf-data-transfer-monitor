# cf-data-transfer-monitor

A Cloudflare Worker that monitors your zone's monthly bandwidth and request usage via the Cloudflare GraphQL Analytics API, and fires multi-stage alerts before overage charges occur.

## Features

- Runs automatically every 24 hours via a **Cron Trigger**
- Queries month-to-date **bandwidth** and **request counts** from the Cloudflare GraphQL API
- Compares usage against configurable monthly caps
- Sends alerts at **50%**, **75%**, and **100%** thresholds
- Delivers alerts via:
  - **Webhook** — Slack, Discord (auto-detected with rich embeds), or any HTTP endpoint
  - **Email** — native Cloudflare Email Workers using `mimetext` (no external email service needed)
- `/check` HTTP endpoint for instant manual testing

---

## Project Structure

```
cf-data-transfer-monitor/
├── src/
│   ├── index.js      # Worker entry point, cron handler, core logic
│   ├── graphql.js    # Cloudflare GraphQL API query
│   └── alerts.js     # Webhook + email delivery
├── wrangler.toml     # Wrangler deploy configuration
├── package.json      # npm dependencies (mimetext)
├── .env.example      # Environment variable reference (safe to commit)
├── .gitignore
└── README.md
```

---

## Prerequisites

- [Node.js](https://nodejs.org) 18+
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/) installed and authenticated

```bash
npm install -g wrangler
wrangler login
```

---

## Setup

### 1. Clone and install dependencies

```bash
git clone https://github.com/<your-username>/cf-data-transfer-monitor.git
cd cf-data-transfer-monitor
npm install
```

### 2. Set required secrets

Never commit secrets. Use `wrangler secret put` for all of them:

```bash
# Required
wrangler secret put CF_API_TOKEN    # Cloudflare API token (Zone:Read + Analytics:Read)
wrangler secret put CF_ZONE_ID      # Zone ID from the Cloudflare dashboard

# Optional — webhook alerts (Slack, Discord, or any HTTP endpoint)
wrangler secret put WEBHOOK_URL

# Optional — email alerts (see Email Setup below)
wrangler secret put ALERT_EMAIL_FROM
wrangler secret put ALERT_EMAIL_TO
```

**Getting a Cloudflare API Token:**
1. Go to [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens)
2. Click **Create Token**
3. Set permissions: **Zone → Zone → Read** and **Zone → Analytics → Read**
4. Scope it to the specific zone you want to monitor

**Getting your Zone ID:**
1. Open the Cloudflare dashboard and select your domain
2. On the **Overview** tab, the Zone ID is in the bottom-right sidebar

### 3. Set monthly caps

Edit `wrangler.toml` to match your plan's actual limits:

```toml
[vars]
MONTHLY_BW_CAP_GB  = "1000"      # 1 TB bandwidth cap
MONTHLY_REQ_CAP    = "10000000"  # 10 million request cap
```

---

## Email Setup

Email alerts use Cloudflare's native **Email Workers** API with [`mimetext`](https://www.npmjs.com/package/mimetext). No external service (SendGrid, Mailgun, etc.) is needed.

### Step 1 — Enable Email Routing on your domain

1. Go to Cloudflare dashboard → your domain → **Email → Email Routing**
2. Click **Get started** and approve the DNS records Cloudflare adds

### Step 2 — Verify the destination address

1. On the **Settings** tab of Email Routing, under **Destination addresses**
2. Click **Add destination address** and enter the email you want alerts sent to
3. Click the verification link Cloudflare emails to that address

### Step 3 — Configure `wrangler.toml`

The `[[send_email]]` binding is already present. Update `destination_address` to your verified address:

```toml
[[send_email]]
name = "EMAIL_SENDER"
destination_address = "you@example.com"
```

> **Important:** `ALERT_EMAIL_FROM` must be an address on your Email Routing domain (e.g. `monitor@yourdomain.com`). `ALERT_EMAIL_TO` must match the `destination_address` above.

### Step 4 — Set secrets and deploy

```bash
wrangler secret put ALERT_EMAIL_FROM   # e.g. monitor@yourdomain.com
wrangler secret put ALERT_EMAIL_TO     # e.g. you@example.com
wrangler deploy
```

---

## Deploy

```bash
wrangler deploy
```

The Worker deploys with:
- A daily cron trigger (`0 0 * * *` — midnight UTC)
- A public URL at `https://cf-data-transfer-monitor.<your-subdomain>.workers.dev`

---

## Testing

### Manual trigger via HTTP

```bash
curl https://cf-data-transfer-monitor.<your-subdomain>.workers.dev/check
```

Returns a JSON response with the current usage, alert type, and any delivery errors.

### Local development

Create a `.dev.vars` file (gitignored):

```
CF_API_TOKEN=your_token
CF_ZONE_ID=your_zone_id
WEBHOOK_URL=https://webhook.site/your-test-url
MONTHLY_BW_CAP_GB=0.001
MONTHLY_REQ_CAP=100
```

Then run:

```bash
wrangler dev
curl http://localhost:8787/check
```

Use [webhook.site](https://webhook.site) for a free temporary webhook URL to inspect payloads.

---

## Alert Payload

```json
{
  "alert": "THRESHOLD_BREACHED_75",
  "timestamp": "2026-03-29T00:00:00.000Z",
  "usage": {
    "bandwidth_gb": "0.184",
    "bandwidth_percent": "75.65%",
    "requests_total": "213,907",
    "requests_percent": "71.30%"
  },
  "config": {
    "bw_limit_gb": 1000,
    "req_limit": 10000000
  },
  "errors": []
}
```

| `alert` value | Meaning |
|---|---|
| `DAILY_STATUS_UPDATE` | Below all thresholds — daily heartbeat |
| `THRESHOLD_BREACHED_50` | Usage crossed 50% of a cap |
| `THRESHOLD_BREACHED_75` | Usage crossed 75% of a cap |
| `THRESHOLD_BREACHED_100` | Cap reached or exceeded |

An empty `errors` array means all configured channels delivered successfully.

---

## Cron Schedule

Default: `0 0 * * *` (daily at midnight UTC).

To change frequency, edit `wrangler.toml` and redeploy:

```toml
[triggers]
crons = ["0 */6 * * *"]   # every 6 hours
```

---

## Dependencies

| Package | Purpose |
|---|---|
| [`mimetext`](https://www.npmjs.com/package/mimetext) | Builds RFC 2822 MIME emails for the Cloudflare Email Workers API |

---

## License

MIT
