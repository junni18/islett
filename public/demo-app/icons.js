// Icon packs. Paths use a 24x24 viewBox. A theme (or config.iconOverrides) can replace
// any single icon with its own inner SVG markup, e.g. { "play": "<path d='...'/>" }.
(function () {
  const outline = {
    style: { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    paths: {
      play: '<path d="M7 5l12 7-12 7z"/>',
      pause: '<path d="M8 5v14M16 5v14"/>',
      next: '<path d="M6 5l10 7-10 7zM19 5v14"/>',
      prev: '<path d="M18 5L8 12l10 7zM5 5v14"/>',
      volume: '<path d="M4 9v6h4l5 4V5L8 9zM17 9c1.5 1.5 1.5 4.5 0 6"/>',
      wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>'
    }
  };
  const filled = {
    style: { fill: 'currentColor', stroke: 'none' },
    paths: {
      play: '<path d="M7 5l12 7-12 7z"/>',
      pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>',
      next: '<path d="M5 5l10 7-10 7zM17 5h2v14h-2z"/>',
      prev: '<path d="M19 5L9 12l10 7zM5 5h2v14H5z"/>'
    }
  };
  const packs = { outline, filled };

  window.IconPacks = packs;
  window.Icons = {
    // Returns an <svg> string. Falls back to the outline pack for icons a pack doesn't define.
    svg(name, packName, overrides) {
      let pack = packs[packName] || outline;
      const custom = overrides && overrides[name];
      if (!custom && !pack.paths[name]) pack = outline;
      const inner = custom || pack.paths[name] || '';
      const attrs = Object.entries(pack.style).map(([k, v]) => k + '="' + v + '"').join(' ');
      return '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" ' + attrs + '>' + inner + '</svg>';
    }
  };
})();
