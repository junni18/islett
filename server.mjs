import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { Reader } from 'maxmind';
import { checkoutSettings, paidCheckout, startQrCheckout, validEmail, validSignature } from './payments.mjs';
import { hash, licenseClaim, licenseSettings, signLease } from './licenses.mjs';
import { escapeHtml } from './html.mjs';
import { createPayPal, paypalId } from './paypal.mjs';
import { createMailSender } from './email.mjs';
import { adminSettings, checkAdmin, reportPage } from './reports.mjs';
import { openDatabase } from './store.mjs';

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};
const root = new URL('./public/', import.meta.url);
const installerName = 'Islet_0.2.4_x64-setup.exe';
const installer = new URL('./installer/' + installerName, import.meta.url);
const countryDatabaseFile = new URL('./geoip/dbip-country-lite.mmdb.gz', import.meta.url);
const unzip = promisify(gunzip);
const allowedStatic = /^\/(?:styles\.css|site-icons\.js|site-nav\.js|site-dialogs\.js|buy\.css|admin\.css|admin-filters\.js|checkout-status\.js|assets\/[A-Za-z0-9][A-Za-z0-9._-]*|demo-app\/(?:vendor\/)?[A-Za-z0-9][A-Za-z0-9._-]*)$/;
const orderIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const browserTokenPattern = /^[a-f0-9]{64}$/;

function reply(res, status, text, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(text);
}

function validTrafficDate(value) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

async function readBody(req, maxBytes) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('Request is too large'), { status: 413 });
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

async function serveFile(req, res, file, headers) {
  const { size } = await stat(file);
  res.writeHead(200, { ...headers, 'Content-Length': size });
  if (req.method === 'HEAD') res.end();
  else await pipeline(createReadStream(file), res);
}

function priceLabel(market) {
  const format = new Intl.NumberFormat(market.currency === 'USD' ? 'en-US' : 'en-PH', { style: 'currency', currency: market.currency });
  const price = amount => (market.currency === 'USD' ? 'US' : '') + format.format(amount / 100);
  const reference = market.original ? `<del aria-label="Reference price ${price(market.original)}">${price(market.original)}</del>` : '';
  return `<span class="price-pair">${reference}<strong>${price(market.amount)}</strong></span>`;
}

function checkoutProvider(settings, market) {
  if (settings.mode === 'off') return null;
  if (market.region === 'ph') return settings.paymongoEnabled !== false ? 'paymongo' : null;
  return settings.paypal ? 'paypal' : null;
}

function replyDialog(res, status, html, message) {
  return reply(res, status, JSON.stringify({ html, message }), 'application/json; charset=utf-8');
}

function buyDialog(settings, market, message = '', qr, emailError = false) {
  const provider = checkoutProvider(settings, market);
  const form = settings.mode === 'off' ? '<p>Online checkout is currently unavailable.</p>' : `
    <div class="order-summary">
      <div><h2>Islet license</h2><p>Up to two Windows PCs</p></div>
      <div class="order-total">${priceLabel(market)}<p>One-time payment</p></div>
    </div>
    ${settings.mode === 'test' ? '<p class="checkout-test"><strong>Test checkout</strong> · Test licenses only</p>' : ''}
    ${qr ? qrContent(qr, settings.mode) : provider ? `<form class="payment-form" method="post" action="/api/checkout${provider === 'paypal' ? '/paypal' : ''}"${provider === 'paymongo' ? ' data-dialog-submit' : ''}>
      <label for="checkout-email">Email <span class="optional-label">(optional)</span></label>
      <input id="checkout-email" name="email" type="email" autocomplete="email" maxlength="254" aria-describedby="checkout-email-note"${emailError ? ' aria-invalid="true"' : ''}>
      <p id="checkout-email-note">${emailError ? 'Enter a valid email address or leave this field blank.'
        : !settings.emailEnabled ? 'Your license key will be on the confirmation page.'
        : settings.mode === 'test' ? 'Test emails go to the configured test inbox.' : 'We’ll email your license key after payment.'}</p>
      <button class="button button-primary" type="submit">${provider === 'paypal' ? 'Pay with PayPal' : settings.mode === 'test' ? 'Start QR Ph test' : 'Generate QR Ph code'}</button>
      ${provider === 'paymongo' && settings.mode === 'live' ? '<p>Scan the code with a participating bank or e-wallet app.</p>' : ''}
    </form>` : '<p class="notice" role="status">Checkout is currently unavailable in your region.</p>'}`;
  return `
    <header class="purchase-header"><img src="/assets/islet-icon.png" width="48" height="48" alt=""><h1>${qr ? settings.mode === 'test' ? 'Test payment' : 'Scan to pay' : 'Buy Islet'}</h1></header>
    ${message ? '<p class="notice" role="status">' + escapeHtml(message) + '</p>' : ''}${form}
    <footer class="purchase-footer"><a href="/#support">License support</a><a href="https://db-ip.com">IP geolocation by DB-IP</a></footer>`;
}

