import { createHash, timingSafeEqual } from 'node:crypto';
import { escapeHtml } from './html.mjs';

const digest = value => createHash('sha256').update(value).digest();

export function adminSettings(env) {
  if (!env.ADMIN_USERNAME && !env.ADMIN_PASSWORD) return null;
  if (!/^[A-Za-z0-9_.@-]{1,80}$/.test(env.ADMIN_USERNAME || '') || (env.ADMIN_PASSWORD || '').length < 20) {
    throw new Error('Set ADMIN_USERNAME and an ADMIN_PASSWORD of at least 20 characters');
  }
  return digest(env.ADMIN_USERNAME + ':' + env.ADMIN_PASSWORD);
}

export function checkAdmin(header, credential) {
  const match = /^Basic ([A-Za-z0-9+/=]{1,1024})$/i.exec(header || '');
  return Boolean(match && timingSafeEqual(digest(Buffer.from(match[1], 'base64')), credential));
}

const count = new Intl.NumberFormat('en-PH');
const formatCount = value => count.format(value ?? 0);
const formatMoney = (value, currency = 'PHP') => new Intl.NumberFormat('en-PH', {
  style: 'currency', currency: currency === 'USD' ? 'USD' : 'PHP', currencyDisplay: 'code'
}).format(Number(value ?? 0) / 100);

const sections = {
  overview: { label: 'Overview', icon: 'layout-dashboard', description: 'Traffic, sales, and recent support messages.' },
  traffic: { label: 'Traffic', icon: 'chart-no-axes-column-increasing', description: 'Homepage views and Windows download requests.' },
  orders: { label: 'Orders', icon: 'receipt-text', description: 'Track payments, PC activations, and license delivery.' },
  messages: { label: 'Support inbox', icon: 'inbox', description: 'Messages submitted through the Islet website.' },
  settings: { label: 'Settings', icon: 'settings', description: 'Manage website traffic data.' }
};
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const href = view => view === 'overview' ? '/admn' : '/admn?view=' + view;
const sum = (rows, field) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
const manilaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' });
const shortDate = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' });
const utcTime = value => escapeHtml((value instanceof Date ? value.toISOString() : String(value ?? '')).slice(0, 16).replace('T', ' '));

function calendarDays(recorded, range, now) {
  const byDate = new Map(recorded.map(row => [String(row.day).slice(0, 10), row]));
  const today = new Date(manilaDay.format(now) + 'T00:00:00Z');
  return Array.from({ length: range }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - range + 1 + index);
    const day = date.toISOString().slice(0, 10);
    const row = byDate.get(day);
    return { day, label: shortDate.format(date), views: Number(row?.page_views ?? 0), downloads: Number(row?.download_requests ?? 0) };
  });
}

function emptyState(symbol, heading, detail) {
  return `<div class="report-empty">${icon(symbol)}<strong>${heading}</strong><p>${detail}</p></div>`;
}

function metrics(totals, live) {
  const gross = live.filter(row => Number(row.paid) > 0).map(row => formatMoney(row.gross, row.currency));
  const items = [
    ['eye', 'Homepage views', formatCount(totals.views), 'All time'],
    ['download', 'Download requests', formatCount(totals.downloads), 'All time'],
    ['key-round', 'Live licenses sold', formatCount(sum(live, 'paid')), 'Paid live orders'],
    ['wallet', 'Gross live sales', gross.join('<br>') || '—', 'Before fees']
  ];
  return `<dl class="report-metrics">${items.map(([symbol, label, value, note]) => `<div class="report-panel report-metric">
    <dt><span class="report-icon">${icon(symbol)}</span>${label}</dt>
    <dd class="metric-value${symbol === 'wallet' ? ' metric-money' : ''}">${value}</dd><dd class="metric-note">${note}</dd>
    </div>`).join('')}</dl>`;
}

