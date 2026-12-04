(() => {
  const designs = [
    [/\b(?:file explorer|windows explorer|explorer\.exe)\b/i, 'folder',
      '<path fill="#fff0b3" d="M3 6h7l2 3h9v10H3z"/><path fill="#ffd270" d="M3 10h18l-2 9H3z"/>'],
    [/\b(?:google chrome|chrome(?:\.exe)?)\b/i, 'browser',
      '<path fill="#f66a5a" d="M12 3a9 9 0 0 1 7.8 4.5H12l-3.9 6.8L4.2 7.5A9 9 0 0 1 12 3Z"/><path fill="#ffd16b" d="M19.8 7.5a9 9 0 0 1-7.8 13.5l3.9-6.7L12 7.5z"/><path fill="#69d494" d="M12 21A9 9 0 0 1 4.2 7.5l3.9 6.8h7.8z"/><circle cx="12" cy="12" r="4" fill="#77baff" stroke="#ecf9ff"/>'],
    [/\bnotepad(?:\.exe)?\b/i, 'notes',
      '<rect x="5" y="5" width="14" height="16" rx="2" fill="#e9f2ff"/><path d="M8 3v4m4-4v4m4-4v4M8 11h8m-8 4h8m-8 4h5" fill="none" stroke="#3b67b0" stroke-width="1.6" stroke-linecap="round"/>'],
    [/\b(?:microsoft edge|msedge\.exe)\b/i, 'edge',
      '<path d="M20 13c-3-2-7-2-10 0-2 2-1 5 2 6 3 1 6 0 8-2-2 4-7 6-11 4C2 18 1 10 6 6c5-5 14-2 14 3-4-2-9-1-11 2 4-2 8-2 11 0Z" fill="#81efd1"/>'],
    [/\b(?:visual studio code|code\.exe|vs code)\b/i, 'code',
      '<path d="m9 6-6 6 6 6m6-12 6 6-6 6m-2-14-2 16" fill="none" stroke="#b9ebff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
    [/\b(?:windows terminal|terminal|powershell|command prompt|cmd\.exe|wt\.exe)\b/i, 'terminal',
      '<rect x="3" y="5" width="18" height="14" rx="3" fill="#141626" stroke="#b7c1ec"/><path d="m7 9 3 3-3 3m5 0h5" fill="none" stroke="#c4fae9" stroke-width="1.5" stroke-linecap="round"/>'],
    [/\b(?:calculator|calc\.exe)\b/i, 'calc',
      '<rect x="6" y="3" width="12" height="18" rx="2" fill="#eee8ff"/><path d="M9 7h6M9 11h1m4 0h1m-6 3h1m4 0h1m-6 3h1m4 0h1" stroke="#554181" stroke-width="1.5" stroke-linecap="round"/>'],
    [/\b(?:spotify|spotify\.exe)\b/i, 'music',
      '<circle cx="12" cy="12" r="9" fill="#8ff7b9"/><path d="M6.5 9c4-1 8-.4 11 1.2M7.5 12c3-.7 6-.3 8.6 1M8.5 15c2-.4 4-.1 6 .8" fill="none" stroke="#19462f" stroke-width="1.5" stroke-linecap="round"/>'],
    [/\b(?:discord|discord\.exe)\b/i, 'chat',
      '<path d="M5 7c4-2 10-2 14 0l2 9c-6 3-12 3-18 0z" fill="#e8eaff"/><circle cx="9" cy="12" r="1.5" fill="#5555aa"/><circle cx="15" cy="12" r="1.5" fill="#5555aa"/>']
  ];

  window.dockArtwork = (name, path = '') => {
    const filename = path.split(/[\\/]/).pop();
    const design = designs.find(([pattern]) => pattern.test(name) || pattern.test(filename));
    if (!design) return null;
    const [, key, glyph] = design;
    return { svg: `<svg viewBox="0 0 24 24" aria-hidden="true">${glyph}</svg>`, key };
  };
})();

