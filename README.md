# cf-data-transfer-monitor

A Cloudflare Worker that monitors your zone's monthly bandwidth and request usage via the Cloudflare GraphQL Analytics API, and fires multi-stage alerts before overage charges occur.

## Features

- Runs automatically every 24 hours via a **Cron Trigger**
- Queries month-to-date **bandwidth** and **request counts** from the Cloudflare GraphQL API
- Compares usage against configurable monthly caps
- Sends alerts at **50%**, **75%**, and **100%** thresholds
- Delivers alerts via:
  - **Webhook** — Slack, Discord (with rich embeds), or any HTTP endpoint
  - **Email** — native Cloudflare Email Workers (optional)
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

### 1. Clone the repository

```bash
git clone https://github.com/<your-username>/cf-data-transfer-monitor.git
cd cf-data-transfer-monitor
```

### 2. Configure secrets

Never commit secrets. Use `wrangler secret put` to set them:

```bash
# Required
wrangler secret put CF_API_TOKEN    # Cloudflare API token (Zone:Read + Analytics:Read)
wrangler secret put CF_ZONE_ID      # Zone ID from the Cloudflare dashboard

# Optional — webhook alerts
wrangler secret put WEBHOOK_URL     # Slack / Discord / custom webhook URL

# Optional — email alerts (see Email Setup below)
wrangler secret put ALERT_EMAIL_FROM
wrangler secret put ALERT_EMAIL_TO
```

**Getting a Cloudflare API Token:**
1. Go to [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens)
2. Create a token with **Zone → Zone → Read** and **Zone → Analytics → Read** permissions

**Getting your Zone ID:**
1. Go to your domain in the Cloudflare dashboard
2. Scroll down on the Overview page — the Zone ID is in the right sidebar

### 3. Set monthly caps (optional)

Edit `wrangler.toml` `[vars]` to change the defaults:

```toml
[vars]
MONTHLY_BW_CAP_GB  = "1000"     # 1 TB
MONTHLY_REQ_CAP    = "10000000" # 10 million requests
```

---

## Email Setup (optional)

Email alerts use Cloudflare's native **Email Workers** integration.

1. Enable **Email Routing** for your domain in the Cloudflare dashboard
2. Verify your sender address under **Email Routing → Email Workers**
3. Uncomment the `[[send_email]]` block in `wrangler.toml`:

```toml
[[send_email]]
name = "EMAIL_SENDER"
```

4. Set the `ALERT_EMAIL_FROM` and `ALERT_EMAIL_TO` secrets (see step 2 above)

---

## Deploy

```bash
wrangler deploy
```

The Worker will:
- Deploy with a daily cron trigger (`0 0 * * *` — midnight UTC)
- Be accessible at `https://cf-data-transfer-monitor.<your-subdomain>.workers.dev`

---

## Testing

### Manual HTTP trigger

```bash
curl https://cf-data-transfer-monitor.<your-subdomain>.workers.dev/check
```

Returns a JSON response with the current usage and any alert payload sent.

### Local development

For local testing, create a `.dev.vars` file (gitignored):

```
CF_API_TOKEN=your_token
CF_ZONE_ID=your_zone_id
WEBHOOK_URL=https://webhook.site/your-test-url
MONTHLY_BW_CAP_GB=1000
MONTHLY_REQ_CAP=10000000
```

Then run:

```bash
wrangler dev
curl http://localhost:8787/check
```

---

## Alert Payload Format

```json
{
  "alert": "THRESHOLD_BREACHED_75",
  "timestamp": "2026-03-10T00:00:00.000Z",
  "usage": {
    "bandwidth_gb": "512.340",
    "bandwidth_percent": "51.23%",
    "requests_total": "8,123,456",
    "requests_percent": "81.23%"
  },
  "config": {
    "bw_limit_gb": 1000,
    "req_limit": 10000000
  }
}
```

| `alert` value             | Meaning                              |
|---------------------------|--------------------------------------|
| `DAILY_STATUS_UPDATE`     | Below all thresholds — daily check   |
| `THRESHOLD_BREACHED_50`   | Usage crossed 50% of a cap           |
| `THRESHOLD_BREACHED_75`   | Usage crossed 75% of a cap           |
| `THRESHOLD_BREACHED_100`  | Usage reached or exceeded a cap      |

---

## Cron Schedule

Default: `0 0 * * *` (daily at midnight UTC).

To change the frequency, edit `wrangler.toml`:

```toml
[triggers]
crons = ["0 */6 * * *"]   # every 6 hours
```

---

## License

MIT
# cf-data-transfer-monitor