function qrContent(qr, mode) {
  const thanks = `/buy/thanks?order=${qr.orderId}`;
  const payment = mode === 'test'
    ? qr.testUrl
      ? `<a class="button button-primary" data-qr-action href="${escapeHtml(qr.testUrl)}" target="_blank" rel="noopener noreferrer">Open PayMongo simulator</a>`
      : '<p>PayMongo did not return a simulator link for this order.</p>'
    : `<p>Open your banking or e-wallet app, scan the QR, and confirm the amount shown above.</p>
       <img class="payment-qr" data-qr-action src="${qr.image}" alt="QR Ph payment code for your Islet order" width="224" height="224">`;
  return `<section class="qr-checkout" data-qr-expires="${qr.expires}" data-qr-thanks="${thanks}">
    ${payment}
    <p role="status" class="qr-status">Waiting for payment confirmation</p>
    <a href="${thanks}">Check payment status</a>
    <a href="/?dialog=buy" data-site-dialog="buy" data-qr-restart hidden>Back to checkout</a>
    </section>`;
}

function supportForm(fields = {}, inline = false) {
  const prefix = inline ? 'support-' : '';
  return `<form method="post" action="/api/dialogs/support" ${inline ? 'class="support-form" data-support-inline' : 'data-dialog-submit'}>
      <label for="${prefix}email">Your email</label>
      <input id="${prefix}email" name="email" type="email" maxlength="254" autocomplete="email" required value="${escapeHtml(fields.email)}">
      <label for="${prefix}subject">Subject</label>
      <input id="${prefix}subject" name="subject" maxlength="120" required value="${escapeHtml(fields.subject)}">
      <label for="${prefix}message">Message</label>
      <textarea id="${prefix}message" name="message" rows="${inline ? 4 : 5}" maxlength="2000" required aria-describedby="${prefix}message-note">${escapeHtml(fields.message)}</textarea>
      <p id="${prefix}message-note">Please leave out passwords and activation keys.</p>
      <button class="button button-primary" type="submit">Send message</button>
      ${inline ? '<p class="notice" role="status" data-request-status></p>' : ''}
    </form>`;
}

function supportDialog(notice = '', fields = {}, sent = false) {
  return `
    <header class="purchase-header"><img src="/assets/islet-icon.png" width="48" height="48" alt=""><h1>${sent ? 'Message sent' : 'Send a message'}</h1></header>
    ${notice ? '<p class="notice" role="status">' + escapeHtml(notice) + '</p>' : ''}
    ${sent ? '' : supportForm(fields)}`;
}

