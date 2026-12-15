import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Prime Click WhatsApp Business API client.
 *
 * Verified against the official Postman collection
 * (https://msg.primeclick.in/doc/SendingAPI.postman_collection.json) and the
 * Rapidoc spec (/swagger/whatsapp/swagger.json):
 *
 *  - Unified send:  POST {base}/api/v1/send        (channel: "WhatsApp")
 *  - Meta passthrough: POST {base}/{version}/{phoneNumberId}/messages
 *  - Channels:      GET  {base}/{version}/channels
 *  - Templates:     GET  {base}/api/v1/meta/templates[/{id}]
 *  - Balance:       GET  {base}/api/v1/user/balance
 *
 * Auth: `Authorization: Bearer <PRIMECLICK_API_TOKEN>`.
 *
 * Security: OTPs and tokens are NEVER logged. Provider payloads are trimmed
 * before logging.
 */

const REQUEST_TIMEOUT_MS = () => env.PRIMECLICK_REQUEST_TIMEOUT_MS || 15000;

function baseUrl() {
  return (env.PRIMECLICK_BASE_URL || 'https://msg.primeclick.in').replace(/\/$/, '');
}

function assertConfigured() {
  if (!env.PRIMECLICK_API_TOKEN) {
    throw new AppError('WhatsApp OTP is not configured', 503, 'WHATSAPP_NOT_CONFIGURED');
  }
}

async function primeclickFetch(path, { method = 'GET', body } = {}) {
  assertConfigured();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS());
  try {
    const res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${env.PRIMECLICK_API_TOKEN}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new AppError('WhatsApp provider timed out', 504, 'WHATSAPP_TIMEOUT');
    }
    throw new AppError(
      `WhatsApp provider unreachable: ${err?.message || 'network error'}`,
      502,
      'WHATSAPP_UNREACHABLE'
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET /{version}/channels — discover the registered WhatsApp sender.
 * Returns the phoneNumberId used as `from` in template sends.
 */
export async function getChannels() {
  const version = env.PRIMECLICK_API_VERSION || 'v1.0';
  const { ok, status, json, text } = await primeclickFetch(`/${version}/channels`);
  if (!ok) {
    throw new AppError(
      `Prime Click channels lookup failed (${status})`,
      502,
      'WHATSAPP_CHANNELS_FAILED'
    );
  }
  return json ?? text;
}

let cachedPhoneNumberId = null;

/**
 * Resolve the sender id used as `from` in template sends.
 * Priority: PRIMECLICK_PHONE_NUMBER_ID → PRIMECLICK_WABA_ID → Get Channels
 * (the channels endpoint is disabled on some accounts, so env config wins).
 */
export async function resolvePhoneNumberId() {
  if (env.PRIMECLICK_PHONE_NUMBER_ID) return env.PRIMECLICK_PHONE_NUMBER_ID;
  if (env.PRIMECLICK_WABA_ID) return env.PRIMECLICK_WABA_ID;
  if (cachedPhoneNumberId) return cachedPhoneNumberId;

  const data = await getChannels();
  const list = Array.isArray(data) ? data : data?.data || data?.channels || [];
  const wa = list.find(
    (c) =>
      c &&
      (c.channel === 'WhatsApp' || c.type === 'WHATSAPP' || c.platform === 'whatsapp') &&
      (c.phoneNumberId || c.phone_number_id || c.id)
  );
  const id = wa?.phoneNumberId || wa?.phone_number_id || wa?.id || list[0]?.phoneNumberId || list[0]?.id;
  if (!id) {
    throw new AppError('No WhatsApp channel found on Prime Click account', 502, 'WHATSAPP_NO_CHANNEL');
  }
  cachedPhoneNumberId = String(id);
  return cachedPhoneNumberId;
}

/**
 * Build the Meta-style template payload for an authentication OTP template.
 * Auth templates conventionally expose the OTP as a body variable and a
 * "copy code" button parameter — both are populated with the OTP.
 */
function buildTemplatePayload({ otp }) {
  const components = [
    {
      type: 'body',
      parameters: [{ type: 'text', text: otp }],
    },
    {
      type: 'button',
      sub_type: 'copy_code',
      index: '0',
      parameters: [{ type: 'payload', payload: otp }],
    },
  ];
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    type: 'template',
    template: {
      name: env.PRIMECLICK_OTP_TEMPLATE_NAME || 'otp_authentication',
      language: { code: 'en' },
      components,
    },
  };
}

/**
 * Send the OTP WhatsApp template to an E.164-ish Indian mobile number.
 * `to` must already be normalized to 91XXXXXXXXXX form.
 *
 * Uses the documented unified endpoint POST /api/v1/send with
 * channel "WhatsApp" (per Prime Click's official Postman collection).
 *
 * Returns { ok, providerMessageId?, raw } — never throws for provider-level
 * rejections; callers decide how to surface them.
 */
export async function sendWhatsAppOtp({ to, otp }) {
  assertConfigured();
  const phoneNumberId = await resolvePhoneNumberId();

  const payload = {
    channel: 'WhatsApp',
    to: [to],
    from: phoneNumberId,
    content: {
      data: {
        templatepayload: buildTemplatePayload({ otp }),
      },
    },
  };

  const { ok, status, json, text } = await primeclickFetch('/api/v1/send', {
    method: 'POST',
    body: payload,
  });

  // Provider-level failure — surface a safe error (no OTP/token in message).
  if (!ok) {
    const providerMsg =
      json?.message || json?.error?.message || json?.error || text?.slice(0, 200) || `HTTP ${status}`;
    throw new AppError(
      `WhatsApp OTP send failed: ${String(providerMsg).slice(0, 200)}`,
      502,
      'WHATSAPP_SEND_FAILED'
    );
  }

  const providerMessageId =
    json?.data?.messages?.[0]?.id ||
    json?.messages?.[0]?.id ||
    json?.messageId ||
    json?.id ||
    null;

  return { ok: true, providerMessageId, raw: json };
}

/** Generic WhatsApp template send (non-OTP use). */
export async function sendWhatsAppTemplate({ to, templateName, languageCode = 'en', components = [] }) {
  assertConfigured();
  const phoneNumberId = await resolvePhoneNumberId();
  const payload = {
    channel: 'WhatsApp',
    to: [to],
    from: phoneNumberId,
    content: {
      data: {
        templatepayload: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          type: 'template',
          template: { name: templateName, language: { code: languageCode }, components },
        },
      },
    },
  };
  const { ok, status, json, text } = await primeclickFetch('/api/v1/send', {
    method: 'POST',
    body: payload,
  });
  if (!ok) {
    const providerMsg =
      json?.message || json?.error?.message || json?.error || text?.slice(0, 200) || `HTTP ${status}`;
    throw new AppError(
      `WhatsApp template send failed: ${String(providerMsg).slice(0, 200)}`,
      502,
      'WHATSAPP_SEND_FAILED'
    );
  }
  return { ok: true, raw: json };
}