function trafficPanel(days, view) {
  const peak = Math.max(...days.flatMap(day => [day.views, day.downloads]));
  const busiest = days.reduce((leading, day) => day.views > leading.views ? day : leading);
  const targetStep = peak / 4;
  const unit = targetStep >= 1 ? 10 ** Math.floor(Math.log10(targetStep)) : 1;
  const step = Math.max(1, Math.ceil(targetStep / unit) * unit);
  const max = step * 4;
  const ticks = [max, step * 3, step * 2, step, 0];
  const rangeLinks = [7, 14, 30].map(range =>
    `<a href="${href(view)}${view === 'overview' ? '?' : '&amp;'}range=${range}"${range === days.length ? ' aria-current="true"' : ''}>${range} days</a>`).join('');
  const chart = days.map(({ label, views, downloads }, index) => `<div class="traffic-day">
    <div class="traffic-bars" title="${label} · ${formatCount(views)} views · ${formatCount(downloads)} downloads">
      <progress class="traffic-view" max="${max}" value="${views}"></progress><progress class="traffic-download" max="${max}" value="${downloads}"></progress>
    </div><span>${index === 0 || index === days.length - 1 || index === Math.floor(days.length / 2) ? label : ''}</span></div>`).join('');
  return `<section class="report-panel traffic-panel" aria-labelledby="traffic-title">
    <div class="panel-header"><div><h2 id="traffic-title">Website traffic</h2><p>Daily activity · Manila time</p></div>
      <nav class="range-control" aria-label="Traffic period">${rangeLinks}</nav></div>
    <dl class="traffic-summary" aria-label="Traffic in the selected period">
      <div><dt><span class="legend-dot legend-view" aria-hidden="true"></span>Homepage views</dt><dd>${formatCount(sum(days, 'views'))}</dd></div>
      <div><dt><span class="legend-dot legend-download" aria-hidden="true"></span>Download requests</dt><dd>${formatCount(sum(days, 'downloads'))}</dd></div>
      <div><dt>Busiest day by views</dt><dd>${busiest.views ? `<time datetime="${busiest.day}">${busiest.label}</time><small>${formatCount(busiest.views)} views</small>` : '—'}</dd></div>
    </dl>
    ${peak ? `<div class="traffic-chart" aria-hidden="true">
      <div class="traffic-axis">${ticks.map(tick => `<span>${formatCount(tick)}</span>`).join('')}</div>
      <div class="traffic-days">${chart}</div>
    </div>` : emptyState('chart-no-axes-column-increasing', 'No activity in this period', 'Views and downloads will appear here as they are recorded.')}
    <div class="panel-footer">${view === 'overview' ? `<a href="${href('traffic')}&amp;range=${days.length}">View daily traffic ${icon('arrow-right')}</a>` :
      'Views and download requests are counted individually.'}</div>
    </section>`;
}

function orderTable(orders, full) {
  if (!orders.length) return emptyState('receipt-text', 'No orders yet', 'Orders will appear when customers start checkout.');
  const rows = orders.map(row => {
    const mode = row.mode === 'test' ? 'test' : 'live';
    const reference = escapeHtml(row.id);
    const email = escapeHtml(row.email);
    const provider = row.session_id?.startsWith('paypal:') ? 'PayPal' : row.session_id ? 'QR Ph' : '';
    const slots = Math.max(Number(row.device_count) || 0, row.bound_device ? 1 : 0);
    const license = row.revoked_at ? '<span class="report-status warning">Revoked</span>' : row.online_order ? `${formatCount(slots)} / 2 PCs` : row.paid_at ? 'Legacy' : '—';
    const delivery = emailStatus(row.email_status);
    return `<tr data-order-row data-mode="${mode}" data-payment="${row.paid_at ? 'paid' : 'pending'}" data-reference="${reference}">
      <th scope="row" title="${reference}"><span class="order-reference">${reference.slice(0, 8)}</span><small>${email || 'No buyer email'}</small></th>
      <td class="numeric">${formatMoney(row.amount, row.currency)}<small>${provider}</small></td>
      <td><span class="report-status ${row.paid_at ? 'positive' : 'warning'}">${row.paid_at ? 'Paid' : 'Awaiting payment'}</span></td>
      <td><span class="report-status ${mode === 'test' ? 'neutral' : 'positive'}">${mode === 'test' ? 'Test' : 'Live'}</span></td>
      ${full ? `<td>${license}</td><td>${delivery}${row.attempts ? `<small>${formatCount(row.attempts)} attempts</small>` : ''}</td>` : ''}
      <td><time>${utcTime(row.created_at)}</time></td></tr>`;
  }).join('');
  return `<div class="report-table" tabindex="0" role="region" aria-labelledby="orders-title"><table>
    <thead><tr><th scope="col">Order / buyer</th><th scope="col">Amount</th><th scope="col">Payment</th><th scope="col">Mode</th>
    ${full ? '<th scope="col">License</th><th scope="col">Email delivery</th>' : ''}<th scope="col">Created (UTC)</th></tr></thead>
    <tbody>${rows}<tr data-no-matches hidden><td colspan="${full ? 7 : 5}">No orders match your filters.</td></tr></tbody></table></div>`;
}

