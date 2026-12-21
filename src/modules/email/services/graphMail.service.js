import { env } from '../../../config/env.js';

/**
 * Microsoft 365 / Exchange Online transport via Microsoft Graph `sendMail`.
 *
 * Auth: OAuth 2.0 client credentials (app-only). Requires an app registration
 * with the APPLICATION permission `Mail.Send` and admin consent. The app can
 * then send as MICROSOFT_SENDER_EMAIL (e.g. info@skillbee.co.in).
 *
 * Credentials never leave the backend; errors are sanitized (no secrets/tokens
 * in messages or logs).
 */

const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';
const GRAPH_SEND_URL = (sender) =>
  `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`;

let cachedToken = null; // { token, expiresAt }

export function isGraphMailConfigured() {
  return Boolean(
    env.MICROSOFT_TENANT_ID &&
      env.MICROSOFT_CLIENT_ID &&
      env.MICROSOFT_CLIENT_SECRET &&
      env.MICROSOFT_SENDER_EMAIL
  );
}

export function getGraphMailStatus() {
  return {
    configured: isGraphMailConfigured(),
    sender: env.MICROSOFT_SENDER_EMAIL || null,
    tenantId: env.MICROSOFT_TENANT_ID ? 'set' : null,
    clientId: env.MICROSOFT_CLIENT_ID ? 'set' : null,
    clientSecret: env.MICROSOFT_CLIENT_SECRET ? 'set' : null,
  };
}

async function getAccessToken() {
  const now = Date.now();
  // Refresh 60s before expiry.
  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return cachedToken.token;
  }

  const body = new URLSearchParams({
    client_id: env.MICROSOFT_CLIENT_ID,
    client_secret: env.MICROSOFT_CLIENT_SECRET,
    scope: GRAPH_SCOPE,
    grant_type: 'client_credentials',
  });

  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(env.MICROSOFT_TENANT_ID)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    // Surface Microsoft's error code/description but never the secret.
    const detail = data.error_description || data.error || `HTTP ${res.status}`;
    throw new Error(`Microsoft auth failed: ${String(detail).slice(0, 300)}`);
  }

  cachedToken = {
    token: data.access_token,
    expiresAt: now + (Number(data.expires_in) || 3600) * 1000,
  };
  return cachedToken.token;
}

/**
 * Send an email through Microsoft Graph as MICROSOFT_SENDER_EMAIL.
 * @returns {{ sent: true, messageId: string|null }}
 */
function toRecipientList(value) {
  return String(value || '')
    .split(',')
    .map((addr) => addr.trim())
    .filter(Boolean)
    .map((address) => ({ emailAddress: { address } }));
}

export async function sendGraphMail({ to, cc, subject, html, text, attachments }) {
  if (!isGraphMailConfigured()) {
    return { sent: false, skipped: true, reason: 'graph_unconfigured' };
  }

  const token = await getAccessToken();
  const fromName = env.EMAIL_FROM_NAME || 'SkillBee';

  const res = await fetch(GRAPH_SEND_URL(env.MICROSOFT_SENDER_EMAIL), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        subject,
        body: {
          contentType: 'HTML',
          content: html || text || '',
        },
        from: {
          emailAddress: {
            address: env.MICROSOFT_SENDER_EMAIL,
            name: fromName,
          },
        },
        toRecipients: toRecipientList(to),
        ...(cc ? { ccRecipients: toRecipientList(cc) } : {}),
        ...(attachments?.length
          ? {
              attachments: attachments.map((a) => ({
                '@odata.type': '#microsoft.graph.fileAttachment',
                name: a.filename,
                contentType: a.contentType || 'application/octet-stream',
                contentBytes: Buffer.from(a.content).toString('base64'),
              })),
            }
          : {}),
      },
      saveToSentItems: true,
    }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const detail =
      data?.error?.message || data?.error?.code || `HTTP ${res.status}`;
    throw new Error(`Microsoft Graph sendMail failed: ${String(detail).slice(0, 300)}`);
  }

  // Graph sendMail returns 202 with no body; messageId isn't exposed.
  return { sent: true, messageId: null };
}
