(() => {
  const island = document.querySelector('#island');
  const shortcuts = document.querySelectorAll('[data-demo-panel]');
  const controls = { dock: '#i-launch', search: '#i-search', todo: '#menu-todo', usage: '#manage-usage' };

  function syncShortcuts() {
    for (const button of shortcuts) {
      button.setAttribute('aria-pressed', String(button.dataset.demoPanel === island.dataset.state));
    }
  }

  for (const button of shortcuts) {
    button.addEventListener('click', () => {
      const panel = button.dataset.demoPanel;
      if (island.dataset.state === panel) rest();
      else document.querySelector(controls[panel]).click();
    });
  }
  new MutationObserver(syncShortcuts).observe(island, { attributes: true, attributeFilter: ['data-state'] });
  syncShortcuts();
})();
