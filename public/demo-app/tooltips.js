(() => {
  const island = document.querySelector('#island');
  const tooltip = document.querySelector('#island-tooltip');
  const label = document.querySelector('#tooltip-label');
  const detail = document.querySelector('#tooltip-detail');
  let anchor;
  let timer;
  let keyboardMode = false;

  function hide() {
    clearTimeout(timer);
    if (anchor?.getAttribute('aria-describedby') === 'tooltip-detail') {
      anchor.removeAttribute('aria-describedby');
    }
    anchor = null;
    tooltip.hidden = true;
  }

  function place() {
    if (tooltip.hidden) return;
    if (!anchor?.isConnected || anchor.closest('[inert]')) { hide(); return; }
    const rect = anchor.getBoundingClientRect();
    const islandRect = island.getBoundingClientRect();
    const belowIsland = anchor.closest('#dock, .idle-controls');
    const bottom = belowIsland ? islandRect.bottom : rect.bottom;
    const size = tooltip.getBoundingClientRect();
    const targetCenter = rect.left + rect.width / 2;
    const left = Math.max(8, Math.min(innerWidth - size.width - 8, targetCenter - size.width / 2));
    const below = bottom + size.height + 8 <= innerHeight;
    tooltip.dataset.placement = below ? 'below' : 'above';
    tooltip.style.left = left + 'px';
    tooltip.style.top = Math.max(4, below ? bottom + 7 : rect.top - size.height - 7) + 'px';
    tooltip.style.setProperty('--tooltip-pointer', Math.max(9, Math.min(size.width - 9, targetCenter - left)) + 'px');
  }

  function schedule(target, delay) {
    if (target === anchor) return;
    hide();
    if (!target?.dataset.tooltip || target.closest('[inert], #island[data-state="dock-menu"] #dock')) return;
    anchor = target;
    timer = setTimeout(() => {
      if (!anchor?.isConnected || anchor.closest('[inert]')) { hide(); return; }
      const colors = getComputedStyle(island);
      for (const key of ['--bg', '--fg', '--dim', '--track']) tooltip.style.setProperty(key, colors.getPropertyValue(key));
      label.textContent = anchor.dataset.tooltip;
      detail.textContent = anchor.dataset.tooltipNote ?? '';
      if (detail.textContent && !anchor.hasAttribute('aria-describedby')) anchor.setAttribute('aria-describedby', 'tooltip-detail');
      tooltip.hidden = false;
      place();
    }, delay);
  }

  island.addEventListener('pointerover', event => {
    if (event.pointerType !== 'touch') schedule(event.target.closest('[data-tooltip]'), 240);
  });
  island.addEventListener('pointerout', event => {
    if (anchor && !anchor.contains(event.relatedTarget)) hide();
  });
  island.addEventListener('pointerdown', () => { keyboardMode = false; hide(); });
  island.addEventListener('focusin', event => {
    if (keyboardMode) schedule(event.target.closest('[data-tooltip]'), 100);
  });
  island.addEventListener('focusout', hide);
  document.addEventListener('keydown', event => {
    keyboardMode = true;
    if (event.key === 'Escape' && !tooltip.hidden) {
      event.stopImmediatePropagation();
      hide();
    }
  }, true);
  window.addEventListener('blur', hide);
  window.addEventListener('resize', place);
  island.addEventListener('scroll', hide, true);
  new ResizeObserver(place).observe(island);
  const observer = new MutationObserver(() => {
    if (anchor && (anchor.closest('[inert]') || !anchor.isConnected)) hide();
  });
  for (const layer of island.querySelectorAll('.layer')) observer.observe(layer, { attributes: true, attributeFilter: ['inert'] });
  observer.observe(island.querySelector('#dock'), { childList: true });
})();
