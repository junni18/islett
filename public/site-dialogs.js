const dialog = document.querySelector('#site-dialog');
const body = dialog?.querySelector('.site-dialog-body');
let trigger;
let activePath;
let pending = false;

function showStatus(container, message) {
  let status = container.querySelector('[data-request-status]');
  if (!status) {
    status = document.createElement('p');
    status.dataset.requestStatus = '';
    status.className = 'notice';
    status.setAttribute('role', 'status');
    container.append(status);
  }
  status.textContent = message;
}

async function showContent(response) {
  const { html } = await response.json();
  if (typeof html !== 'string') throw new Error('Dialog content is missing');
  const page = new DOMParser().parseFromString(html, 'text/html');
  const heading = page.body.querySelector('h1');
  if (!heading) throw new Error('Dialog heading is missing');
  body.replaceChildren(...page.body.childNodes);
  heading.tabIndex = -1;
  dialog.setAttribute('aria-label', heading.textContent);
  if (dialog.open) heading.focus({ preventScroll: true });
  watchQr(body);
}

async function loadDialog(url) {
  if (pending) return;
  pending = true;
  body.replaceChildren();
  showStatus(body, 'Loading…');
  try {
    await showContent(await fetch(url));
    activePath = url;
  } catch {
    activePath = null;
    showStatus(body, 'This form couldn’t load.');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'button button-outline';
    retry.textContent = 'Try again';
    retry.onclick = () => loadDialog(url);
    body.append(retry);
  } finally {
    pending = false;
  }
}

function openDialog(page, link) {
  if (pending) return;
  const kind = page.searchParams.get('dialog');
  if (kind !== 'buy' && kind !== 'support') return;
  const endpoint = '/api/dialogs/' + kind + page.search;
  const alreadyOpen = dialog.open;
  if (!alreadyOpen) {
    trigger = link;
    dialog.setAttribute('aria-label', kind === 'buy' ? 'Buy Islet' : 'Send a message');
    dialog.showModal();
  }
  const keepPurchase = !alreadyOpen && kind === 'buy' && body.querySelector('[data-qr-thanks]');
  if (!keepPurchase && (activePath !== endpoint || link?.hasAttribute('data-qr-restart'))) loadDialog(endpoint);
}

if (dialog && typeof dialog.showModal === 'function') {
  dialog.querySelector('.site-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => trigger?.focus({ preventScroll: true }));
  document.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (link.hasAttribute('data-site-dialog')) {
      event.preventDefault();
      openDialog(new URL(link.href), link);
    }
  });
  const page = new URL(location.href);
  if (['buy', 'support'].includes(page.searchParams.get('dialog'))) {
    openDialog(page, document.querySelector(`[data-site-dialog="${page.searchParams.get('dialog')}"]`));
    for (const key of ['dialog', 'status', 'market']) page.searchParams.delete(key);
    history.replaceState(history.state, '', page);
  }
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.matches('[data-support-inline]')) {
    event.preventDefault();
    await submitInlineSupport(form);
    return;
  }
  if (!form.matches('[data-dialog-submit]')) return;
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  if (button.disabled || pending) return;
  const isSupport = new URL(form.action).pathname === '/api/dialogs/support';
  pending = true;
  button.disabled = true;
  showStatus(body, isSupport ? 'Sending your message…' : 'Generating your QR code…');
  try {
    const response = await fetch(form.action, { method: 'POST', body: new URLSearchParams(new FormData(form)) });
    await showContent(response);
    if (isSupport && response.ok) activePath = null;
  } catch {
    showStatus(body, 'Something went wrong. Please try again.');
  } finally {
    pending = false;
    button.disabled = false;
  }
});

async function submitInlineSupport(form) {
  const button = form.querySelector('button[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  showStatus(form, 'Sending your message…');
  try {
    const response = await fetch(form.action, { method: 'POST', body: new URLSearchParams(new FormData(form)) });
    const { message } = await response.json();
    if (typeof message !== 'string') throw new Error('Support response is missing');
    if (response.ok) form.reset();
    showStatus(form, message);
  } catch {
    showStatus(form, 'Something went wrong. Please try again.');
  } finally {
    button.disabled = false;
  }
}

function watchQr(container) {
  const qr = container.querySelector('[data-qr-thanks]');
  if (!qr) return;
  const deadline = Number(qr.dataset.qrExpires);
  const thanks = new URL(qr.dataset.qrThanks, location.origin);
  const statusUrl = new URL(thanks);
  statusUrl.searchParams.set('status', '1');
  const status = qr.querySelector('.qr-status');
  const action = qr.querySelector('[data-qr-action]');
  const restart = qr.querySelector('[data-qr-restart]');
  async function check() {
    if (!qr.isConnected) return;
    if (Date.now() >= deadline && restart.hidden) {
      if (action) action.hidden = true;
      status.textContent = 'This payment session expired. Check your payment status before trying again.';
      restart.hidden = false;
    }
    if (!dialog?.contains(qr) || dialog.open) {
      try {
        const response = await fetch(statusUrl, { signal: AbortSignal.timeout(8000) });
        if (response.ok && (await response.json()).ready && qr.isConnected && (!dialog?.contains(qr) || dialog.open)) {
          location.assign(thanks);
          return;
        }
      } catch {
        // Keep the QR visible while the connection recovers.
      }
    }
    if (Date.now() < deadline + 120000) setTimeout(check, 4000);
  }
  setTimeout(check, 4000);
}

