import { createHash } from 'node:crypto';
import { validEmail } from './payments.mjs';

export const paypalId = /^[A-Z0-9]{8,32}$/i;
const refPattern = /^[0-9a-f-]{36}$/;

function paypalError(response) {
  return Object.assign(new Error('PayPal request failed'), { code: 'PAYPAL_HTTP_' + response.status, status: response.status });
}

export function createPayPal(settings, fetchImpl = fetch) {
  if (!settings.paypal) return null;
  const { clientId, clientSecret, webhookId } = settings.paypal;
  const live = settings.mode === 'live';
  const api = live ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  const checkoutHost = live ? 'www.paypal.com' : 'www.sandbox.paypal.com';
  let token, expiresAt = 0, obtaining;
  async function getToken() {
    if (token && Date.now() < expiresAt) return token;
    if (!obtaining) {
      obtaining = (async () => {
        const response = await fetchImpl(api + '/v1/oauth2/token', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
          headers: { Authorization: 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'grant_type=client_credentials'
        });
        if (!response.ok) throw paypalError(response);
        const data = await response.json();
        if (typeof data.access_token !== 'string' || !Number.isFinite(data.expires_in)) throw new Error('Invalid PayPal token response');
        token = data.access_token;
        expiresAt = Date.now() + Math.max(0, data.expires_in - 60) * 1000;
        return token;
      })().finally(() => { obtaining = null; });
    }
    return obtaining;
  }

  async function request(path, method = 'GET', data, requestId) {
    const response = await fetchImpl(api + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + await getToken(), 'Content-Type': 'application/json',
        ...(requestId ? { 'PayPal-Request-Id': requestId, Prefer: 'return=representation' } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {})
    });
    if (!response.ok) throw paypalError(response);
    return response.json();
  }

  return {
    async start(order, origin) {
      const data = await request('/v2/checkout/orders', 'POST', {
        intent: 'CAPTURE',
        purchase_units: [{ reference_id: order.id, description: 'Islet Windows License',
          amount: { currency_code: order.currency, value: (order.amount / 100).toFixed(2) } }],
        payment_source: { paypal: { experience_context: {
          user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING', payment_method_preference: 'IMMEDIATE_PAYMENT_REQUIRED',
          return_url: origin + '/buy/paypal/return?order=' + order.id,
          cancel_url: origin + '/?dialog=buy&status=canceled' + (order.market === 'abroad' ? '&market=abroad' : '')
        } } }
      }, order.id);
      const link = data.links?.find(entry => ['payer-action', 'approve'].includes(entry.rel));
      const approval = new URL(link?.href);
      if (approval.origin !== 'https://' + checkoutHost || !paypalId.test(data.id || '')) throw new Error('Invalid PayPal approval response');
      return { id: 'paypal:' + data.id, url: approval.href };
    },
    async paid(providerId, orderId, amount, currency) {
      if (!paypalId.test(providerId || '') || !refPattern.test(orderId || '')) return null;
      const path = '/v2/checkout/orders/' + providerId;
      let data = await request(path);
      const unit = data.purchase_units?.length === 1 ? data.purchase_units[0] : null;
      if (data.id !== providerId || unit?.reference_id !== orderId ||
          unit.amount?.currency_code !== currency || unit.amount?.value !== (amount / 100).toFixed(2)) return null;
      if (data.status === 'APPROVED') {
        const captureId = createHash('sha256').update('capture:' + orderId).digest('hex').slice(0, 32);
        try { await request(path + '/capture', 'POST', {}, captureId); }
        catch (error) { if (![409, 422].includes(error.status)) throw error; }
        data = await request(path);
      }
      if (data.status !== 'COMPLETED') return null;
      const completed = data.purchase_units?.length === 1 ? data.purchase_units[0] : null;
      const captures = completed?.payments?.captures;
      const capture = captures?.length === 1 ? captures[0] : null;
      if (data.id !== providerId || completed?.reference_id !== orderId || capture?.status !== 'COMPLETED' ||
          !paypalId.test(capture.id || '') || capture.amount?.currency_code !== currency ||
          capture.amount?.value !== (amount / 100).toFixed(2)) return null;
      const email = data.payer?.email_address || data.payment_source?.paypal?.email_address;
      return {
        orderId, sessionId: 'paypal:' + providerId, paymentId: 'paypal:' + capture.id,
        mode: settings.mode, amount, currency,
        email: typeof email === 'string' && email.length <= 254 && validEmail.test(email) ? email : ''
      };
    },
    async verifiedEvent(headers, event) {
      if (!webhookId) return false;
      const names = ['auth-algo', 'cert-url', 'transmission-id', 'transmission-sig', 'transmission-time'];
      const signature = Object.fromEntries(names.map(name => [name.replaceAll('-', '_'), headers['paypal-' + name]]));
      if (Object.values(signature).some(value => typeof value !== 'string' || !value)) return false;
      const data = await request('/v1/notifications/verify-webhook-signature', 'POST',
        { ...signature, webhook_id: webhookId, webhook_event: event });
      return data.verification_status === 'SUCCESS';
    }
  };
}