function thanksPage(order, reference) {
  const waiting = order && (!order.license_key || order.email_status === 'pending');
  const title = order?.license_key ? 'Thank you for buying Islet' : order ? 'Confirming your payment' : 'Order not available';
  const message = order?.license_key
    ? `<p>${order.email_status === 'sent' ? 'We also emailed your activation key.' : order.email_status === 'review'
      ? 'Email delivery needs attention. You can copy your key below.' : order.email_status === 'pending'
      ? 'We’re sending your activation key by email.' : 'Copy and save your activation key before you leave this page.'}</p>
      <label for="activation-key">Activation key${order.mode === 'test' ? ' (test)' : ''}</label>
      <input id="activation-key" readonly value="${escapeHtml(order.license_key)}">
      <button type="button" class="button button-primary" id="copy-key">Copy key</button>
      <p id="copy-status" role="status"></p>
      <p>In Islet, open Settings → License and paste the key on the PC you want to activate.</p>`
    : order ? `<p role="status">Waiting for ${order.session_id?.startsWith('paypal:') ? 'PayPal' : 'PayMongo'} to confirm payment. This page will check again automatically.</p>`
      : '<p>Open this page in the browser you used to pay. If you still can’t find your key, contact Support with your payment reference.</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/buy.css">
    <script defer src="/checkout-status.js"></script></head>
    <body><main class="checkout" ${waiting ? 'data-checkout-waiting' : ''}>
    <a href="/">Back to Islet</a><h1>${title}</h1>${message}
    ${order ? `<p class="notice">Order reference: ${escapeHtml(reference)}</p>` : ''}
    <p class="support-contact"><a href="/#support">Installation and license support</a></p></main></body></html>`;
}

function browserToken(req, name) {
  const entry = (req.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith(name + '='));
  const value = entry?.slice(name.length + 1);
  return browserTokenPattern.test(value || '') ? value : null;
}

function isLocalProxy(req, trustProxy) {
  return trustProxy && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
}

function clientAddress(req, trustProxy) {
  const forwarded = isLocalProxy(req, trustProxy) ? req.headers['x-real-ip'] : undefined;
  const address = typeof forwarded === 'string' && isIP(forwarded) ? forwarded : req.socket.remoteAddress;
  const ipv4 = address?.replace(/^::ffff:/i, '');
  return ipv4 && isIP(ipv4) === 4 ? ipv4 : address;
}

function isCountryCode(value) {
  return typeof value === 'string' && /^[A-Z]{2}$/.test(value) && !['XX', 'ZZ'].includes(value);
}

function rateLimit(trustProxy, perClient, overall) {
  const counters = new Map();
  let windowStart = 0;
  let requestsThisMinute = 0;
  return req => {
    const now = Date.now();
    if (now - windowStart >= 60000) {
      counters.clear();
      requestsThisMinute = 0;
      windowStart = now;
    }
    const client = clientAddress(req, trustProxy);
    const count = counters.get(client) || 0;
    if (count >= perClient || requestsThisMinute >= overall) return false;
    counters.set(client, count + 1);
    requestsThisMinute += 1;
    return true;
  };
}

export function createApp(store, settings, { origin, renderOrigin, issuer = { mode: 'off' }, supportEmail, adminCredential, trustProxy = false,
  trustCountryHeader = false, renderIngress = false, fetchImpl = fetch, logError = console.error }) {
  const contact = supportEmail && validEmail.test(supportEmail)
    ? `<p class="support-contact"><a href="mailto:${encodeURIComponent(supportEmail).replace('%40', '@')}">Email Islet support</a></p>`
    : '';
  const limitCheckout = rateLimit(trustProxy, 8, 100);
  const limitAdminFailures = rateLimit(trustProxy, 8, 200);
  const limitLicense = rateLimit(trustProxy, 120, 1500);
  const limitSupport = rateLimit(trustProxy, 3, 60);
  const pendingTrafficResets = new Map();
  const publicOrigins = new Set(renderOrigin ? [origin, renderOrigin] : [origin]);
  const secureCookie = origin.startsWith('https://');
  const cookieName = secureCookie ? '__Host-islet-checkout' : 'islet-checkout';
  const paypal = createPayPal(settings, fetchImpl);
  const countryDatabase = settings.mode !== 'off' && (settings.target || 'global') === 'global'
    ? readFile(countryDatabaseFile).then(unzip).then(data => new Reader(data)).catch(() => {
      logError('Could not load the IP country database. Checkout will use the default payment method when the country is unknown.');
      return null;
    })
    : null;

  async function marketFor(req) {
    const target = settings.target || 'global';
    let country;
    if (target === 'global') {
      const header = trustCountryHeader && isLocalProxy(req, trustProxy) ? req.headers['x-islet-country'] : undefined;
      if (isCountryCode(header)) {
        country = header;
      } else {
        const renderIp = renderIngress ? req.headers['cf-connecting-ip'] : undefined;
        const address = typeof renderIp === 'string' && isIP(renderIp) ? renderIp : clientAddress(req, trustProxy);
        if (countryDatabase && address && isIP(address)) {
          country = (await countryDatabase)?.get(address)?.country?.iso_code;
        }
      }
    }
    const region = target !== 'global' ? target
      : isCountryCode(country) ? (country === 'PH' ? 'ph' : 'abroad')
      : paypal ? 'abroad' : 'ph';
    return { region, currency: region === 'ph' ? 'PHP' : 'USD',
      amount: region === 'ph' ? settings.amount : (settings.usdAmount ?? 299),
      original: region === 'ph' ? settings.originalAmount : settings.originalUsdAmount };
  }

  async function siteActions(req) {
    const market = await marketFor(req);
    const available = checkoutProvider(settings, market);
    const href = '/?dialog=buy';
    const nav = available
      ? `<a class="button button-primary nav-cta" href="${href}" data-site-dialog="buy">Buy a license</a>`
      : '<a class="button button-primary nav-cta" href="/download/windows">Download free trial</a>';
    const buy = available ? `<a class="button button-outline price-cta" href="${href}" data-site-dialog="buy"><span>Buy a license</span> ${priceLabel(market)}</a>` : '';
    const testNote = available && settings.mode === 'test' ? '<p class="checkout-test-note">Test checkout</p>' : '';
    return { nav, buy, testNote };
  }

  async function confirmPayPal(providerId, order) {
    if (!order || order.license_key) return;
    const paid = await paypal.paid(providerId, order.id, order.amount, order.currency);
    if (paid) await store.fulfill(paid, issuer, settings);
  }

  async function handleTrafficReset(req, res) {
    if (req.headers.origin !== origin) return reply(res, 403, 'Wrong origin');
    if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) {
      return reply(res, 415, 'Unsupported content type');
    }
    const form = new URLSearchParams((await readBody(req, 1024)).toString('utf8'));
    const renderSettings = (status, options) => reply(res, status, reportPage(null, { view: 'settings', settings: options }), types['.html']);
    const token = form.get('token');
    if (form.has('token')) {
      const reset = pendingTrafficResets.get(token);
      pendingTrafficResets.delete(token);
      if (!reset || reset.expiresAt <= Date.now()) {
        return renderSettings(409, { error: 'This confirmation has expired or was already used. Review the reset again.' });
      }
      const removed = await store.resetTraffic(reset);
      res.writeHead(303, { Location: `/admn?view=settings&reset=${removed ? 'complete' : 'empty'}`, 'Cache-Control': 'no-store' });
      return res.end();
    }
    const scope = form.get('scope');
    if (scope !== 'all' && scope !== 'range') return renderSettings(400, { error: 'Choose a reset option.' });
    const from = form.get('from');
    const to = form.get('to') || from;
    if (scope === 'range' && (!validTrafficDate(from) || !validTrafficDate(to) || from > to)) {
      return renderSettings(400, { error: 'Enter a valid start and end date. The end date must be on or after the start date.' });
    }
    if (pendingTrafficResets.size >= 64) pendingTrafficResets.delete(pendingTrafficResets.keys().next().value);
    const review = { scope, from, to, token: randomBytes(32).toString('hex'), expiresAt: Date.now() + 5 * 60 * 1000 };
    pendingTrafficResets.set(review.token, review);
    return renderSettings(200, { review });
  }

  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    try {
      const url = new URL(req.url, origin);
      const path = url.pathname;
      const read = req.method === 'GET' || req.method === 'HEAD';
      if (read && path === '/healthz') return reply(res, 200, 'ok');
      if (read && path === '/api/dialogs/support') {
        return replyDialog(res, 200, supportDialog());
      }
      if (req.method === 'POST' && path === '/api/dialogs/support') {
        const respond = (status, message, fields, sent) => replyDialog(res, status, supportDialog(message, fields, sent), message);
        if (req.headers.origin && !publicOrigins.has(req.headers.origin)) return reply(res, 403, 'Wrong origin');
        if (!limitSupport(req)) return respond(429, 'Too many messages. Please try again shortly.');
        if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) {
          return reply(res, 415, 'Unsupported content type');
        }
        const input = new URLSearchParams((await readBody(req, 24576)).toString('utf8'));
        const fields = Object.fromEntries(['email', 'subject', 'message'].map(name => [name, input.get(name)?.trim() || '']));
        if (fields.email.length > 254 || !validEmail.test(fields.email) || !fields.subject || fields.subject.length > 120 ||
            !fields.message || fields.message.length > 2000) {
          return respond(400, 'Enter your email, a subject, and a message of up to 2,000 characters.', fields);
        }
        await store.addSupportMessage(fields);
        return respond(200, 'Your message was sent to Islet Support.', {}, true);
      }
      if (read && (path === '/blog' || path === '/blog/')) {
        const template = await readFile(new URL('blog.html', root), 'utf8');
        return reply(res, 200, req.method === 'HEAD' ? '' : template.replace('<!-- ISLET_NAV_CTA -->', (await siteActions(req)).nav), types['.html']);
      }
      const adminPage = path === '/admn' || path === '/admn/';
      const exportTraffic = path === '/admn/traffic.csv';
      const resetTraffic = path === '/admn/traffic/reset' && req.method === 'POST';
      if ((read && (adminPage || exportTraffic)) || resetTraffic) {
        if (!adminCredential) return reply(res, 404, 'Not found');
        const trustedProxy = renderIngress || isLocalProxy(req, trustProxy);
        const secure = req.socket.encrypted || (trustedProxy && req.headers['x-forwarded-proto'] === 'https');
        if (!secure) return reply(res, 403, 'Islet reports require HTTPS.');
        if (!checkAdmin(req.headers.authorization, adminCredential)) {
          if (req.headers.authorization && !limitAdminFailures(req)) return reply(res, 429, 'Too many sign-in attempts.');
          res.setHeader('WWW-Authenticate', 'Basic realm="Islet reports", charset="UTF-8"');
          return reply(res, 401, 'Sign in to see Islet reports.');
        }
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.setHeader('Referrer-Policy', 'same-origin');
        res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
        if (resetTraffic) return await handleTrafficReset(req, res);
        if (exportTraffic) {
          res.setHeader('Content-Disposition', 'attachment; filename="islet-traffic.csv"');
          if (req.method === 'HEAD') return reply(res, 200, '', 'text/csv; charset=utf-8');
          const days = await store.exportTraffic();
          const csv = ['date,homepage_views,download_requests', ...days.map(day => `${day.day},${day.page_views},${day.download_requests}`)];
          return reply(res, 200, csv.join('\r\n') + '\r\n', 'text/csv; charset=utf-8');
        }
        const view = url.searchParams.get('view');
        if (view === 'delivery') {
          res.writeHead(302, { Location: '/admn?view=settings', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (view === 'settings') return reply(res, 200, req.method === 'HEAD' ? '' : reportPage(null, {
          view, settings: { result: url.searchParams.get('reset') }
        }), types['.html']);
        return reply(res, 200, req.method === 'HEAD' ? '' : reportPage(await store.report(), {
          view, range: url.searchParams.get('range')
        }), types['.html']);
      }
      if (read && (path === '/' || path === '/index.html')) {
        if (req.method === 'GET') await store.count('view').catch(() => logError('Could not record page view'));
        const template = await readFile(new URL('index.html', root), 'utf8');
        const { nav, buy, testNote } = await siteActions(req);
        const html = template.replace('<!-- ISLET_BUY_LINK -->', buy).replace('<!-- ISLET_CHECKOUT_NOTE -->', testNote).replace('<!-- ISLET_NAV_CTA -->', nav)
          .replace('<!-- ISLET_SUPPORT_FORM -->', supportForm({}, true)).replace('<!-- ISLET_SUPPORT_CONTACT -->', contact);
        return reply(res, 200, req.method === 'HEAD' ? '' : html, types['.html']);
      }
      if (read && path === '/download/windows') {
        await stat(installer);
        if (req.method === 'GET') await store.count('download').catch(() => logError('Could not record download'));
        return await serveFile(req, res, installer, { 'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${installerName}"`, 'Cache-Control': 'no-store' });
      }
      if (read && path === '/api/dialogs/buy') {
        const status = url.searchParams.get('status');
        const message = status === 'returned'
          ? 'If you already paid, use the thank-you page to copy your key or contact Islet Support.'
          : status === 'canceled' ? 'You returned from checkout.' : '';
        return replyDialog(res, 200, buyDialog(settings, await marketFor(req), message));
      }
      if (read && path === '/buy/thanks') {
        const reference = url.searchParams.get('order');
        const browser = browserToken(req, cookieName);
        const order = browser && orderIdPattern.test(reference || '') ? await store.checkoutStatus(reference, hash(browser)) : null;
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        if (url.searchParams.get('status') === '1') {
          return reply(res, order ? 200 : 404, JSON.stringify({ ready: Boolean(order?.license_key) }), 'application/json; charset=utf-8');
        }
        res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
        return reply(res, order ? 200 : 404, thanksPage(order, reference), types['.html']);
      }
      if (req.method === 'GET' && path === '/buy/paypal/return') {
        const reference = url.searchParams.get('order');
        const providerId = url.searchParams.get('token');
        const browser = browserToken(req, cookieName);
        const order = paypal && browser && orderIdPattern.test(reference || '') && paypalId.test(providerId || '')
          ? await store.checkoutStatus(reference, hash(browser)) : null;
        if (!order || order.mode !== settings.mode || order.session_id !== 'paypal:' + providerId) return reply(res, 404, 'Order not found');
        await confirmPayPal(providerId, order);
        res.writeHead(303, { Location: '/buy/thanks?order=' + reference, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
        return res.end();
      }
      if (req.method === 'POST' && (path === '/api/checkout' || path === '/api/checkout/paypal')) {
        if (settings.mode === 'off') return reply(res, 503, 'Online checkout is currently unavailable.');
        const usePayPal = path.endsWith('/paypal');
        if (usePayPal ? !paypal : settings.paymongoEnabled === false) return reply(res, 503, 'Payment method unavailable.');
        const checkoutOrigin = req.headers.origin || origin;
        if (!publicOrigins.has(checkoutOrigin)) return reply(res, 403, 'Wrong origin');
        if (!limitCheckout(req)) return reply(res, 429, 'Too many checkout attempts. Try again shortly.');
        if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) {
          return reply(res, 415, 'Unsupported content type');
        }
        const fields = new URLSearchParams((await readBody(req, 4096)).toString('utf8'));
        const market = await marketFor(req);
        if (checkoutProvider(settings, market) !== (usePayPal ? 'paypal' : 'paymongo')) {
          return reply(res, 400, 'This payment method is unavailable for your region. Reopen the buy page to continue.');
        }
        const email = fields.get('email')?.trim() || '';
        if (email && (email.length > 254 || !validEmail.test(email))) {
          return usePayPal ? reply(res, 400, 'Enter a valid email address or leave this field blank.')
            : replyDialog(res, 400, buyDialog(settings, market, '', undefined, true));
        }
        const browser = browserToken(req, cookieName) || randomBytes(32).toString('hex');
        const order = { id: randomUUID(), mode: settings.mode, amount: market.amount, currency: market.currency, email };
        await store.createOrder(order, hash(browser));
        const cookie = `${cookieName}=${browser}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` + (secureCookie ? '; Secure' : '');
        if (!usePayPal) {
          const qr = await startQrCheckout(settings, order, id => store.attachSession(order.id, id), fetchImpl);
          res.setHeader('Set-Cookie', cookie);
          res.setHeader('Referrer-Policy', 'no-referrer');
          return replyDialog(res, 200, buyDialog(settings, market, '', { ...qr, orderId: order.id }));
        }
        const session = await paypal.start(order, checkoutOrigin);
        await store.attachSession(order.id, session.id);
        res.writeHead(303, { Location: session.url, 'Set-Cookie': cookie, 'Cache-Control': 'no-store' });
        return res.end();
      }
      if (req.method === 'POST' && path === '/api/webhooks/paypal') {
        if (!paypal || !settings.paypal.webhookId) return reply(res, 503, 'PayPal webhook is not configured');
        const body = await readBody(req, 262144);
        let event;
        try { event = JSON.parse(body); } catch { return reply(res, 400, 'Invalid JSON'); }
        if (!['CHECKOUT.ORDER.APPROVED', 'PAYMENT.CAPTURE.COMPLETED'].includes(event?.event_type)) return reply(res, 200, 'ok');
        if (!await paypal.verifiedEvent(req.headers, event)) return reply(res, 401, 'Invalid PayPal signature');
        const providerId = event.event_type === 'CHECKOUT.ORDER.APPROVED'
          ? event.resource?.id : event.resource?.supplementary_data?.related_ids?.order_id;
        if (paypalId.test(providerId || '')) {
          await confirmPayPal(providerId, await store.orderBySession('paypal:' + providerId, settings.mode));
        }
        return reply(res, 200, 'ok');
      }
      if (req.method === 'POST' && path === '/api/webhooks/paymongo') {
        if (settings.mode === 'off' || settings.paymongoEnabled === false) return reply(res, 503, 'PayMongo checkout is disabled');
        const body = await readBody(req, 262144);
        if (!validSignature(body, req.headers['paymongo-signature'], settings)) return reply(res, 401, 'Invalid signature');
        let payload;
        try { payload = JSON.parse(body); } catch { return reply(res, 400, 'Invalid JSON'); }
        const paid = payload && paidCheckout(payload, settings.mode);
        if (paid) {
          const orderId = paid.orderId || (await store.orderBySession(paid.sessionId, paid.mode))?.id;
          if (orderId) {
            const result = await store.fulfill({ ...paid, orderId }, issuer, settings);
            if (result === 'mismatch') logError(`Paid event does not match order ${orderId}`);
          }
        }
        return reply(res, 200, 'ok');
      }
      if (req.method === 'POST' && path === '/api/licenses/check') {
        const type = 'application/json; charset=utf-8';
        if (issuer.mode === 'off') return reply(res, 503, '{"status":"unavailable"}', type);
        if (!limitLicense(req)) return reply(res, 429, '{"status":"busy"}', type);
        let input;
        try { input = JSON.parse(await readBody(req, 4096)); } catch { return reply(res, 400, '{"status":"invalid"}', type); }
        if ((input?.mode || 'live') !== issuer.mode) return reply(res, 503, '{"status":"unavailable"}', type);
        const claim = licenseClaim(issuer, input?.key, input?.device);
        if (!claim) return reply(res, 400, '{"status":"invalid"}', type);
        const status = await store.checkLicense(claim, issuer.mode, input.purpose === 'activate');
        if (status !== 'active') return reply(res, 403, JSON.stringify({ status }), type);
        const lease = signLease(issuer.key, claim.device, claim.keyHash, claim.limit);
        return reply(res, 200, JSON.stringify({ status, lease }), type);
      }
      if (read && allowedStatic.test(path) && types[extname(path)]) {
        return await serveFile(req, res, new URL(path.slice(1), root),
          { 'Content-Type': types[extname(path)], 'Cache-Control': 'public, max-age=3600' });
      }
      return reply(res, 404, 'Not found');
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      if (error.code === 'ENOENT') return reply(res, 404, 'Not found');
      if (error.status === 413) return reply(res, 413, 'Request is too large');
      logError(`Request failed (${error.code || error.name})`);
      return reply(res, 503, 'Islet could not process this request. Please try again later.');
    }
  });
}

