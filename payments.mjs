import { createHmac, timingSafeEqual } from 'node:crypto';

export const validEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const intentId = /^pi_[a-z0-9_]{1,124}$/i;
export const qrLifetime = 1800;

export function checkoutSettings(env) {
  const mode = env.CHECKOUT_MODE || 'off';
  const target = env.TARGET_USER || 'global';
  if (!['ph', 'global', 'abroad'].includes(target)) throw new Error('Set TARGET_USER to ph, global, or abroad');
  if (mode === 'off') return { mode, target };
  if (!['test', 'live'].includes(mode)) throw new Error('Invalid CHECKOUT_MODE');
  const amount = Number(env.PRICE_CENTAVOS);
  const usdAmount = Number(env.PRICE_USD_CENTS || 299);
  const original = (value, current) => {
    if (!value?.trim()) return current * 2;
    const price = Number(value);
    return Number.isSafeInteger(price) && price > current && price <= 99999999 ? price : 0;
  };
  if (target !== 'abroad' && (!Number.isSafeInteger(amount) || amount < 100 || amount > 99999999)) throw new Error('Set PRICE_CENTAVOS');
  if (target !== 'ph' && (!Number.isSafeInteger(usdAmount) || usdAmount < 100 || usdAmount > 99999999)) throw new Error('Set PRICE_USD_CENTS');
  const emailEnabled = Boolean(env.SMTP_HOST || env.RESEND_API_KEY);
  const paymongoEnabled = env.PAYMONGO_ENABLED !== '0';
  const paypal = env.PAYPAL_CLIENT_ID || env.PAYPAL_CLIENT_SECRET ? {
    clientId: env.PAYPAL_CLIENT_ID, clientSecret: env.PAYPAL_CLIENT_SECRET, webhookId: env.PAYPAL_WEBHOOK_ID
  } : null;
  if (!paymongoEnabled && !paypal) throw new Error('Configure at least one payment provider');
  if (target === 'abroad' && !paypal) throw new Error('International checkout requires PayPal credentials');
  const required = paymongoEnabled ? ['PAYMONGO_SECRET_KEY', 'PAYMONGO_PUBLIC_KEY', 'PAYMONGO_WEBHOOK_SECRET'] : [];
  if (paypal) {
    required.push('PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET');
    if (mode === 'live') required.push('PAYPAL_WEBHOOK_ID');
  }
  if (emailEnabled) {
    required.push('LICENSE_FROM_EMAIL');
    if (env.SMTP_HOST) required.push('SMTP_USER', 'SMTP_PASSWORD');
    if (mode === 'test') required.push('TEST_RECIPIENT_EMAIL');
  }
  for (const key of required) if (!env[key]) throw new Error(`Set ${key} in .env`);
  if (paymongoEnabled && !new RegExp(`^sk_${mode}_[A-Za-z0-9_-]+$`).test(env.PAYMONGO_SECRET_KEY)) throw new Error('Set one PayMongo API key for the selected checkout mode');
  if (paymongoEnabled && !new RegExp(`^pk_${mode}_[A-Za-z0-9_-]+$`).test(env.PAYMONGO_PUBLIC_KEY)) throw new Error('Set the PayMongo public key for the selected checkout mode');
  if (emailEnabled && mode === 'test' && !validEmail.test(env.TEST_RECIPIENT_EMAIL)) throw new Error('Invalid TEST_RECIPIENT_EMAIL');
  const smtpPort = Number(env.SMTP_PORT || 587);
  if (env.SMTP_HOST && (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535 ||
      (env.SMTP_SECURE && !['true', 'false'].includes(env.SMTP_SECURE)))) throw new Error('Invalid SMTP_PORT or SMTP_SECURE');
  const smtp = env.SMTP_HOST ? {
    host: env.SMTP_HOST, port: smtpPort,
    secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : smtpPort === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
  } : null;
  return {
    mode, target, amount, usdAmount,
    originalAmount: original(env.ORIGINAL_PRICE_CENTAVOS, amount),
    originalUsdAmount: original(env.ORIGINAL_PRICE_USD_CENTS, usdAmount),
    paymongoEnabled, paypal, secret: env.PAYMONGO_SECRET_KEY, publicKey: env.PAYMONGO_PUBLIC_KEY, webhookSecret: env.PAYMONGO_WEBHOOK_SECRET,
    smtp, emailEnabled, mailKey: env.RESEND_API_KEY, from: env.LICENSE_FROM_EMAIL,
    testRecipient: mode === 'test' ? env.TEST_RECIPIENT_EMAIL : null
  };
}


