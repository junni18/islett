(() => {
  const demo = document.querySelector('#demo');
  const island = demo.querySelector('#demo-island');
  const panel = demo.querySelector('#demo-content');
  const bar = demo.querySelector('.notch-bar');
  const launcher = bar.querySelector('.notch-toggle');
  const clock = bar.querySelector('.notch-clock');
  const close = demo.querySelector('.demo-close');
  const menuToggle = bar.querySelector('.notch-menu');
  const sideMenu = demo.querySelector('#demo-menu');
  const idleControls = [launcher, bar.querySelector('.notch-search'), clock];
  const modes = [...demo.querySelectorAll('.demo-nav button')];
  const icon = name => '<i data-lucide="' + name + '" aria-hidden="true"></i>';
  const renderIcons = () => window.lucide?.createIcons();
  const apps = [
    { name: 'Notes', icon: 'notebook-pen', feature: 'notes' },
    { name: 'Focus Timer', icon: 'timer', feature: 'focus' },
    { name: 'File Explorer', icon: 'folder', pinned: true, running: true },
    { name: 'Notepad', icon: 'notebook-text', pinned: true },
    { name: 'Calculator', icon: 'calculator', pinned: true },
    { name: 'Google Chrome', icon: 'globe', running: true },
    { name: 'Spotify', icon: 'music', running: true },
    { name: 'Terminal', icon: 'terminal' }
  ];
  const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
  const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full' });
  const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
  const clockFormat = {
    12: new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }),
    24: new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  };
  const sampleEvents = new Map([['2026-10-29', ['2:00 PM · Design review']]]);
  let activeView = 'search';
  let open = false;
  let timeFormat = '12';
  let returnFocus = launcher;
  let month = new Date(2026, 10, 1);
  let day = 29;
  let playing = false;
  let track = 0;
  const tracks = ['Island Hours', 'After Hours'];
  const noteKey = 'islet-demo-notes-v2';
  let savedNotes = [];
  try {
    const saved = localStorage.getItem(noteKey);
    const legacy = localStorage.getItem('islet-demo-note');
    const parsed = saved ? JSON.parse(saved) : legacy?.trim() ? [{ id: 'legacy', text: legacy }] : [];
    if (Array.isArray(parsed)) savedNotes = parsed.filter(note => typeof note?.text === 'string');
  } catch {}
  let focusMinutes = 25;
  let focusDeadline = 0;
  let focusPausedMs = 0;
  let focusInterval;
  let focusFinished = false;

  function updateClock() {
    const now = new Date();
    const time = clock.querySelector('time');
    time.dateTime = now.toISOString();
    time.textContent = clockFormat[timeFormat].format(now);
  }

  function status(message) {
    panel.querySelector('.demo-status').textContent = message;
  }

  function search() {
    panel.innerHTML = '<label class="demo-search">' + icon('search') +
      '<input type="search" aria-label="Search" placeholder="Search apps and actions" maxlength="160" autocomplete="off" aria-controls="demo-results"><small>Esc</small></label>' +
      '<div class="demo-results" id="demo-results"></div><p class="demo-status" role="status"></p>';
    const input = panel.querySelector('input');
    const results = panel.querySelector('.demo-results');

    function filter() {
      const query = input.value.trim().toLowerCase();
      const matches = query ? apps.filter(app => app.name.toLowerCase().includes(query)).slice(0, 3) : [];
      if (query) matches.push({ name: 'Search Google for “' + input.value.trim() + '”', icon: 'globe' });
      island.toggleAttribute('data-has-results', matches.length > 0);
      results.replaceChildren(...matches.map(app => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'demo-result';
        row.innerHTML = '<span class="result-icon">' + icon(app.icon) + '</span>';
        const label = document.createElement('span');
        label.className = 'demo-result-label';
        label.textContent = app.name;
        row.append(label);
        row.addEventListener('click', () => {
          if (app.feature) openMode(app.feature, launcher);
          else status('Selected ' + app.name);
        });
        return row;
      }));
      status('');
      renderIcons();
    }

    input.addEventListener('input', filter);
    input.addEventListener('keydown', event => {
      const rows = results.querySelectorAll('button');
      if (!rows.length) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        rows[0].click();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        rows[event.key === 'ArrowDown' ? 0 : rows.length - 1].focus();
      }
    });
    results.addEventListener('keydown', event => {
      const rows = [...results.querySelectorAll('button')];
      const index = rows.indexOf(event.target);
      if (index < 0 || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const target = rows[index + (event.key === 'ArrowDown' ? 1 : -1)] ?? input;
      target.focus();
    });
    filter();
  }

  function dock() {
    panel.innerHTML = '<div class="demo-dock"></div><p class="demo-status" role="status"></p>';
    const row = panel.querySelector('.demo-dock');
    const slots = apps.filter(app => app.pinned || app.running).map(app => {
      const slot = document.createElement('div');
      slot.className = 'dock-slot';
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', app.name);
      button.title = app.name + (app.running ? ' · Running' : '');
      button.innerHTML = window.dockArtwork?.(app.name)?.svg ?? icon(app.icon);
      button.addEventListener('click', () => {
        status((app.running ? 'Switch to ' : 'Open ') + app.name);
        island.setAttribute('data-dock-status', '');
      });
      const dot = document.createElement('span');
      dot.className = 'dock-dot';
      dot.hidden = !app.running;
      dot.setAttribute('aria-hidden', 'true');
      slot.append(button, dot);
      return slot;
    });
    row.replaceChildren(...slots);
    const tiles = [...row.querySelectorAll('button')];
    row.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      const index = tiles.indexOf(event.target);
      if (index < 0) return;
      event.preventDefault();
      const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
      tiles[(index + step + tiles.length) % tiles.length].focus();
    });
  }

  function calendar() {
    panel.innerHTML = '<div class="demo-month"><strong></strong><span class="month-controls">' +
      '<button type="button" class="demo-today">Today</button><button type="button" data-step="-1" aria-label="Previous month">' + icon('chevron-left') + '</button>' +
      '<button type="button" data-step="1" aria-label="Next month">' + icon('chevron-right') + '</button>' +
      '</span></div><div class="calendar-grid"></div><div class="demo-agenda"><time class="demo-date"></time><p class="demo-status" role="status"></p></div>' +
      '<form class="demo-event"><input name="title" aria-label="Event title" placeholder="Add an event" maxlength="80" required><button aria-label="Add event">' + icon('plus') + '</button></form>';
    panel.querySelector('strong').textContent = monthLabel.format(month);
    const grid = panel.querySelector('.calendar-grid');
    for (const name of 'SMTWTFS') grid.appendChild(document.createElement('span')).textContent = name;
    for (let index = 0; index < month.getDay(); index++) grid.appendChild(document.createElement('span'));
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const days = new Date(year, monthIndex + 1, 0).getDate();
    const selected = panel.querySelector('.demo-date');

    function selectDay(date) {
      day = date;
      const value = new Date(year, monthIndex, day);
      selected.textContent = shortDate.format(value);
      selected.dateTime = [year, String(monthIndex + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
      for (const cell of grid.querySelectorAll('button')) cell.setAttribute('aria-pressed', String(Number(cell.textContent) === day));
      const events = sampleEvents.get([year, monthIndex, day].join('-')) ?? [];
      status(events.length ? events.at(-1) + (events.length > 1 ? ' · ' + events.length + ' events' : '') : 'No events');
      for (const cell of grid.querySelectorAll('button')) {
        const count = sampleEvents.get([year, monthIndex, cell.textContent].join('-'))?.length ?? 0;
        cell.toggleAttribute('data-event', count > 0);
        cell.setAttribute('aria-label', fullDate.format(new Date(year, monthIndex, Number(cell.textContent))) + (count ? ', ' + count + (count === 1 ? ' event' : ' events') : ''));
      }
    }

    for (let date = 1; date <= days; date++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = date;
      button.setAttribute('aria-label', fullDate.format(new Date(year, monthIndex, date)));
      button.addEventListener('click', () => selectDay(date));
      grid.appendChild(button);
    }
    for (const control of panel.querySelectorAll('[data-step]')) {
      control.addEventListener('click', () => {
        month = new Date(year, monthIndex + Number(control.dataset.step), 1);
        day = 1;
        calendar();
        renderIcons();
        panel.querySelector('[data-step="' + control.dataset.step + '"]').focus();
      });
    }
    panel.querySelector('.demo-today').addEventListener('click', () => {
      const today = new Date();
      month = new Date(today.getFullYear(), today.getMonth(), 1);
      day = today.getDate();
      calendar();
      renderIcons();
      panel.querySelector('.demo-today').focus();
    });
    const editor = panel.querySelector('.demo-event');
    editor.addEventListener('submit', event => {
      event.preventDefault();
      const input = editor.elements.title;
      const title = input.value.trim();
      if (!title) return;
      const key = [year, monthIndex, day].join('-');
      sampleEvents.set(key, [...(sampleEvents.get(key) ?? []), title]);
      input.value = '';
      selectDay(day);
    });
    selectDay(day);
  }

  function player() {
    panel.innerHTML = '<div class="player-info"><span class="player-art">' + icon('music') + '</span><div><strong></strong><small>Calm Radio</small></div></div>' +
      '<progress class="player-progress" max="100" value="38" aria-label="Sample playback progress"></progress><div class="player-controls">' +
      '<button type="button" data-skip="-1" aria-label="Previous track">' + icon('skip-back') + '</button>' +
      '<button type="button" class="play" aria-label="Play">' + icon('play') + '</button>' +
      '<button type="button" data-skip="1" aria-label="Next track">' + icon('skip-forward') + '</button></div>';
    const title = panel.querySelector('strong');
    title.textContent = tracks[track];
    const play = panel.querySelector('.play');

    function updatePlayback() {
      play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      play.innerHTML = icon(playing ? 'pause' : 'play');
      renderIcons();
    }

    play.addEventListener('click', () => {
      playing = !playing;
      updatePlayback();
    });
    for (const button of panel.querySelectorAll('[data-skip]')) {
      button.addEventListener('click', () => {
        track = (track + Number(button.dataset.skip) + tracks.length) % tracks.length;
        title.textContent = tracks[track];
      });
    }
    if (playing) updatePlayback();
  }

  function toolHeader(title, options = {}) {
    const add = options.add ? '<button type="button" class="demo-note-add" aria-label="New note">' + icon('plus') + '</button>' : '';
    return '<div class="demo-tool-heading"><strong>' + title + '</strong><div class="demo-tool-actions">' + add +
      '<button type="button" class="demo-tool-back" aria-label="' + (options.editor ? 'Back to notes' : 'Back to Islet menu') + '">' +
      icon('chevron-left') + '</button></div></div>';
  }

  function notes() {
    panel.innerHTML = toolHeader('Notes', { add: true }) + '<div class="demo-note-list"></div>';
    const add = panel.querySelector('.demo-note-add');
    add.addEventListener('click', () => editNote());
    const list = panel.querySelector('.demo-note-list');
    if (!savedNotes.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No notes yet.';
      list.append(empty);
    }
    for (const note of savedNotes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = note.text.split('\n').find(line => line.trim())?.trim() || 'Untitled note';
      button.addEventListener('click', () => editNote(note));
      list.append(button);
    }
  }

  function editNote(note) {
    const original = note?.text ?? '';
    panel.innerHTML = toolHeader('Notes', { editor: true }) +
      '<form class="demo-notes"><textarea aria-label="Notes text" placeholder="Write a quick note…" maxlength="10000"></textarea>' +
      '<div class="demo-tool-footer"><span class="demo-status" role="status"></span><button type="submit">Save</button></div></form>';
    const form = panel.querySelector('form');
    const field = form.querySelector('textarea');
    const save = form.querySelector('button');
    field.value = original;
    save.disabled = true;
    field.addEventListener('input', () => {
      save.disabled = !field.value.trim() || field.value === original;
      status(save.disabled ? '' : 'Unsaved changes');
    });
    panel.querySelector('.demo-tool-back').addEventListener('click', () => openMode('notes', menuToggle));
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        const updated = { id: note?.id ?? crypto.randomUUID(), text: field.value };
        const next = [updated, ...savedNotes.filter(item => item.id !== updated.id)];
        localStorage.setItem(noteKey, JSON.stringify(next));
        savedNotes = next;
        openMode('notes', menuToggle);
      } catch {
        status('Could not save the note.');
      }
    });
    renderIcons();
    field.focus({ preventScroll: true });
  }

  function updateFocusTimer() {
    const remainingMs = focusDeadline ? Math.max(0, focusDeadline - Date.now()) : focusPausedMs;
    const seconds = Math.ceil(remainingMs / 1000);
    if (!remainingMs && focusDeadline) {
      focusDeadline = 0;
      focusFinished = true;
      clearInterval(focusInterval);
    }
    if (activeView !== 'focus') return;
    const inSession = seconds > 0;
    const clock = panel.querySelector('[role="timer"]');
    clock.hidden = !inSession;
    clock.textContent = inSession ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '';
    panel.querySelector('input').disabled = inSession;
    panel.querySelector('.demo-focus-stop').hidden = !inSession;
    panel.querySelector('[type="submit"]').textContent = focusPausedMs ? 'Resume' : inSession ? 'Pause' : 'Start focus';
    status(focusPausedMs ? 'Paused' : focusFinished ? 'Focus session complete' : '');
  }

  function focusTimer() {
    panel.innerHTML = toolHeader('Focus Timer') +
      '<form class="demo-focus"><div class="demo-focus-clock" role="timer" aria-label="Time remaining" hidden></div>' +
      '<div class="demo-tool-footer"><label>Minutes <input type="number" min="1" max="180" required></label><button type="submit">Start focus</button><button type="button" class="demo-focus-stop" hidden>Stop</button></div>' +
      '<p class="demo-status" role="status"></p></form>';
    const form = panel.querySelector('form');
    const minutes = form.querySelector('input');
    minutes.value = focusMinutes;
    form.addEventListener('submit', event => {
      event.preventDefault();
      focusFinished = false;
      if (focusDeadline) {
        clearInterval(focusInterval);
        focusPausedMs = Math.max(0, focusDeadline - Date.now());
        focusDeadline = 0;
      } else if (focusPausedMs) {
        focusDeadline = Date.now() + focusPausedMs;
        focusPausedMs = 0;
        focusInterval = setInterval(updateFocusTimer, 1000);
      } else {
        if (!form.reportValidity()) return;
        focusMinutes = minutes.valueAsNumber;
        focusDeadline = Date.now() + focusMinutes * 60_000;
        focusInterval = setInterval(updateFocusTimer, 1000);
      }
      updateFocusTimer();
    });
    form.querySelector('.demo-focus-stop').addEventListener('click', () => {
      clearInterval(focusInterval);
      focusDeadline = focusPausedMs = 0;
      updateFocusTimer();
      form.querySelector('[type="submit"]').focus();
    });
    updateFocusTimer();
  }

  function settings() {
    panel.innerHTML = toolHeader('Settings') + '<div class="demo-settings">' +
      '<label>Theme<select data-setting="theme"><option value="dark">Dark</option><option value="light">Light</option><option value="neon">Neon</option></select></label>' +
      '<label>Dock accent<select data-setting="accent"><option value="default">Theme default</option><option value="sky">Sky</option><option value="amber">Amber</option><option value="rose">Rose</option></select></label>' +
      '<label>Time format<select class="demo-time-format"><option value="12">12-hour (AM/PM)</option><option value="24">24-hour</option></select></label></div>';
    for (const field of panel.querySelectorAll('[data-setting]')) {
      field.value = demo.dataset[field.dataset.setting] ?? 'default';
      field.addEventListener('change', () => setAppearance(field.dataset.setting, field.value));
    }
    const format = panel.querySelector('.demo-time-format');
    format.value = timeFormat;
    format.addEventListener('change', () => { timeFormat = format.value; updateClock(); });
  }

  function selectMode(view) {
    activeView = view;
    island.dataset.view = view;
    island.removeAttribute('data-dock-status');
    island.removeAttribute('data-has-results');
    panel.setAttribute('aria-label', (view === 'focus' ? 'Focus Timer' : view[0].toUpperCase() + view.slice(1)) + ' preview');
    for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.view === view));
    if (view !== 'media') playing = false;
    ({ search, dock, calendar, media: player, settings, notes, focus: focusTimer })[view]();
    panel.querySelector('.demo-tool-back')?.addEventListener('click', () => { setOpen(false); setMenu(true); });
    renderIcons();
  }

  function focusPanel() {
    (panel.querySelector('textarea, input:not(:disabled)') ?? panel.querySelector('button, select') ?? close).focus({ preventScroll: true });
  }

  function setOpen(value, trigger = launcher) {
    if (open === value) return;
    const focusWasInside = island.contains(document.activeElement) || document.activeElement === close;
    open = value;
    demo.toggleAttribute('data-open', open);
    panel.inert = !open;
    bar.inert = open;
    close.hidden = !open;
    for (const button of idleControls) button.setAttribute('aria-expanded', String(open));
    if (open) {
      returnFocus = trigger;
      focusPanel();
    } else if (focusWasInside) {
      returnFocus.focus({ preventScroll: true });
    }
  }

  function openMode(view, trigger) {
    setMenu(false);
    selectMode(view);
    if (open) focusPanel();
    else setOpen(true, trigger);
  }

  function setMenu(visible) {
    if (visible === !sideMenu.hidden) return;
    const focusWasInside = sideMenu.contains(document.activeElement);
    sideMenu.hidden = !visible;
    menuToggle.setAttribute('aria-expanded', String(visible));
    menuToggle.setAttribute('aria-label', visible ? 'Close Islet menu' : 'Open Islet menu');
    if (visible) sideMenu.querySelector('button').focus({ preventScroll: true });
    else if (focusWasInside) menuToggle.focus({ preventScroll: true });
  }

  menuToggle.addEventListener('click', () => setMenu(sideMenu.hidden));
  sideMenu.addEventListener('click', event => {
    const button = event.target.closest('[data-menu-view]');
    if (button) openMode(button.dataset.menuView, menuToggle);
  });
  document.addEventListener('pointerdown', event => {
    if (!sideMenu.contains(event.target) && !menuToggle.contains(event.target)) setMenu(false);
  });
  for (const [button, view] of idleControls.map((button, index) => [button, ['dock', 'search', 'calendar'][index]])) {
    button.addEventListener('click', () => openMode(view, button));
  }
  bar.addEventListener('click', event => {
    if (!event.target.closest('button')) openMode('search', idleControls[1]);
  });
  for (const button of modes) button.addEventListener('click', () => openMode(button.dataset.view, button));
  close.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', event => {
    const shortcuts = { Space: 'dock', KeyF: 'search', KeyC: 'calendar' };
    const view = event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey && shortcuts[event.code];
    if (view) {
      event.preventDefault();
      if (event.repeat) return;
      if (open && activeView === view && view !== 'calendar') {
        setOpen(false);
      } else {
        if (!open) demo.scrollIntoView({ block: 'nearest' });
        openMode(view, view === 'search' ? idleControls[1] : view === 'calendar' ? clock : launcher);
      }
    }
    if (event.key === 'Escape' && !sideMenu.hidden) {
      event.preventDefault();
      setMenu(false);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  });

  const themeButtons = [...demo.querySelectorAll('.theme-controls button')];

  function setAppearance(type, value) {
    demo.dataset[type] = value;
    if (type === 'theme') {
      for (const button of themeButtons) button.setAttribute('aria-pressed', String(button.dataset.theme === value));
    }
    const field = panel.querySelector('[data-setting="' + type + '"]');
    if (field) field.value = value;
  }
  for (const button of themeButtons) button.addEventListener('click', () => setAppearance('theme', button.dataset.theme));

  updateClock();
  setInterval(updateClock, 30_000);
  selectMode('search');
})();