async function run() {
  const settings = checkoutSettings(process.env);
  const issuer = licenseSettings(process.env, settings.mode);
  const adminCredential = adminSettings(process.env);
  const renderIngress = process.env.RENDER === 'true';
  const host = process.env.HOST || (renderIngress ? '0.0.0.0' : '127.0.0.1');
  const port = Number(process.env.PORT || 3100);
  const renderOrigin = renderIngress && process.env.RENDER_EXTERNAL_URL ? new URL(process.env.RENDER_EXTERNAL_URL).origin : undefined;
  const origin = new URL(process.env.PUBLIC_ORIGIN || renderOrigin || `http://127.0.0.1:${port}`).origin;
  if (issuer.mode === 'live' && !origin.startsWith('https://')) throw new Error('Live licensing requires an HTTPS PUBLIC_ORIGIN');
  await stat(fileURLToPath(installer));
  const { client, store } = await openDatabase();
  const server = createApp(store, settings, {
    origin, renderOrigin, issuer, adminCredential, supportEmail: process.env.SUPPORT_EMAIL, trustProxy: process.env.TRUST_LOCAL_PROXY === '1',
    trustCountryHeader: process.env.TRUST_COUNTRY_HEADER === '1', renderIngress
  });
  let timer;
  if (settings.mode !== 'off' && settings.emailEnabled) {
    const send = createMailSender(settings, origin);
    const processMail = () => store.deliverDue(settings.mode, send)
      .catch(error => console.error(`Email queue unavailable (${error.code || error.name})`));
    timer = setInterval(processMail, 10000);
    void processMail();
  }
  server.listen(port, host, () => console.log(`Islet listening on ${host}:${port} (checkout ${settings.mode})`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    clearInterval(timer);
    server.close(() => { void client.close(); });
  });
}