function emailStatus(status) {
  return { sent: '<span class="report-status positive">Sent</span>', pending: '<span class="report-status warning">Pending</span>',
    review: '<span class="report-status warning">Needs review</span>' }[status] || '—';
}

function ordersPanel(orders, full) {
  const filters = full && orders.length ? `<div class="order-filters" data-order-filters role="group" aria-label="Filter recent orders" hidden>
    <label class="order-search">Search<input type="search" placeholder="Order reference or email" data-order-search></label>
    <label>Mode<select data-order-mode><option value="">All modes</option><option value="live">Live</option><option value="test">Test</option></select></label>
    <label>Payment<select data-order-payment><option value="">Any status</option><option value="paid">Paid</option><option value="pending">Awaiting payment</option></select></label>
    <p data-order-count role="status"></p></div>` : '';
  return `<section class="report-panel" aria-labelledby="orders-title">
    <div class="panel-header orders-header"><h2 id="orders-title">Recent orders</h2>
    ${full ? filters : `<a class="report-button" href="${href('orders')}">View orders ${icon('arrow-right')}</a>`}</div>
    ${orderTable(orders, full)}</section>`;
}

function overviewFollowups(messages) {
  return `<section class="report-panel followup-panel" aria-labelledby="followups-title">
    <div class="panel-header"><h2 id="followups-title">Support inbox</h2></div>
    <ul><li><a href="${href('messages')}"><span class="report-icon">${icon('inbox')}</span>
      <span>Recent support messages</span><strong>${formatCount(messages.length)}</strong>${icon('chevron-right')}</a></li></ul></section>`;
}

function settingsPanel({ review, error, result } = {}) {
  if (review) {
    const all = review.scope === 'all';
    const dates = review.from === review.to ? escapeHtml(review.from) : `${escapeHtml(review.from)} through ${escapeHtml(review.to)}`;
    const scope = all ? 'all recorded dates' : `${dates} in Manila time`;
    return `<section class="report-panel report-settings" aria-labelledby="reset-title">
      <h2 id="reset-title">Confirm traffic reset</h2>
      <p>This permanently removes homepage views and download requests for <strong>${scope}</strong>. New activity will still be recorded.</p>
      <form class="settings-actions" action="/admn/traffic/reset" method="post">
        <input type="hidden" name="token" value="${escapeHtml(review.token)}">
        <button class="report-button report-button-danger" type="submit">${all ? 'Reset all traffic' : 'Reset selected dates'}</button>
        <a class="report-button" href="${href('settings')}">Cancel</a>
      </form>
    </section>`;
  }
  const statuses = { complete: 'Traffic data was reset.', empty: 'There were no traffic records for the selected dates.' };
  const status = Object.hasOwn(statuses, result) ? statuses[result] : '';
  return `${error ? `<p class="settings-feedback settings-error" role="alert">${escapeHtml(error)}</p>` : ''}
    ${status ? `<p class="settings-feedback" role="status">${status}</p>` : ''}
    <section class="report-panel report-settings" aria-labelledby="export-title">
      <h2 id="export-title">Export traffic data</h2>
      <p>Download daily homepage views and Windows download requests for all recorded dates, in Manila time.</p>
      <div class="settings-actions"><a class="report-button" href="/admn/traffic.csv">${icon('download')} Download CSV</a></div>
    </section>
    <section class="report-panel report-settings" aria-labelledby="reset-title">
      <h2 id="reset-title">Reset traffic data</h2>
      <p>Reset homepage views and download requests. Export a CSV first if you need a copy.</p>
      <div class="settings-reset-options">
        <form class="settings-reset-form" action="/admn/traffic/reset" method="post">
          <h3>By date range</h3>
          <p id="reset-dates-help">Leave the end date blank to reset a single day. Dates use Manila time.</p>
          <div class="settings-dates">
            <label>Start date<input type="date" name="from" required aria-describedby="reset-dates-help"></label>
            <label>End date<input type="date" name="to" aria-describedby="reset-dates-help"></label>
          </div>
          <button class="report-button" type="submit" name="scope" value="range">Review date reset</button>
        </form>
        <form class="settings-reset-form" action="/admn/traffic/reset" method="post">
          <h3>All dates</h3>
          <p>Clear the entire history of recorded website traffic.</p>
          <button class="report-button report-button-danger-outline" type="submit" name="scope" value="all">Review full reset</button>
        </form>
      </div>
    </section>`;
}