export function validSignature(body, header, settings, now = Date.now()) {
  const values = Object.fromEntries((header || '').split(',').map(pair => pair.trim().split('=')));
  const timestamp = values.t;
  const remote = settings.mode === 'live' ? values.li : values.te;
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(remote || '') ||
      Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', settings.webhookSecret).update(timestamp + '.').update(body).digest();
  return timingSafeEqual(expected, Buffer.from(remote, 'hex'));
}

export function paidCheckout(payload, mode) {
  const event = payload.data?.attributes ?? (payload.event_type === 'send.webhook' ? payload.data : null);
  if (event?.livemode !== (mode === 'live')) return null;
  if (event.type === 'payment.paid') {
    const payment = event.data;
    const attrs = payment?.attributes;
    if (attrs?.status !== 'paid' || attrs.source?.type !== 'qrph' || attrs.currency !== 'PHP' ||
        !Number.isSafeInteger(attrs.amount) || !intentId.test(attrs.payment_intent_id || '') ||
        !/^pay_[a-z0-9_]{1,123}$/i.test(payment?.id || '')) return null;
    const email = typeof attrs.billing?.email === 'string' ? attrs.billing.email.trim() : '';
    return { sessionId: attrs.payment_intent_id, paymentId: payment.id, mode,
      amount: attrs.amount, currency: attrs.currency, email: email.length <= 254 && validEmail.test(email) ? email : '' };
  }
  if (event.type !== 'checkout_session.payment.paid') return null;
  const session = event.data;
  const attrs = session?.attributes;
  const payment = Array.isArray(attrs?.payments) && attrs.payments.find(entry => entry?.attributes?.status === 'paid');
  const orderId = attrs?.reference_number;
  if (!/^[0-9a-f-]{36}$/.test(orderId || '') || !/^cs_[a-z0-9_]{1,124}$/i.test(session?.id || '') ||
      !/^pay_[a-z0-9_]{1,123}$/i.test(payment?.id || '') ||
      !Number.isSafeInteger(payment.attributes.amount) || payment.attributes.source?.type !== 'qrph') return null;
  const email = [payment.attributes.billing?.email, attrs.billing?.email]
    .find(value => typeof value === 'string' && value.trim().length <= 254 && validEmail.test(value.trim()));
  return {
    orderId, sessionId: session.id, paymentId: payment.id, mode,
    amount: payment.attributes.amount, currency: payment.attributes.currency, email: email?.trim() || ''
  };
}

export async function startQrCheckout(settings, order, recordIntent, fetchImpl = fetch) {
  async function create(path, key, attributes) {
    const response = await fetchImpl('https://api.paymongo.com/v1/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { attributes } })
    });
    if (!response.ok) throw Object.assign(new Error('PayMongo request failed'), { code: 'PAYMONGO_HTTP_' + response.status });
    return (await response.json()).data;
  }
  const intent = await create('payment_intents', settings.secret, {
    amount: order.amount, currency: 'PHP', payment_method_allowed: ['qrph'], description: 'Islet Windows License ' + order.id
  });
  const clientKey = intent?.attributes?.client_key;
  if (!intentId.test(intent?.id || '') || typeof clientKey !== 'string' || !clientKey) throw new Error('Invalid PayMongo intent');
  await recordIntent(intent.id);
  const method = await create('payment_methods', settings.publicKey, { type: 'qrph', expiry_seconds: qrLifetime });
  if (!/^pm_[a-z0-9_]{1,123}$/i.test(method?.id || '')) throw new Error('Invalid PayMongo payment method');
  const expires = Date.now() + qrLifetime * 1000;
  const attached = await create(`payment_intents/${intent.id}/attach`, settings.publicKey, { payment_method: method.id, client_key: clientKey });
  const attributes = attached?.attributes;
  if (attached?.id !== intent.id || attributes?.status !== 'awaiting_next_action') throw new Error('Invalid PayMongo QR checkout');
  const action = attributes.next_action;
  if (settings.mode === 'test') {
    const url = URL.parse(action?.code?.test_url ?? action?.test_url ?? attributes.test_url ?? '');
    const trusted = url?.origin === 'https://paymongo.com' ||
      (url?.protocol === 'https:' && !url.port && url.hostname.endsWith('.paymongo.com'));
    const testUrl = trusted && !url.username && !url.password ? url.href : null;
    return { testUrl, expires };
  }
  const image = action?.code?.image_url;
  const source = typeof image === 'string' && image.startsWith('iVBORw0KGgo') ? 'data:image/png;base64,' + image : image;
  if (typeof source !== 'string' ||
      source.length > 350000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(source)) throw new Error('Invalid PayMongo QR image');
  return { image: source, expires };
}