function mongoStartupProblem(error) {
  const known = {
    ECONNREFUSED: 'connection refused', ECONNRESET: 'connection reset', ETIMEDOUT: 'connection timed out',
    ENOTFOUND: 'hostname did not resolve', EAI_AGAIN: 'DNS lookup timed out', EHOSTUNREACH: 'network unreachable',
    MongoNetworkTimeoutError: 'connection timed out', ERR_TLS_CERT_ALTNAME_INVALID: 'TLS hostname mismatch',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'TLS certificate not trusted', CERT_HAS_EXPIRED: 'TLS certificate expired',
    18: 'authentication failed'
  };
  const nodes = Array.from(error.reason?.servers?.values() || [], server => server.error);
  const details = new Set();
  for (const cause of [error, ...nodes]) {
    for (const candidate of [cause, cause?.cause, cause?.cause?.cause]) {
      const tag = candidate?.code || candidate?.name;
      if (Object.hasOwn(known, tag)) details.add(known[tag]);
    }
  }
  return `MongoDB startup failed (${error.name}${error.code ? ' ' + error.code : ''})${details.size ? ': ' + [...details].join(', ') : ''}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => {
    const problem = error.name?.startsWith('Mongo') ? mongoStartupProblem(error) : error.code || error.message;
    console.error(error.path ? `${error.code}: ${error.syscall} ${error.path}` : problem);
    process.exitCode = 1;
  });
}
