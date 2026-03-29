/**
 * cf-data-transfer-monitor
 *
 * Cloudflare Worker that runs on a daily cron schedule, queries the
 * Cloudflare GraphQL Analytics API for bandwidth and request usage,
 * and fires multi-stage alerts (50 / 75 / 100 %) via webhook and/or email.
 */

import { fetchUsage } from './graphql.js';
import { sendWebhookAlert, sendEmailAlert } from './alerts.js';

// ─── Alert thresholds (%) ────────────────────────────────────────────────────
const THRESHOLDS = [50, 75, 100];

// ─── Scheduled handler (Cron Trigger) ────────────────────────────────────────
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runMonitor(env));
  },

  // Optional: allow manual HTTP trigger for testing
  // GET /check  →  runs the monitor immediately and returns JSON
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/check') {
      const result = await runMonitor(env);
      return new Response(JSON.stringify(result, null, 2), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('cf-data-transfer-monitor is running. Hit /check to test.', {
      status: 200,
    });
  },
};

// ─── Core logic ──────────────────────────────────────────────────────────────
async function runMonitor(env) {
  // 1. Pull current month-to-date usage from GraphQL API
  const usage = await fetchUsage(env);

  const bwPercent  = (usage.bandwidthBytes / (env.MONTHLY_BW_CAP_GB * 1024 ** 3)) * 100;
  const reqPercent = (usage.requests / env.MONTHLY_REQ_CAP) * 100;
  const highestPercent = Math.max(bwPercent, reqPercent);

  // 2. Determine which (if any) threshold has been crossed
  const milestone = THRESHOLDS.filter(t => highestPercent >= t).pop() ?? 0;

  const payload = {
    alert: milestone > 0 ? `THRESHOLD_BREACHED_${milestone}` : 'DAILY_STATUS_UPDATE',
    timestamp: new Date().toISOString(),
    usage: {
      bandwidth_gb:       (usage.bandwidthBytes / 1024 ** 3).toFixed(3),
      bandwidth_percent:  bwPercent.toFixed(2) + '%',
      requests_total:     usage.requests.toLocaleString(),
      requests_percent:   reqPercent.toFixed(2) + '%',
    },
    config: {
      bw_limit_gb: Number(env.MONTHLY_BW_CAP_GB),
      req_limit:   Number(env.MONTHLY_REQ_CAP),
    },
  };

  const errors = [];

  // 3. Send alerts when a threshold is crossed (or always for status updates)
  if (milestone >= 0) {
    if (env.WEBHOOK_URL) {
      try {
        await sendWebhookAlert(env.WEBHOOK_URL, payload);
      } catch (e) {
        errors.push({ channel: 'webhook', error: e.message });
      }
    }

    if (env.ALERT_EMAIL_TO && env.ALERT_EMAIL_FROM) {
      try {
        await sendEmailAlert(env, payload);
      } catch (e) {
        errors.push({ channel: 'email', error: e.message });
      }
    }
  }

  return { ...payload, errors };
}
