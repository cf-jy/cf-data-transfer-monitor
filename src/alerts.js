/**
 * alerts.js
 *
 * Two delivery channels:
 *   1. Webhook  – POST JSON to any URL (Slack, Discord, custom API)
 *   2. Email    – Native email via the Cloudflare Email Routing Workers API
 *                 (requires the `send_email` binding in wrangler.toml)
 */

import { EmailMessage } from "cloudflare:email";
import { createMimeMessage } from "mimetext/browser";

// ─── Webhook ──────────────────────────────────────────────────────────────────

/**
 * POSTs the alert payload as JSON to the configured webhook URL.
 *
 * Works out of the box with:
 *   - Slack incoming webhooks
 *   - Discord webhooks (maps `text` → `content` automatically)
 *   - Any generic HTTP endpoint
 *
 * @param {string} webhookUrl
 * @param {object} payload
 */
export async function sendWebhookAlert(webhookUrl, payload) {
  // Auto-detect Discord webhooks and remap the body shape
  const isDiscord = webhookUrl.includes('discord.com/api/webhooks');
  const body = isDiscord ? buildDiscordBody(payload) : payload;

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Webhook delivery failed (${response.status}): ${text}`);
  }
}

/** Builds a Discord-compatible message body with a formatted embed. */
function buildDiscordBody(payload) {
  const color = alertColor(payload.alert);
  return {
    embeds: [
      {
        title: `Cloudflare Usage Alert — ${payload.alert}`,
        color,
        timestamp: payload.timestamp,
        fields: [
          { name: 'Bandwidth', value: `${payload.usage.bandwidth_gb} GB (${payload.usage.bandwidth_percent})`, inline: true },
          { name: 'Requests',  value: `${payload.usage.requests_total} (${payload.usage.requests_percent})`,   inline: true },
          { name: 'BW Cap',    value: `${payload.config.bw_limit_gb} GB`,                                       inline: true },
          { name: 'Req Cap',   value: payload.config.req_limit.toLocaleString(),                                 inline: true },
        ],
      },
    ],
  };
}

/** Maps alert type to a Discord embed colour (decimal). */
function alertColor(alert) {
  if (alert.includes('100')) return 0xe74c3c; // red
  if (alert.includes('75'))  return 0xe67e22; // orange
  if (alert.includes('50'))  return 0xf1c40f; // yellow
  return 0x2ecc71;                             // green – daily status
}

// ─── Email ────────────────────────────────────────────────────────────────────

/**
 * Sends an alert email using the Cloudflare Email Workers API.
 *
 * Requires in wrangler.toml:
 *   [[send_email]]
 *   name = "EMAIL_SENDER"
 *   destination_address = "your@email.com"
 *
 * And env vars:
 *   ALERT_EMAIL_FROM  – sender address (must be on your Email Routing domain)
 *   ALERT_EMAIL_TO    – recipient address (must match destination_address)
 *
 * @param {object} env
 * @param {object} payload
 */
export async function sendEmailAlert(env, payload) {
  const subject = `[Cloudflare Monitor] ${payload.alert} — ${new Date(payload.timestamp).toUTCString()}`;

  const msg = createMimeMessage();
  msg.setSender({ name: "Cloudflare Monitor", addr: env.ALERT_EMAIL_FROM });
  msg.setRecipient(env.ALERT_EMAIL_TO);
  msg.setSubject(subject);

  // Plain text body
  msg.addMessage({
    contentType: 'text/plain',
    data: buildEmailText(payload),
  });

  // HTML body
  msg.addMessage({
    contentType: 'text/html',
    data: buildEmailHtml(payload),
  });

  const message = new EmailMessage(
    env.ALERT_EMAIL_FROM,
    env.ALERT_EMAIL_TO,
    msg.asRaw()
  );

  await env.EMAIL_SENDER.send(message);
}

function buildEmailText(payload) {
  return `
Cloudflare Data Transfer Monitor
==================================
Alert    : ${payload.alert}
Time     : ${payload.timestamp}

Usage
  Bandwidth : ${payload.usage.bandwidth_gb} GB  (${payload.usage.bandwidth_percent} of ${payload.config.bw_limit_gb} GB cap)
  Requests  : ${payload.usage.requests_total}  (${payload.usage.requests_percent} of ${payload.config.req_limit.toLocaleString()} cap)

This message was sent automatically by your Cloudflare Worker.
`.trim();
}

function buildEmailHtml(payload) {
  const rowStyle = 'padding: 8px 12px; border-bottom: 1px solid #eee;';
  const labelStyle = 'color: #555; font-weight: bold;';

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: sans-serif; color: #333; max-width: 560px; margin: 0 auto; padding: 24px;">
  <h2 style="margin-bottom: 4px;">Cloudflare Data Transfer Monitor</h2>
  <p style="color: #888; font-size: 13px;">${payload.timestamp}</p>

  <div style="background: #f7f7f7; border-radius: 6px; padding: 16px; margin: 16px 0;">
    <span style="font-size: 18px; font-weight: bold;">${payload.alert}</span>
  </div>

  <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
    <tr style="${rowStyle}">
      <td style="${labelStyle}">Bandwidth</td>
      <td>${payload.usage.bandwidth_gb} GB &nbsp;<span style="color:#888">(${payload.usage.bandwidth_percent} of ${payload.config.bw_limit_gb} GB cap)</span></td>
    </tr>
    <tr style="${rowStyle}">
      <td style="${labelStyle}">Requests</td>
      <td>${payload.usage.requests_total} &nbsp;<span style="color:#888">(${payload.usage.requests_percent} of ${Number(payload.config.req_limit).toLocaleString()} cap)</span></td>
    </tr>
  </table>

  <p style="font-size: 12px; color: #aaa; margin-top: 24px;">
    Sent automatically by your Cloudflare Worker · cf-data-transfer-monitor
  </p>
</body>
</html>
`.trim();
}