function supportPanel(messages) {
  const items = messages.map(row => `<details class="report-message">
    <summary><span class="report-icon">${icon('mail')}</span><span class="message-label"><strong>${escapeHtml(row.subject)}</strong>
    <small>${escapeHtml(row.email)}</small></span><time>${utcTime(row.created_at)} UTC</time>${icon('chevron-down')}</summary>
    <div class="message-content"><p>${escapeHtml(row.message)}</p>
    <a class="report-button" href="mailto:${encodeURIComponent(row.email)}?subject=${encodeURIComponent('Re: ' + row.subject)}">${icon('reply')} Reply by email</a></div>
    </details>`).join('');
  return `<section class="report-panel" aria-labelledby="inbox-title"><div class="panel-header"><h2 id="inbox-title">Recent messages</h2>
    ${messages.length ? `<p>Showing ${formatCount(messages.length)} ${messages.length === 1 ? 'message' : 'messages'}</p>` : ''}</div>
    ${items || emptyState('inbox', 'No support messages yet', 'Messages from the support form will appear here.')}</section>`;
}

export function reportPage(report, { view, range, settings, now = new Date() } = {}) {
  const active = Object.hasOwn(sections, view) ? view : 'overview';
  const label = sections[active].label;
  const period = [7, 14, 30].includes(Number(range)) ? Number(range) : 14;
  const messages = report?.messages || [];
  let content;
  if (active === 'overview' || active === 'traffic') {
    const days = calendarDays(report.days, period, now);
    const traffic = trafficPanel(days, active);
    content = active === 'overview'
      ? `${metrics(report.totals, report.sales.filter(row => row.mode === 'live'))}<div class="report-overview-grid">${traffic}${overviewFollowups(messages)}</div>${ordersPanel(report.orders.slice(0, 5), false)}`
      : `${traffic}<section class="report-panel" aria-labelledby="daily-title"><div class="panel-header"><div><h2 id="daily-title">Daily totals</h2>
        <p>Last ${period} calendar days · Manila time</p></div></div><div class="report-table" tabindex="0" role="region" aria-labelledby="daily-title">
        <table><thead><tr><th scope="col">Date</th><th scope="col">Views</th><th scope="col">Downloads</th></tr></thead><tbody>
        ${days.toReversed().map(day => `<tr><th scope="row"><time datetime="${day.day}">${day.day}</time></th><td class="numeric">${formatCount(day.views)}</td><td class="numeric">${formatCount(day.downloads)}</td></tr>`).join('')}</tbody></table></div></section>`;
  } else if (active === 'orders') content = ordersPanel(report.orders, true);
  else if (active === 'settings') content = settingsPanel(settings);
  else content = supportPanel(messages);

  const navigation = Object.entries(sections).map(([key, item]) =>
    `<a href="${href(key)}"${key === active ? ' aria-current="page"' : ''}>${icon(item.icon)}<span>${item.label}</span></a>`).join('');
  const refresh = href(active) + (active === 'overview' ? '?' : '&amp;') + 'range=' + period;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow"><title>${label} · Islet Admin</title>
  <link rel="icon" href="/assets/islet-icon.png"><link rel="stylesheet" href="/styles.css?v=usage-dashboard"><link rel="stylesheet" href="/admin.css?v=dashboard-7">
  <script defer src="/assets/lucide.min.js"></script><script defer src="/site-icons.js"></script>
  ${active === 'orders' && report.orders.length ? '<script defer src="/admin-filters.js?v=1"></script>' : ''}
  </head><body class="admin-body"><a class="skip" href="#admin-main">Skip to dashboard</a>
  <div class="report-layout">
    <aside class="report-sidebar">
      <a class="brand" href="/admn"><img class="brand-mark" src="/assets/islet-icon.png" width="34" height="34" alt="">
      <span>Islet<small>Admin dashboard</small></span></a>
      <nav class="report-nav" aria-label="Admin sections">${navigation}</nav>
      <a class="report-home" href="/">Open website ${icon('arrow-up-right')}</a>
    </aside>
    <main id="admin-main" class="report">
      <header class="report-header"><div><h1>${label}</h1><p>${sections[active].description}</p></div>
      <div class="report-header-actions"><time datetime="${manilaDay.format(now)}">${icon('calendar-days')}${longDate.format(now)}</time>
      ${active === 'settings' ? '' : `<a class="report-button" href="${refresh}">${icon('refresh-cw')} Refresh</a>`}</div></header>
      ${content}
    </main>
  </div></body></html>`;
}
