const copy = document.querySelector('#copy-key');
if (copy) {
  copy.addEventListener('click', async () => {
    const key = document.querySelector('#activation-key');
    const status = document.querySelector('#copy-status');
    try {
      await navigator.clipboard.writeText(key.value);
      status.textContent = 'Key copied.';
    } catch {
      key.select();
      status.textContent = 'Press Ctrl+C to copy the selected key.';
    }
  });
}

if (document.querySelector('[data-checkout-waiting]')) {
  const reference = location.pathname + location.search;
  const started = Number(sessionStorage.getItem(reference)) || Date.now();
  sessionStorage.setItem(reference, String(started));
  if (!copy && Date.now() - started < 120000) setTimeout(() => location.reload(), 4000);
  else if (!copy) document.querySelector('[role="status"]').textContent =
    'Payment confirmation is taking longer than expected. Refresh to check again, or look for the license email.';
}
