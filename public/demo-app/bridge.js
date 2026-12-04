(() => {
  const electron = window.nativeBridge;
  const tauri = window.__TAURI__;
  const preview = !electron && !tauri;
  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  };
  const write = (key, value) => {
    localStorage.setItem(key, JSON.stringify(value));
    return value;
  };
  const previewEvents = new EventTarget();
  const previewKeys = { tasks_changed: 'island-tasks', sticky_changed: 'island-sticky' };
  const publish = (event, value) => {
    write(previewKeys[event], value);
    previewEvents.dispatchEvent(new CustomEvent(event, { detail: value }));
    return value;
  };
  let stickyPopup;
  const mock = {
    config_get: () => ({ theme: 'dark', offsetY: 14, ...read('island-config', {}) }),
    config_set: patch => write('island-config', { ...mock.config_get(), ...patch }),
    themes_user: () => [],
    usage_get: () => ({ cpu: 0.42, memoryMiB: 118, memoryKind: 'private', processes: 3 }),
    events_get: () => read('island-events', {}),
    events_set: data => write('island-events', data),
    notes_get: () => read('island-notes', []),
    notes_set: notes => write('island-notes', notes),
    tasks_get: () => read('island-tasks', []),
    tasks_update: ({ id, action, text, value }) => {
      const tasks = mock.tasks_get();
      if (action === 'add' && tasks.length >= 200) throw new Error('Too many tasks');
      if (action === 'add') return publish('tasks_changed', [{ id, text, done: false, pinned: false }, ...tasks]);
      if (action === 'delete') return publish('tasks_changed', tasks.filter(task => task.id !== id));
      return publish('tasks_changed', tasks.map(task => task.id === id ? { ...task, [action]: value } : task));
    },
    sticky_get: () => ({ enabled: read('island-sticky', {}).enabled === true }),
    sticky_set: ({ enabled }) => publish('sticky_changed', { enabled }),
    sticky_window: ({ action, height }) => {
      if (action === 'hide') {
        if (location.pathname.endsWith('/sticky.html')) window.close();
        else stickyPopup?.close();
      }
      if (action === 'show') {
        stickyPopup = window.open('sticky.html', 'islet-sticky', 'popup,width=360,height=380');
        if (!stickyPopup) throw new Error('Allow pop-ups to open Sticky Notes');
        stickyPopup.focus();
      }
      if (action === 'center') window.moveTo((screen.availWidth - outerWidth) / 2, (screen.availHeight - outerHeight) / 2);
      if (action === 'resize') window.resizeBy(0, height - innerHeight);
    },
    timer_get: () => read('island-timer', { deadline: 0, seconds: 300 }),
    timer_set: request => {
      const current = mock.timer_get();
      if (request === 'pause' && current.deadline > Date.now()) {
        return write('island-timer', { ...current, pausedMs: current.deadline - Date.now(), deadline: 0 });
      }
      if (request === 'resume' && current.pausedMs) {
        return write('island-timer', { ...current, deadline: Date.now() + current.pausedMs, pausedMs: 0 });
      }
      if (request === 'pause' || request === 'resume') return current;
      const minutes = request === true ? 5 : request;
      return write('island-timer', minutes
        ? { deadline: Date.now() + minutes * 60_000, seconds: minutes * 60 }
        : { deadline: 0, seconds: current.seconds });
    },
    context_get: () => 'desktop'
  };
  const invoke = async (command, arg = null) => {
    if (electron) return electron.invoke(command, arg);
    if (tauri) return tauri.core.invoke(command, { arg });
    return mock[command]?.(arg);
  };
  const send = (command, value) => {
    if (electron) electron.send(command, value);
    else if (tauri) invoke(command, value).catch(console.error);
  };
  window.Platform = {
    preview,
    config: () => invoke('config_get'),
    saveConfig: patch => invoke('config_set', patch),
    userThemes: () => invoke('themes_user'),
    apps: () => invoke('apps_list'),
    license: () => invoke('license_status'),
    activate: key => invoke('license_activate', key),
    buyLicense: () => invoke('license_buy'),
    quit: () => invoke('app_quit'),
    copyDevice: () => invoke('license_copy_device'),
    connectionSettings: device => invoke('windows_connection_settings', device),
    bluetoothDevices: discover => invoke('bluetooth_devices', discover),
    pairBluetooth: id => invoke('bluetooth_pair', id),
    dock: () => invoke('dock_list'),
    editDock: (path, action) => invoke('dock_edit', { path, action }),
    openWeb: (mode, text) => invoke('web_open', { mode, text }),
    hasGroq: () => invoke('groq_status'),
    saveGroq: key => invoke('groq_key', key),
    askGroq: prompt => invoke('groq_ask', prompt),
    resetGroq: () => invoke('groq_reset'),
    usage: () => invoke('usage_get'),
    radio: (device, on) => invoke(device === 'wifi' ? 'wifi_radio' + (on === undefined ? '' : '_toggle') : 'bluetooth_' + (on === undefined ? 'state' : 'toggle'), on),
    searchApps: () => invoke('apps_search'),
    launch: path => invoke('apps_launch', path),
    getEvents: () => invoke('events_get'),
    setEvents: events => invoke('events_set', events),
    getNotes: () => invoke('notes_get'),
    saveNotes: notes => invoke('notes_set', notes),
    getTasks: () => invoke('tasks_get'),
    updateTask: change => invoke('tasks_update', change),
    getSticky: () => invoke('sticky_get'),
    setSticky: patch => invoke('sticky_set', patch),
    stickyWindow: (action, size) => invoke('sticky_window', { action, ...size }),
    getTimer: () => invoke('timer_get'),
    setTimer: request => invoke('timer_set', request),
    getContext: () => invoke('context_get'),
    volume: (command, arg) => invoke('volume_' + command, arg),
    wifi: (command, arg) => invoke('wifi_' + command, arg),
    getMedia: () => invoke('media_get'),
    media: command => invoke('media_control', command),
    interactive: on => send('window_interactive', on),
    dockOpen: (open, focus = true) => send('dock_open', focus ? open : { open, focus }),
    on(event, callback) {
      if (electron) electron.on(event, callback);
      else if (tauri) tauri.event.listen(event, e => callback(e.payload)).catch(console.error);
      else if (previewKeys[event]) {
        previewEvents.addEventListener(event, e => callback(e.detail));
        window.addEventListener('storage', e => {
          if (e.key === previewKeys[event]) callback(read(e.key, event === 'tasks_changed' ? [] : mock.sticky_get()));
        });
      }
    }
  };
})();
