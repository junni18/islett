
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const island=$('#island');
const DIM={calendar:[310,340,24],search:[360,52,24],idle:[176,34,17],timer:[168,32,16],media:[244,38,19],'media-x':[340,168,24],notif:[326,64,24],dock:[300,58,24],notes:[360,239,24],focus:[320,252,24],wifi:[320,254,26],volume:[350,56,28],settings:[344,348,24],'dock-menu':[344,185,24],'groq-settings':[344,155,24],answer:[390,120,24],'wifi-join':[344,164,24],bluetooth:[344,225,24],license:[344,155,24],usage:[344,122,24],preferences:[360,340,24]};
const TRACKS=[{t:'Midnight Drive',a:'Neon Harbor',len:221,c:'#5e5ce6'},{t:'Paper Lanterns',a:'Aoi',len:198,c:'#ff375f'},{t:'Low Tide',a:'Fern & Co',len:245,c:'#0a84ff'}];
const NOTES=[['Ana Reyes','Are we still on for 3 PM?'],['Build server','Deploy finished successfully'],['Calendar','Design review starts in 10 min']];
const NETS=[{name:'Home-5G',s:4,sec:1},{name:'Studio-Guest',s:2,sec:1},{name:'Cafe Open',s:1,sec:0}];
const APPS=Platform.preview?[['Files','#ff9f0a','files',1],['Browser','#0a84ff','globe',1],['Code','#5e5ce6','code',1],['Terminal','#2c2c30','term',0],['Music','#ff375f','music',0],['Settings','#636366','gear',0]]:[];
let dockLoading = !Platform.preview;
const LU={prev:'SkipBack',next:'SkipForward',play:'Play',pause:'Pause',volume:'Volume2',mute:'VolumeX',chat:'MessageSquare',bluetooth:'Bluetooth',check:'Check',files:'Folder',globe:'Globe',code:'Code',term:'Terminal',music:'Music',gear:'Settings',grid:'LayoutGrid',search:'Search',chevL:'ChevronLeft',chevR:'ChevronRight',chevUp:'ChevronUp',x:'X',alarm:'AlarmClock',cal:'CalendarDays',plus:'Plus',minus:'Minus',lock:'Lock',bell:'Bell',timer:'Timer',notes:'NotebookPen',wifi:'Wifi',pin:'Pin',image:'Image',reset:'RotateCcw'};
const FILL=new Set(['prev','next','play','pause']);
function ico(name, size = 20) {
  const custom = typeof themeIcons[name] === 'string';
  const pack = window.IconPacks[iconPack];
  if (custom || pack?.paths[name]) {
    return window.Icons.svg(name, iconPack, themeIcons)
      .replace('width="24" height="24"', `width="${size}" height="${size}"`);
  }
  const svg = window.lucide.icons[LU[name]];
  if (!svg) return '';
  const children = svg[2].map(([tag, attrs]) => {
    const attributes = Object.entries(attrs).filter(([key]) => key !== 'key')
      .map(([key, value]) => `${key}="${value}"`).join(' ');
    return `<${tag} ${attributes}/>`;
  }).join('');
  const fill = FILL.has(name) ? 'currentColor' : 'none';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="${fill}" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${children}</svg>`;
}


let audioReady = Platform.preview, media = null, wifiError = '', wifiBusy = false;
let ctx='desktop',state='idle',playing=false,track=0,pos=0,timerOn=false,timerTotal=300,timerLeft=300,vol=64,muted=false,wifiOn=true,net='Home-5G',wstatus='Connected · secured',noteI=0,tt;
const fmt=s=>{s=Math.max(0,Math.floor(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};

const NOTCH=[176,34,'0 0 18px 18px'];
const restingStates = new Set(['idle', 'timer', 'media']);
const panels = new Set(['search', 'dock', 'settings', 'preferences', 'calendar', 'wifi', 'volume', 'media-x', 'dock-menu', 'groq-settings', 'answer', 'license', 'usage', 'wifi-join', 'bluetooth', 'notes', 'focus', 'menu']);
DIM.todo = [340, 150, 24];
panels.add('todo');
LU.todo = 'ListTodo';
LU.pinOff = 'PinOff';
let config = { offsetY: 14, theme: 'dark' };
let licenseState = { active: Platform.preview };
let licenseKnown = Platform.preview;
let groqAvailable = false;
let nativeInitialized = false;
let dockRefreshPending = false;
let activeDockItem;
let timerPaused = false;
const themeStyle = document.head.appendChild(document.createElement('style'));
let popupCloseTimer;

function set(s, { focus = true } = {}) {
  if (!Platform.preview && licenseKnown && !licenseState.active) s = 'license';
  if (s === 'settings' || s === 'volume') {
    const container = $(s === 'settings' ? '#volume-inline' : '#volume-popup');
    const controls = $('#volume-controls');
    if (controls.parentElement !== container) container.appendChild(controls);
  }
  if (['settings', 'groq-settings', 'answer', 'license', 'usage', 'wifi-join', 'bluetooth', 'notes', 'focus', 'todo'].includes(s)) {
    DIM[s][1] = document.querySelector('.layer[data-for="' + s + '"]').offsetHeight;
  }
  const changed = state !== s;
  if (changed) {
    if ((state === 'menu' || state === 'dock-menu') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clearTimeout(popupCloseTimer);
      island.dataset.popupClosing = state;
      popupCloseTimer = setTimeout(() => island.removeAttribute('data-popup-closing'), state === 'menu' ? 160 : 200);
    }
    if (state === 'dock-menu') {
      dockMenuAnchor?.removeAttribute('aria-expanded');
      if (pendingDockPins) {
        setDockPins(pendingDockPins);
        pendingDockPins = null;
      }
    }
    island.toggleAttribute('data-returning-to-rest', restingStates.has(s));
  }
  if (s !== 'media-x') mediaPanelPinned = false;
  state = s;
  const layout = s === 'menu' ? 'idle' : s === 'dock-menu' ? 'dock' : s;
  const notch = layout === 'idle' && ctx === 'app';
  const [baseWidth, height, radius] = notch ? NOTCH : DIM[layout];
  const width = baseWidth + (layout === 'idle' && island.hasAttribute('data-has-tasks') ? 32 : 0);
  Object.assign(island.style, {
    width: width + 'px', height: height + 'px', left: -width / 2 + 'px',
    borderRadius: typeof radius === 'number' ? radius + 'px' : radius,
    top: (notch ? 0 : config.offsetY ?? 14) + 'px'
  });
  island.dataset.state = s;
  const menuToggle = $('#i-menu');
  const menuOpen = s === 'menu';
  menuToggle.setAttribute('aria-expanded', String(menuOpen));
  menuToggle.setAttribute('aria-label', menuOpen ? 'Close menu' : 'Open menu');
  fit();
  island.dataset.notch = notch ? '1' : '0';
  for (const layer of $$('.layer')) {
    const active = layer.dataset.for === s || (menuOpen && layer.dataset.for === 'idle') || (s === 'dock-menu' && layer.id === 'dock');
    layer.classList.toggle('on', active);
    layer.inert = !active;
  }
  if (changed) {
    Platform.dockOpen(panels.has(s), focus);
    if (focus && panels.has(s)) {
      const preferred = { search: '#q', calendar: '.cd.sel', volume: '#vol', 'media-x': '#pp', notes: '#new-note', todo: '#todo-text', focus: '#focus-toggle', menu: '#islet-menu', 'dock-menu': '#dock-menu', license: '#license-key' }[s];
      const preferredControl = preferred && $(preferred);
      const target = (preferredControl && !preferredControl.disabled ? preferredControl : null) ||
        $('.layer.on :is(button, input):not(:disabled)');
      target?.focus({ preventScroll: true });
    }
  }
}
function rest(){clearTimeout(tt);set(playing ? 'media' : (timerOn || timerPaused) ? 'timer' : 'idle')}
function transient(s,ms){clearTimeout(tt);set(s);if(ms)tt=setTimeout(rest,ms)}
const resting=()=>restingStates.has(state);
function setCtx(c) { ctx = c; if (resting()) rest(); }

const notifications = [];
function notify(title, message, duration = 4000) {
  notifications.push({ title, message, duration });
  if (state !== 'notif') showNotification();
}
function showNotification() {
  const next = notifications.shift();
  if (!next) { rest(); return; }
  $('#n-title').textContent = next.title;
  $('#n-msg').textContent = next.message;
  clearTimeout(tt);
  set('notif');
  tt = setTimeout(showNotification, next.duration);
}
function notifyNext(){const n=NOTES[noteI++%NOTES.length];notify(n[0],n[1])}
function openMenu(focus = true) {
  clearTimeout(tt);
  clearTimeout(menuLeaveTimer);
  hoverMenu = !focus;
  set('menu', { focus });
}

function toggleDock() {
  if (state === 'dock' || state === 'dock-menu') { rest(); return; }
  dockPage = 0;
  renderDock();
  transient('dock');
  refreshDock();
}

async function refreshDock() {
  if (Platform.preview || dockLoading || !licenseState.active || dockRefreshPending || state === 'dock-menu') return;
  dockRefreshPending = true;
  const revision = configRevision;
  try {
    const items = await Platform.dock();
    if (revision !== configRevision || state === 'dock-menu') return;
    const next = items.map(toDockApp);
    const unchanged = APPS.length === next.length && APPS.every((app, index) => app.path === next[index].path &&
      app.icon === next[index].icon && app.customIcon === next[index].customIcon && app.pinned === next[index].pinned);
    APPS.splice(0, APPS.length, ...next);
    if (state !== 'dock') return;
    if (!unchanged) renderDock();
    else for (const button of $$('#dock .app[data-i]')) {
      const running = APPS[Number(button.dataset.i)][3];
      button.parentElement.querySelector('.run').style.visibility = running ? 'visible' : 'hidden';
      if (running) button.dataset.tooltipNote = 'Running';
      else delete button.dataset.tooltipNote;
    }
  } catch {} finally {
    dockRefreshPending = false;
    if (revision !== configRevision) refreshDock();
  }
}

function openWifi() {
  transient('wifi');
  if (!Platform.preview) updateWifi('state');
}
function toggleWifi() { state === 'wifi' ? rest() : openWifi(); }
let sel=0,res=[];
let appLaunchPending = false;
async function launchApp(a) {
  if (a.path) {
    if (appLaunchPending) return;
    appLaunchPending = true;
    const initialPanel = state;
    try {
      const error = await Platform.launch(a.path);
      if (error) notify('Launcher', error);
      else if (state === initialPanel) rest();
    } catch {
      notify('Launcher', 'Could not open ' + a[0]);
    } finally {
      appLaunchPending = false;
    }
    return;
  }
  if (a[0] === 'Music') { toggleMusic(); rest(); }
  else if (a[0] === 'Settings') openSettings();
  else rest();
}
let ITEMS=[...APPS.map(a=>({n:a[0],i:a[2],k:'App',run:()=>launchApp(a)})),{n:'Wi-Fi',i:'wifi',k:'Action',run:openWifi},{n:'Volume',i:'volume',k:'Action',run:showVolume},{n:'Start timer',i:'timer',k:'Action',run:()=>{rest();toggleTimer()}},{n:'Notes',i:'notes',k:'Action',run:openNotes},{n:'Focus Timer',i:'timer',k:'Action',run:openFocus},{n:'Notification',i:'bell',k:'Action',run:notifyNext}];
function normalizedSearch(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function typoDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const changes = [...a].map((letter, i) => letter === b[i] ? -1 : i).filter(i => i >= 0);
    return changes.length <= 1 || (changes.length === 2 && changes[1] === changes[0] + 1 &&
      a[changes[0]] === b[changes[1]] && a[changes[1]] === b[changes[0]]);
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  let index = 0;
  while (shorter[index] === longer[index] && index < shorter.length) index++;
  return shorter.slice(index) === longer.slice(index + 1);
}
function appRelevance(item, query) {
  const name = normalizedSearch(item.n);
  if (!query) return 0;
  if (name === query) return 100;
  if (name.startsWith(query)) return 80;
  if (name.includes(query)) return 60;
  const words = name.split(' ');
  if (query.split(' ').every(token => words.some(word => word.startsWith(token)))) return 55;
  if (query.length > 1 && words.map(word => word[0]).join('').startsWith(query)) return 50;
  return query.length >= 3 && words.some(word => typoDistance(query, word)) ? 25 : 0;
}

async function browse(mode, text) {
  try { await Platform.openWeb(mode, text); rest(); }
  catch (error) { notify('Browser', String(error.message).replace(/^.*?Error: /, '')); }
}
let lastQuestion = '';
let groqBusy = false;
let groqChatTokens = 0;
let groqChatLimit = 50000;

function renderGroqUsage() {
  $('#ai-tokens').textContent = groqChatTokens.toLocaleString() + ' / ' + groqChatLimit.toLocaleString() + ' tokens';
  if (state === 'answer') set('answer');
}
async function askGroq(query) {
  const question = query.trim();
  if (!question) return;
  if (groqBusy) { transient('answer'); return; }
  groqBusy = true;
  lastQuestion = question;
  $('#ai-query').textContent = question;
  $('#ai-answer').textContent = 'Waiting for Groq…';
  $('#ai-notice').textContent = '';
  $('#ai-send').disabled = true;
  $('#ai-reset').disabled = true;
  transient('answer');
  try {
    const result = await Platform.askGroq(question);
    $('#ai-answer').textContent = result.answer;
    $('#ai-notice').textContent = result.notice ?? '';
    groqChatTokens = result.tokens;
    groqChatLimit = result.limit;
  } catch (error) {
    $('#ai-answer').textContent = '';
    $('#ai-notice').textContent = String(error.message).replace(/^.*?Error: /, '');
  } finally {
    groqBusy = false;
    $('#ai-send').disabled = groqChatTokens >= groqChatLimit;
    $('#ai-reset').disabled = false;
    renderGroqUsage();
  }
}
$('#ai-follow-up').onsubmit = event => {
  event.preventDefault();
  const input = $('#ai-follow-up-text');
  if (groqBusy || !input.value.trim()) return;
  const question = input.value;
  input.value = '';
  askGroq(question);
};
$('#ai-reset').onclick = async () => {
  if (groqBusy) return;
  try {
    const result = await Platform.resetGroq();
    groqChatTokens = result.tokens;
    groqChatLimit = result.limit;
    lastQuestion = '';
    for (const id of ['#ai-query', '#ai-answer', '#ai-notice']) $(id).textContent = '';
    $('#ai-send').disabled = false;
    $('#ai-follow-up-text').value = '';
    $('#ai-follow-up-text').focus();
    renderGroqUsage();
  } catch (error) { $('#ai-notice').textContent = String(error.message).replace(/^.*?Error: /, ''); }
};
let renderedSearch = '';
function selectSearchResult(index) {
  sel = Math.min(Math.max(index, 0), Math.max(res.length - 1, 0));
  $$('#sres .sr').forEach((button, i) => {
    const selected = i === sel;
    button.classList.toggle('sel', selected);
    if (selected) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.querySelector('.search-result-kind').textContent = selected ? 'Enter' : res[i].k;
  });
}

function renderSearch() {
  const raw = $('#q').value.trim();
  const query = normalizedSearch(raw);
  const box = $('#sres');
  const focusedResult = box.contains(document.activeElement);
  const selected = raw === renderedSearch ? res[sel] : null;
  renderedSearch = raw;
  box.hidden = !raw;
  box.replaceChildren();
  const isLink = /^(?:https?:\/\/[^\s]+|(?:www\.)?[^\s/?#]+\.[a-z]{2,}(?:[/:?#][^\s]*)?)$/i.test(raw);
  res = raw ? ITEMS.map(item => ({ item, rank: appRelevance(item, query) }))
    .filter(entry => entry.rank).sort((a, b) => b.rank - a.rank).slice(0, 6).map(entry => entry.item) : [];
  if (raw && !Platform.preview) {
    if (isLink) res.unshift({ n: 'Open in Chrome', i: 'globe', k: 'Link', run: () => browse('link', raw) });
    else {
      res.push({ n: 'Search Google', i: 'globe', k: 'Web', run: () => browse('search', raw) });
      if (groqAvailable) res.push({ n: 'Ask Groq', i: 'chat', k: 'AI', run: () => askGroq(raw) });
    }
  }
  const previousIndex = selected ? res.findIndex(item => item.n === selected.n && item.k === selected.k) : -1;
  res.forEach((item, index) => {
    const button = box.appendChild(document.createElement('button'));
    button.type = 'button';
    button.className = 'sr';
    button.dataset.i = index;
    button.innerHTML = `<span class="sri">${ico(item.i, 16)}</span><span class="srn"></span><span class="dim search-result-kind"></span>`;
    button.querySelector('.srn').textContent = item.n;
  });
  selectSearchResult(previousIndex >= 0 ? previousIndex : sel);
  if (focusedResult && state === 'search') (box.querySelector('.sr.sel') ?? $('#q')).focus({ preventScroll: true });
  if (raw && !res.length) {
    const message = box.appendChild(document.createElement('p'));
    message.className = 'none';
    message.textContent = 'No results for “' + raw + '”';
  }
  DIM.search[1] = raw ? 67 + 40 * Math.max(1, res.length) : 52;
  if (state === 'search') set('search');
}
function openSearch() {
  $('#q').value = '';
  renderedSearch = '';
  sel = 0;
  renderSearch();
  transient('search');
  if (!Platform.preview) refreshAppIndex();
}
let events={},calY=0,calM=0,calSel='',alarmOn=false;
const saveEv=()=>Platform.setEvents(events).catch(()=>notify('Calendar','Could not save events'));
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', calendar: 'gregory' });
const dayName = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric', calendar: 'gregory' });
const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', calendar: 'gregory' });
const clockFormats = {
  12: new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }),
  24: new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
};
const formatClock = date => clockFormats[config.timeFormat ?? '12'].format(date);
const dkey=(y,m,d)=>y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
const nowKey=()=>{const n=new Date();return dkey(n.getFullYear(),n.getMonth(),n.getDate())};
const hhmm=d=>String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
let calendarMonthKey = '';
let calendarCells = new Map();
let calendarSelection = null;
let agendaDay = '';
let agendaEvents = [];

function calendarGrid(today) {
  const monthKey = calY + '-' + calM;
  if (calendarMonthKey === monthKey) return;
  calendarMonthKey = monthKey;
  calendarCells = new Map();
  calendarSelection = null;
  const month = new Date(calY, calM, 1);
  $('#calTitle').textContent = monthName.format(month);
  $('#calYear').textContent = calY;
  const firstWeekday = month.getDay();
  const daysInMonth = new Date(calY, calM + 1, 0).getDate();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < cellCount; index++) {
    const date = new Date(calY, calM, index - firstWeekday + 1);
    const key = dkey(date.getFullYear(), date.getMonth(), date.getDate());
    const button = fragment.appendChild(document.createElement('button'));
    button.className = 'cd';
    button.dataset.k = key;
    button.textContent = date.getDate();
    button.classList.toggle('outside', date.getMonth() !== calM);
    button.tabIndex = -1;
    button.setAttribute('aria-pressed', 'false');
    calendarCells.set(key, { button, label: dateLabel.format(date), count: -1, isToday: key !== today });
  }
  $('#calGrid').replaceChildren(fragment);
}

function selectGridCell() {
  const selected = calendarCells.get(calSel)?.button;
  if (calendarSelection === selected) return;
  if (calendarSelection) {
    calendarSelection.classList.remove('sel');
    calendarSelection.tabIndex = -1;
    calendarSelection.setAttribute('aria-pressed', 'false');
  }
  calendarSelection = selected;
  if (selected) {
    selected.classList.add('sel');
    selected.tabIndex = 0;
    selected.setAttribute('aria-pressed', 'true');
  }
}

function renderCal(){
 const today = nowKey();
 const grid = $('#calGrid');
 const restoreDateFocus = grid.contains(document.activeElement);
 calendarGrid(today);
 selectGridCell();
 for (const [key, cell] of calendarCells) {
   const count = events[key]?.length ?? 0;
   const isToday = key === today;
   if (cell.count === count && cell.isToday === isToday) continue;
   cell.count = count;
   cell.isToday = isToday;
   const button = cell.button;
   button.classList.toggle('today', isToday);
   if (isToday) button.setAttribute('aria-current', 'date');
   else button.removeAttribute('aria-current');
   button.setAttribute('aria-label', cell.label + (count ? ', ' + count + (count === 1 ? ' event' : ' events') : ''));
   button.querySelector('.event-dots')?.remove();
   button.classList.toggle('has-events', Boolean(count) && !isToday);
   if (count && !isToday) {
     const dots = button.appendChild(document.createElement('span'));
     dots.className = 'event-dots';
     dots.setAttribute('aria-hidden', 'true');
     for (let index = 0; index < Math.min(count, 3); index++) dots.appendChild(document.createElement('i'));
   }
 }
 const list = events[calSel] || [];
 const agendaChanged = agendaDay !== calSel || agendaEvents.length !== list.length ||
   list.some((event, index) => event !== agendaEvents[index]);
 if (agendaChanged) {
   agendaDay = calSel;
   agendaEvents = [...list];
   renderAgenda(list);
 }
 const panelHeight = $('.calendar').offsetHeight;
 if (DIM.calendar[1] !== panelHeight) {
   DIM.calendar[1] = panelHeight;
   if (state === 'calendar') set('calendar');
 }
 if (restoreDateFocus && calendarSelection !== document.activeElement) calendarSelection?.focus({ preventScroll: true });
}

function renderAgenda(list) {
 const [year, selectedMonth, day] = calSel.split('-').map(Number);
 $('#calDay').textContent = dayName.format(new Date(year, selectedMonth - 1, day));
 const box = $('#calList');
 box.replaceChildren();
 $('#calCount').textContent = list.length === 1 ? '1 event' : list.length ? list.length + ' events' : 'No events';
 list.forEach(ev=>{const r=document.createElement('div');r.className='ev';
  const t=document.createElement('span');t.className='evt';
  const [hours, minutes] = ev.time.split(':').map(Number);
  t.textContent = formatClock(new Date(2000, 0, 1, hours, minutes));
  const n=document.createElement('span');n.className='evn';n.textContent=ev.t;
  r.append(t,n);
  if(ev.alarm){const a=document.createElement('span');a.className='dim';a.style.display='flex';a.innerHTML=ico('alarm',12);r.appendChild(a)}
  const x=document.createElement('button');x.className='nb';x.style.cssText='width:22px;height:22px';x.setAttribute('aria-label','Delete '+ev.t);x.innerHTML=ico('x',12);
  x.onclick=()=>{events[calSel]=events[calSel].filter(e=>e.id!==ev.id);if(!events[calSel].length)delete events[calSel];saveEv();renderCal();$('#evT').focus()};
  r.appendChild(x);box.appendChild(r)});
}
function setEventTime(date) {
  const use24 = config.timeFormat === '24';
  const hourInput = $('#evHour');
  const period = $('#evPeriod');
  if (hourInput.options.length !== (use24 ? 24 : 12)) {
    const hours = Array.from({ length: use24 ? 24 : 12 }, (_, index) => {
      const hour = use24 ? String(index).padStart(2, '0') : String(index + 1);
      return new Option(hour, hour);
    });
    hourInput.replaceChildren(...hours);
  }
  const minuteInput = $('#evMinute');
  if (!minuteInput.options.length) {
    minuteInput.replaceChildren(...Array.from({ length: 60 }, (_, index) => {
      const minute = String(index).padStart(2, '0');
      return new Option(minute, minute);
    }));
  }
  const [hour, minute] = hhmm(date).split(':');
  hourInput.value = use24 ? hour : String(Number(hour) % 12 || 12);
  minuteInput.value = minute;
  period.hidden = use24;
  period.value = Number(hour) >= 12 ? 'PM' : 'AM';
}
function openCal(){if(state==='calendar'){rest();return}const n=new Date();calY=n.getFullYear();calM=n.getMonth();calSel=nowKey();setEventTime(new Date(Date.now()+60000));renderCal();transient('calendar')}
function addEv(){const inp=$('#evT'),title=inp.value.trim();if(!title){inp.focus();return}
 const hour = Number($('#evHour').value);
 const hours = $('#evPeriod').hidden ? hour : hour % 12 + ($('#evPeriod').value === 'PM' ? 12 : 0);
 const time = String(hours).padStart(2, '0') + ':' + $('#evMinute').value;
 (events[calSel]=events[calSel]||[]).push({id:Date.now()+Math.random(),t:title,time,alarm:alarmOn,fired:false});
 events[calSel].sort((a,b)=>a.time.localeCompare(b.time));saveEv();inp.value='';renderCal();if(Platform.preview)checkAlarms()}
function checkAlarms(){const n=new Date(),hm=hhmm(n);(events[nowKey()]||[]).forEach(ev=>{if(ev.alarm&&!ev.fired&&ev.time===hm){ev.fired=true;saveEv();notify('Alarm · '+formatClock(n),ev.t,12000)}})}
function dismissVolumeLater() {
  clearTimeout(tt);
  tt = setTimeout(() => { if (state === 'volume' && document.activeElement !== $('#vol-edit')) rest(); }, 2600);
}
function showVolume() {
  transient('volume');
  if (!island.matches(':hover')) dismissVolumeLater();
}
function toggleMusic(){playing=!playing;if(resting())rest();renderMedia()}
let timerDeadline = 0;
let timerTick;
let timerPending = false;
const focusForm = $('#focus-form');
const focusMinutes = $('#focus-minutes');
const focusToggle = $('#focus-toggle');
const focusStop = $('#focus-stop');
const focusRemaining = $('#focus-remaining');
const focusDuration = $('#focus-duration');
const focusCaption = $('#focus-caption');
const focusProgress = $('#focus-progress');
const focusPresets = $$('[data-focus-preset]');
const focusSteps = $$('[data-focus-step]');
const focusStatus = $('#focus-status');

function openFocus() {
  focusStatus.textContent = '';
  transient('focus');
}

async function setTimer(request) {
  if (timerPending) return;
  timerPending = true;
  renderFocus();
  try {
    syncTimer(await Platform.setTimer(request));
    focusStatus.textContent = '';
  } catch {
    if (state === 'focus') focusStatus.textContent = 'Could not update the timer.';
    else notify('Timer', 'Could not update timer');
  } finally {
    timerPending = false;
    renderFocus();
  }
}

function toggleTimer() { return setTimer(!(timerOn || timerPaused)); }

function syncTimer(value) {
  timerDeadline = typeof value === 'number' ? value : value.deadline;
  timerTotal = typeof value === 'number' ? 300 : value.seconds;
  timerOn = timerDeadline > Date.now();
  timerPaused = !timerOn && value.pausedMs > 0;
  timerLeft = timerOn ? Math.ceil((timerDeadline - Date.now()) / 1000)
    : timerPaused ? Math.ceil(value.pausedMs / 1000) : timerTotal;
  if (!timerOn && !timerPaused && document.activeElement === focusStop) focusToggle.focus();
  if (resting()) rest();
  renderTimer();
  scheduleTimerTick();
}

function renderFocus() {
  const inSession = timerOn || timerPaused;
  focusForm.toggleAttribute('data-session', inSession);
  focusCaption.textContent = timerPaused ? 'Paused' : timerOn ? 'Time remaining' : 'Session length';
  focusRemaining.hidden = !inSession;
  focusRemaining.textContent = inSession ? fmt(timerLeft) : '';
  focusDuration.hidden = inSession;
  const minutes = focusMinutes.valueAsNumber;
  focusDuration.textContent = Number.isInteger(minutes) && minutes >= 1 && minutes <= 180 ? fmt(minutes * 60) : '—:—';
  focusProgress.hidden = !inSession;
  focusProgress.value = inSession ? 1 - timerLeft / timerTotal : 0;
  focusMinutes.disabled = inSession || timerPending;
  focusToggle.disabled = timerPending;
  focusStop.hidden = !inSession;
  focusStop.disabled = timerPending;
  for (const button of focusSteps) {
    const limit = Number(button.dataset.focusStep) < 0 ? minutes <= 1 : minutes >= 180;
    button.disabled = inSession || timerPending || limit;
  }
  for (const preset of focusPresets) {
    preset.disabled = inSession || timerPending;
    preset.setAttribute('aria-pressed', String(Number(preset.dataset.focusPreset) === minutes));
  }
  focusToggle.textContent = timerPaused ? 'Resume' : timerOn ? 'Pause' : 'Start focus';
  if (state === 'focus' && focusForm.closest('.layer').offsetHeight !== DIM.focus[1]) set('focus');
}

focusMinutes.oninput = renderFocus;
for (const button of focusSteps) button.onclick = () => {
  const current = Number.isFinite(focusMinutes.valueAsNumber) ? focusMinutes.valueAsNumber : 25;
  focusMinutes.value = Math.max(1, Math.min(180, Math.round(current) + Number(button.dataset.focusStep)));
  renderFocus();
};
for (const preset of focusPresets) preset.onclick = () => {
  focusMinutes.value = preset.dataset.focusPreset;
  renderFocus();
};
focusForm.onsubmit = event => {
  event.preventDefault();
  if (timerOn) setTimer('pause');
  else if (timerPaused) setTimer('resume');
  else if (focusForm.reportValidity()) setTimer(focusMinutes.valueAsNumber);
};
focusStop.onclick = () => setTimer(false);
$('.timer-pill').onclick = openFocus;
for (const button of $$('[data-back-to-menu]')) button.onclick = openMenu;

const todoCount = $('#todo-count');
const todo = createTodoEditor({ ico, setSwitch, onRender: updateTodoCount });

function updateTodoCount(tasks) {
  const remaining = tasks.filter(task => !task.done).length;
  todoCount.hidden = remaining === 0;
  todoCount.textContent = remaining > 99 ? '99+' : String(remaining);
  todoCount.setAttribute('aria-label', `Open Todo, ${remaining} unfinished ${remaining === 1 ? 'task' : 'tasks'}`);
  const grew = island.hasAttribute('data-has-tasks') !== (remaining > 0);
  island.toggleAttribute('data-has-tasks', remaining > 0);
  if (state === 'todo' || (grew && (state === 'idle' || state === 'menu'))) set(state, { focus: false });
}

function openTodo() {
  clearTimeout(tt);
  set('todo');
  todo.open();
}

$('#menu-todo').onclick = todoCount.onclick = openTodo;

const notesOverview = $('#notes-overview');
const notesList = $('#notes-list');
const notesListStatus = $('#notes-list-status');
const newNote = $('#new-note');
const notesForm = $('#notes-form');
const notesBack = $('#notes-back');
const notesText = $('#notes-text');
const notesStatus = $('#notes-status');
const notesSave = notesForm.querySelector('[type="submit"]');
const newDraft = 'draft';
const noteDrafts = new Map();
let savedNotes;
let editingNote = null;
let notesLoading = false;
let notesSaving = false;

function resizeNotes() {
  if (state === 'notes') set('notes');
}

function setNotesBack(label) {
  notesBack.setAttribute('aria-label', label);
  notesBack.dataset.tooltip = label;
}

function showNoteList() {
  editingNote = null;
  notesBack.disabled = false;
  setNotesBack('Back to menu');
  notesForm.hidden = true;
  notesOverview.hidden = false;
  newNote.disabled = !savedNotes || savedNotes.length >= 500 || notesSaving;
  newNote.hidden = false;
  const action = noteDrafts.has(newDraft) ? 'Continue draft' : 'New note';
  newNote.setAttribute('aria-label', action);
  newNote.dataset.tooltip = action;
  notesList.replaceChildren();
  for (const note of savedNotes ?? []) {
    const lines = (noteDrafts.get(note.id) ?? note.text).trim().split(/\r?\n/).filter(line => line.trim());
    const item = notesList.appendChild(document.createElement('li'));
    const row = item.appendChild(document.createElement('button'));
    row.type = 'button';
    const title = row.appendChild(document.createElement('strong'));
    title.textContent = lines[0] || 'Untitled note';
    if (lines.length > 1) {
      const preview = row.appendChild(document.createElement('span'));
      preview.textContent = lines[1];
    }
    row.onclick = () => editNote(note.id);
  }
  if (savedNotes) notesListStatus.textContent = savedNotes.length
    ? (savedNotes.length >= 500 ? '500 notes · limit reached' : '')
    : 'No saved notes yet.';
  resizeNotes();
  if (state === 'notes') newNote.focus({ preventScroll: true });
}

function editNote(id) {
  const saved = savedNotes.find(note => note.id === id);
  editingNote = id;
  notesText.value = noteDrafts.get(id) ?? saved?.text ?? '';
  notesOverview.hidden = true;
  newNote.hidden = true;
  notesForm.hidden = false;
  notesBack.disabled = false;
  setNotesBack('Back to notes');
  notesText.readOnly = false;
  updateNoteDraft();
  resizeNotes();
  notesText.focus({ preventScroll: true });
}

async function openNotes() {
  if (!savedNotes && !notesLoading) notesListStatus.textContent = 'Loading…';
  showNoteList();
  transient('notes');
  if (savedNotes || notesLoading) return;
  notesLoading = true;
  try {
    const contents = await Platform.getNotes();
    savedNotes = Array.isArray(contents) ? contents : typeof contents === 'string' && contents.trim()
      ? [{ id: 'legacy-note', text: contents }]
      : [];
    showNoteList();
  } catch {
    notesListStatus.textContent = 'Could not load notes. Reopen Notes to retry.';
    resizeNotes();
  } finally {
    notesLoading = false;
  }
}

function updateNoteDraft() {
  const saved = savedNotes.find(note => note.id === editingNote);
  const changed = saved ? notesText.value !== saved.text : Boolean(notesText.value.trim());
  if (changed) noteDrafts.set(editingNote, notesText.value);
  else noteDrafts.delete(editingNote);
  notesSave.disabled = !changed || notesSaving;
  notesStatus.textContent = changed ? 'Unsaved changes' : 'Stored on this device';
}

newNote.onclick = () => editNote(newDraft);
notesBack.onclick = () => editingNote === null ? openMenu() : showNoteList();
notesText.oninput = updateNoteDraft;
notesForm.addEventListener('keydown', event => {
  if (event.ctrlKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    notesForm.requestSubmit(notesSave);
  }
});
notesForm.onsubmit = async event => {
  event.preventDefault();
  if (notesSave.disabled || notesSaving || editingNote === null) return;
  const current = editingNote;
  const adding = current === newDraft;
  const note = { id: adding ? crypto.randomUUID() : current, text: notesText.value };
  const next = adding ? [note, ...savedNotes] : savedNotes.map(item => item.id === current ? note : item);
  notesSaving = true;
  notesSave.disabled = true;
  notesBack.disabled = true;
  notesText.readOnly = true;
  let saved = false;
  try {
    await Platform.saveNotes(next);
    savedNotes = next;
    noteDrafts.delete(current);
    saved = true;
  } catch {
    notesStatus.textContent = 'Could not save. Try again.';
  } finally {
    notesSaving = false;
    if (editingNote === current) {
      if (saved) {
        editingNote = note.id;
        notesStatus.textContent = 'Saved on this device';
      }
      notesText.readOnly = false;
      notesSave.disabled = saved;
      notesBack.disabled = false;
    } else if (state === 'notes' && editingNote === null) showNoteList();
  }
};

function nextTrack(){track=(track+1)%TRACKS.length;pos=0}
function keepVolumeOpen() { if (state !== 'settings') showVolume(); }
function adjust(delta) {
  keepVolumeOpen();
  if (audioReady) changeVolume('set', Math.max(0, Math.min(100, vol + delta)));
}

let volumeWrite = Promise.resolve();
let volumeRevision = 0;
function syncAudio(value) {
  audioReady = Boolean(value);
  if (value) ({ level: vol, muted } = value);
  renderAudio();
}
function changeVolume(command, value) {
  const revision = ++volumeRevision;
  if (command === 'set') { vol = value; muted = false; }
  else muted = value;
  renderAudio();
  if (Platform.preview) return;
  volumeWrite = volumeWrite.then(async () => {
    if (revision !== volumeRevision) return;
    try {
      const next = await Platform.volume(command, value);
      if (revision === volumeRevision) syncAudio(next);
    } catch {
      if (revision === volumeRevision) syncAudio(null);
    }
  });
}
let mediaPanelPinned = false;
let mediaCommandPending = false;
let mediaControlError = '';

function syncMedia(value, force = false) {
  if (mediaCommandPending) return;
  const previous = media;
  media = value ?? (state === 'media-x' && media ? { ...media, playing: false } : null);
  const sameDetails = previous && media && ['title', 'artist', 'duration', 'cover', 'playing']
    .every(key => previous[key] === media[key]);
  if (sameDetails && !force) {
    renderMediaPosition(media.duration ?? 0, media.position ?? 0);
    return;
  }
  playing = Boolean(media?.playing);
  if (resting()) rest();
  renderMedia();
}

async function controlMedia(action) {
  mediaPanelPinned = true;
  if (Platform.preview) {
    if (action === 'pause' || action === 'play') playing = action === 'play';
    if (action === 'next') nextTrack();
    if (action === 'prev') {
      if (pos > 3) pos = 0;
      else {
        track = (track + TRACKS.length - 1) % TRACKS.length;
        pos = 0;
      }
    }
    renderMedia();
    return;
  }
  if (mediaCommandPending) return;
  mediaCommandPending = true;
  mediaControlError = '';
  let value;
  try {
    value = await Platform.media(action);
    if (!value) throw new Error('The media session is unavailable.');
  } catch (error) {
    mediaControlError = error.message;
  } finally {
    mediaCommandPending = false;
  }
  if (value) syncMedia(value, true);
  else renderMedia();
}

let wifiToggleAvailable = true;

async function updateWifi(command, value) {
  if (wifiBusy) return;
  wifiError = '';
  wifiBusy = true;
  wstatus = command === 'connect' ? 'Connecting…' : 'Loading…';
  renderWifi();
  try {
    const result = await Platform.wifi(command, value);
    wifiOn = result.enabled;
    wifiToggleAvailable = result.canToggle ?? true;
    net = result.active ?? '';
    NETS.splice(0, NETS.length, ...result.networks);
    wstatus = NETS.find(network => network.name === net)?.sec === false ? 'Connected · open' : 'Connected · secured';
  } catch (error) {
    wifiError = String(error.message).replace(/^.*?Error: /, '');
  } finally {
    wifiBusy = false;
    renderWifi();
  }
  return !wifiError;
}

function renderWifi() {
  const toggle = $('#wsw');
  toggle.classList.toggle('on', wifiOn);
  toggle.setAttribute('aria-checked', wifiOn);
  toggle.disabled = wifiBusy || !wifiToggleAvailable;
  $('#wtile').classList.toggle('on', wifiOn);
  $('#wsub').textContent = wifiBusy ? wstatus : wifiOn ? net ? 'Connected to ' + net : 'Disconnected' : 'Off';
  const list = $('#wlist');
  list.replaceChildren();
  if (wifiError || !wifiOn || !NETS.length) {
    const empty = list.appendChild(document.createElement('p'));
    empty.className = 'off-msg';
    empty.textContent = wifiError || (wifiOn ? 'No networks found' : 'Wi-Fi is off');
    if (wifiError && !Platform.preview) {
      const retry = list.appendChild(document.createElement('button'));
      retry.className = 'chip';
      retry.textContent = 'Refresh';
      retry.onclick = () => updateWifi('state');
    }
    return;
  }
  NETS.forEach((network, index) => {
    const connected = network.name === net;
    const button = list.appendChild(document.createElement('button'));
    button.className = 'net' + (connected ? ' cur' : '');
    button.dataset.net = index;
    button.innerHTML = `<span style="width:20px;color:var(--accent)">${connected ? ico('check', 16) : ''}</span>
      <span class="n"><span></span>${connected ? '<small></small>' : ''}</span>
      ${network.sec ? ico('lock', 12) : ''}
      <span class="bars">${[5, 9, 13, 16].map((height, i) => `<i class="${i < network.s ? '' : 'off'}" style="height:${height}px"></i>`).join('')}</span>`;
    button.querySelector('.n span').textContent = network.name;
    if (connected) button.querySelector('small').textContent = wstatus;
    else if (network.saved || network.canJoin === false) {
      const info = button.querySelector('.n').appendChild(document.createElement('small'));
      info.textContent = network.saved ? 'Saved' : 'Use Windows settings';
    }
  });
}
const DOCK_PAGE_SIZE = 10;
let dockPage = 0;

function turnDockPage(direction) {
  const pages = Math.ceil(APPS.length / DOCK_PAGE_SIZE);
  if (pages < 2) return;
  dockPage = (dockPage + direction + pages) % pages;
  renderDock();
}

function renderDock() {
  if (state === 'dock-menu') return;
  const dock = $('#dock');
  const focused = dock.contains(document.activeElement) ? { ...document.activeElement.dataset } : {};
  const pages = Math.max(1, Math.ceil(APPS.length / DOCK_PAGE_SIZE));
  dockPage = Math.min(dockPage, pages - 1);
  const first = dockPage * DOCK_PAGE_SIZE;
  const apps = APPS.slice(first, first + DOCK_PAGE_SIZE);
  const runningOnLaterPages = !Platform.preview && dockPage === 0
    ? APPS.slice(first + DOCK_PAGE_SIZE).filter(app => !app.pinned && app[3]).length : 0;
  const dense = apps.length === DOCK_PAGE_SIZE;
  const gap = dense ? 4 : 6;
  const padding = dense ? 14 : 20;
  const navWidth = pages > 1 ? 46 + gap * 2 : 0;
  const width = apps.length ? padding * 2 + apps.length * 38 + (apps.length - 1) * gap + navWidth : 144;
  dock.toggleAttribute('data-dense', dense);
  dock.style.width = width + 'px';
  DIM.dock[0] = width;
  dock.setAttribute('aria-label', pages > 1 ? 'Dock apps, page ' + (dockPage + 1) + ' of ' + pages : 'Dock apps');
  dock.replaceChildren();

  function addPageButton(direction, name, icon) {
    const button = dock.appendChild(document.createElement('button'));
    button.className = 'nb dock-step';
    button.dataset.direction = direction;
    button.dataset.tooltip = name;
    button.setAttribute('aria-label', name);
    button.innerHTML = ico(icon, 15);
    if (direction === 1 && runningOnLaterPages) {
      const badge = button.appendChild(document.createElement('span'));
      badge.className = 'dock-running-count';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = runningOnLaterPages > 9 ? '9+' : runningOnLaterPages;
      const label = name + ' · ' + runningOnLaterPages + ' running unpinned';
      button.dataset.tooltipNote = runningOnLaterPages + ' running unpinned';
      button.setAttribute('aria-label', label);
    }
    button.onclick = () => turnDockPage(direction);
    if (focused.direction === String(direction)) button.focus({ preventScroll: true });
  }

  if (pages > 1) addPageButton(-1, 'Previous apps', 'chevL');
  apps.forEach((app, index) => {
    const slot = dock.appendChild(document.createElement('div'));
    slot.className = 'slot';
    const button = slot.appendChild(document.createElement('button'));
    button.className = 'app';
    button.dataset.i = first + index;
    button.dataset.tooltip = app[0];
    if (app[3]) button.dataset.tooltipNote = 'Running';
    button.setAttribute('aria-label', app[0]);
    const art = dockArtwork(app[0], app.path);
    if (app.customIcon && /^data:image\/(?:png|jpeg|svg\+xml);base64,/.test(app.customIcon)) {
      const image = document.createElement('img');
      image.src = app.customIcon;
      image.alt = '';
      image.className = 'imported-icon';
      button.appendChild(image);
    } else if (art) {
      button.classList.add('dock-art');
      button.dataset.art = art.key;
      button.innerHTML = art.svg;
    } else if (app.icon?.startsWith('data:image/png;base64,')) {
      const image = document.createElement('img');
      image.src = app.icon;
      image.alt = '';
      button.appendChild(image);
    } else {
      button.innerHTML = ico(app[2], 18);
    }
    const dot = slot.appendChild(document.createElement('span'));
    dot.className = 'run';
    dot.style.visibility = app[3] ? 'visible' : 'hidden';
    if (focused.i === button.dataset.i) button.focus({ preventScroll: true });
  });
  if (pages > 1) addPageButton(1, 'Next apps', 'chevR');
  if (!apps.length) {
    const empty = dock.appendChild(document.createElement('button'));
    empty.className = 'chip dock-empty';
    empty.textContent = dockLoading ? 'Loading pinned apps…' : 'Search apps';
    empty.disabled = dockLoading;
    empty.onclick = openSearch;
  }
  if (state === 'dock') set('dock');
}
function renderClock() {
  const time = formatClock(new Date());
  for (const clock of $$('.clock')) if (clock.textContent !== time) clock.textContent = time;
}

function renderMediaPosition(duration, position) {
  const length = Math.max(0, duration);
  const elapsed = Math.max(0, Math.min(length, position));
  $('#pos').textContent = length ? fmt(elapsed) : '—';
  $('#len').textContent = length ? fmt(length) : '—';
  $('#bar').value = length ? elapsed / length : 0;
}

function renderMedia(){
 const T = Platform.preview ? TRACKS[track] : {
   t: media?.title ?? '', a: media?.artist ?? '', len: Math.max(0, media?.duration ?? 0)
 };
 $$('.t-title').forEach(element => {
   element.textContent = T.t || 'Unknown track';
   element.title = element.textContent;
 });
 $$('.t-artist').forEach(element => { element.textContent = T.a || 'Unknown artist'; });
 const cover = media?.cover;
 for (const image of $$('.cover')) {
   if (typeof cover === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/.test(cover)) {
     if (image.getAttribute('src') !== cover) image.src = cover;
     image.hidden = false;
   } else {
     image.hidden = true;
     image.removeAttribute('src');
   }
 }
 const mediaStatus = $('#media-state');
 mediaStatus.textContent = mediaControlError ? 'Control unavailable' : playing ? 'Playing' : 'Paused';
 mediaStatus.title = mediaControlError;
 mediaStatus.dataset.error = String(Boolean(mediaControlError));
 $('.media-compact').setAttribute('aria-label', 'Open music controls, ' + (playing ? 'playing' : 'paused'));
 renderMediaPosition(T.len, Platform.preview ? pos : media?.position ?? 0);
 $('#pp').innerHTML=ico(playing?'pause':'play',20);$('#pp').setAttribute('aria-label',playing?'Pause':'Play');
 $('#prev').innerHTML=ico('prev',16);$('#nxt').innerHTML=ico('next',16);
 island.dataset.play=playing?'1':'0';
}

function renderTimer() {
 renderFocus();
 $('.timer-pill .title').textContent = timerPaused ? 'Paused' : 'Timer';
 $$('.t-time').forEach(e=>e.textContent=fmt(timerLeft));$$('.ring').forEach(e=>e.style.strokeDashoffset=56.5*(1-timerLeft/timerTotal));
}

function renderAudio() {
 const v = vol;
 for (const selector of ['#vol', '#mute', '#vol-down', '#vol-up', '#vol-edit']) $(selector).disabled = !audioReady;
 $('#vol').value = v;
 $('#vol').style.setProperty('--p', v + '%');
 const volumeInput = $('#vol-edit');
 if (document.activeElement !== volumeInput) volumeInput.value = audioReady ? v : '';
 $('#volnum').textContent = audioReady ? (muted ? 'Muted' : '') : '—';
 $('#volnum').title = audioReady ? '' : 'Windows audio is unavailable';
 $('#mute').innerHTML=ico(muted||v===0?'mute':'volume',18);
 $('#mute').setAttribute('aria-label', muted?'Unmute':'Mute');
 $('#mute').dataset.tooltip = muted ? 'Unmute' : 'Mute';

}

let clockTick;
function scheduleClock() {
  clearTimeout(clockTick);
  renderClock();
  if (Platform.preview) checkAlarms();
  clockTick = setTimeout(scheduleClock, 60000 - Date.now() % 60000);
}

function scheduleTimerTick() {
  clearTimeout(timerTick);
  if (!timerOn) return;
  const remaining = timerDeadline - Date.now();
  timerTick = setTimeout(() => {
    timerLeft = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
    if (!timerLeft) {
      timerOn = false;
      timerLeft = timerTotal;
      if (state === 'timer') rest();
      if (Platform.preview) notify('Timer', 'Time’s up');
    }
    renderTimer();
    scheduleTimerTick();
  }, Math.max(1, remaining % 1000 || 1000));
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    scheduleClock();
    scheduleTimerTick();
  }
});
if (Platform.preview) {
  setInterval(() => {
    if (!playing) return;
    if (++pos >= TRACKS[track].len) {
      nextTrack();
      renderMedia();
    } else renderMediaPosition(TRACKS[track].len, pos);
  }, 1000);
}

$('#prev').onclick = () => controlMedia('prev');
$('#nxt').onclick = () => controlMedia('next');
$('#pp').onclick = () => controlMedia(playing ? 'pause' : 'play');
$('#mute').onclick = () => { keepVolumeOpen(); changeVolume('mute', !muted); };
$('#vol').oninput = e => { keepVolumeOpen(); changeVolume('set', Number(e.target.value)); };
$('#vol-down').onclick = () => adjust(-5);
$('#vol-up').onclick = () => adjust(5);
const volumeInput = $('#vol-edit');
function commitVolumeText() {
  const raw = volumeInput.value.trim();
  if (!/^[0-9]{1,3}$/.test(raw)) { volumeInput.value = vol; return; }
  const level = Math.min(100, Number(raw));
  volumeInput.value = level;
  if (audioReady && (level !== vol || muted)) changeVolume('set', level);
}
volumeInput.onfocus = () => { clearTimeout(tt); volumeInput.select(); };
volumeInput.onblur = () => {
  if (state === 'volume' || state === 'settings') {
    commitVolumeText();
    if (state === 'volume' && !island.matches(':hover')) dismissVolumeLater();
  }
};
volumeInput.onkeydown = event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  commitVolumeText();
  $('#vol').focus({ preventScroll: true });
};
$('#wsw').onclick = () => {
  if (!Platform.preview) { updateWifi('toggle', !wifiOn); return; }
  wifiOn = !wifiOn;
  renderWifi();
};
$('#wlist').onclick = e => {
  const button = e.target.closest('.net');
  if (!button || wifiBusy) return;
  const network = NETS[Number(button.dataset.net)];
  if (!network) return;
  if (!Platform.preview) {
    if (network.canJoin === false) openWindowsConnection('wifi');
    else if (network.sec && !network.saved) openWifiJoin(network.name);
    else updateWifi('connect', { name: network.name });
    return;
  }
  net = network.name;
  wstatus = 'Connecting…';
  renderWifi();
  setTimeout(() => { wstatus = network.sec ? 'Connected · secured' : 'Connected · open'; renderWifi(); }, 900);
};
$('#dock').onclick = e => {
  const button = e.target.closest('.app');
  const app = button && APPS[Number(button.dataset.i)];
  if (state === 'dock-menu') closeDockMenu();
  if (app) launchApp(app);
};
$$('[data-t]').forEach(b => b.onclick = async () => {
  try { config = await Platform.saveConfig({ theme: b.dataset.t }); applyTheme(); }
  catch { notify('Settings', 'Could not save theme'); }
});
const dockAccentChoices = $$('input[name="dockAccent"]');
let savingDockAccent = false;
const timeFormatSetting = $('#settings-time-format');
timeFormatSetting.onchange = async () => {
  timeFormatSetting.disabled = true;
  try { config = await Platform.saveConfig({ timeFormat: timeFormatSetting.value }); }
  catch { notify('Settings', 'Could not save time format'); }
  finally {
    timeFormatSetting.value = config.timeFormat ?? '12';
    timeFormatSetting.disabled = false;
    agendaEvents = [];
    renderClock();
  }
};
for (const choice of dockAccentChoices) {
  choice.onchange = async () => {
    if (savingDockAccent) { applyDockAccent(); return; }
    savingDockAccent = true;
    island.dataset.dockAccent = choice.value;
    const status = $('#settings-status');
    status.textContent = '';
    try { config = await Platform.saveConfig({ dockAccent: choice.value }); }
    catch { status.textContent = 'Could not save dock accent.'; }
    finally {
      savingDockAccent = false;
      applyDockAccent();
      if (state === 'settings') set('settings');
    }
  };
}
$('#q').oninput = () => { renderedSearch = ''; sel = 0; renderSearch(); };
const searchPanel = $('.layer[data-for="search"]');
const searchResults = $('#sres');
function selectSearchTarget(event) {
  const button = event.target.closest('.sr');
  if (button) selectSearchResult(Number(button.dataset.i));
}
searchResults.onpointerover = selectSearchTarget;
searchResults.onfocusin = selectSearchTarget;
searchResults.onclick = event => {
  const button = event.target.closest('.sr');
  if (button) res[Number(button.dataset.i)]?.run();
};
searchPanel.onkeydown = event => {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !res.length) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    if (!event.repeat) res[sel]?.run();
    return;
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const delta = event.key === 'ArrowDown' ? 1 : -1;
  selectSearchResult((sel + delta + res.length) % res.length);
  if (event.target.closest('.sr')) searchResults.querySelector('.sr.sel')?.focus({ preventScroll: true });
};
$('#i-search').onclick=openSearch;
function changeMonth(amount) {
  const month = new Date(calY, calM + amount, 1);
  calY = month.getFullYear();
  calM = month.getMonth();
  calSel = dkey(calY, calM, 1);
  renderCal();
}
$('#calPrev').onclick = () => changeMonth(-1);
$('#calNext').onclick = () => changeMonth(1);
function selectCalendarDate(date) {
  calY = date.getFullYear();
  calM = date.getMonth();
  calSel = dkey(calY, calM, date.getDate());
  renderCal();
  $('#calGrid .sel')?.focus({ preventScroll: true });
}
$('#calGrid').onclick = event => {
  const button = event.target.closest('.cd');
  if (!button) return;
  const [year, month, day] = button.dataset.k.split('-').map(Number);
  selectCalendarDate(new Date(year, month - 1, day));
};
$('#calGrid').onkeydown = event => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
  if (!step || !event.target.matches('.cd')) return;
  event.preventDefault();
  event.stopPropagation();
  const [year, month, day] = calSel.split('-').map(Number);
  selectCalendarDate(new Date(year, month - 1, day + step));
};
$('#evAlarm').onclick=()=>{alarmOn=!alarmOn;$('#evAlarm').setAttribute('aria-pressed',alarmOn)};
$('#evAdd').onclick=addEv;
$('#calToday').onclick = () => selectCalendarDate(new Date());
$('#evT').onkeydown=e=>{if(e.key==='Enter')addEv()};
$$('.clock').forEach(c=>c.onclick=openCal);
$('#media-collapse').onclick = rest;
$('#dismiss-notification').onclick = showNotification;
$('#i-launch').onclick = toggleDock;
function closeMenu() {
  rest();
  if (state === 'idle') $('#i-menu').focus({ preventScroll: true });
}
const menuArrow = $('#i-menu');
const sideMenu = $('#islet-menu');
let hoverMenu = false;
let menuLeaveTimer;
menuArrow.onpointerenter = event => {
  clearTimeout(menuLeaveTimer);
  if (event.pointerType === 'mouse' && state === 'idle') {
    openMenu(false);
  }
};
sideMenu.onpointerenter = () => clearTimeout(menuLeaveTimer);
menuArrow.onpointerleave = sideMenu.onpointerleave = () => {
  if (!hoverMenu) return;
  clearTimeout(menuLeaveTimer);
  menuLeaveTimer = setTimeout(() => {
    if (hoverMenu && state === 'menu' && !sideMenu.contains(document.activeElement)) rest();
  }, 160);
};
menuArrow.onclick = event => {
  if (hoverMenu && state === 'menu' && event.detail > 0 && event.pointerType !== 'touch') return;
  hoverMenu = false;
  if (state === 'menu') closeMenu();
  else openMenu();
};
$('#menu-settings').onclick = openSettings;
$('#menu-notes').onclick = openNotes;
$('#menu-focus').onclick = openFocus;
$$('[data-go]').forEach(b=>b.onclick=()=>b.dataset.go==='volume'?showVolume():openWifi());

island.addEventListener('mouseenter',()=>{Platform.interactive(true);if(state==='volume')clearTimeout(tt);if(state==='media')set('media-x')});
island.addEventListener('mouseleave',()=>{Platform.interactive(false);if(state==='media-x'&&!mediaPanelPinned)rest();if(state==='volume')dismissVolumeLater()});
island.addEventListener('click', event => { if (state === 'media' && event.target.closest('.media-compact')) { mediaPanelPinned = true; set('media-x'); } });
island.addEventListener('wheel',e=>{if(['menu','notes','focus','todo','calendar','preferences','answer','settings','dock-menu','license','groq-settings','usage','wifi-join','bluetooth'].includes(state)||e.target.closest('#wlist'))return;e.preventDefault();adjust(e.deltaY<0?5:-5)},{passive:false});
document.addEventListener('click', event => {
  if (panels.has(state) && !event.composedPath().includes(island) && !event.target.closest('.controls, .preview-toolbar')) rest();
});
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 'escape') {
    if (state === 'menu') closeMenu();
    else if (state === 'dock-menu') closeDockMenu();
    else if (state === 'notif') showNotification();
    else rest();
    return;
  }
  if (['dock', 'dock-menu'].includes(state) && (key === 'contextmenu' || (e.shiftKey && key === 'f10'))) {
    const button = e.target.closest?.('.app');
    if (!Platform.preview && (button?.hasAttribute('data-i') || e.target === $('#dock'))) {
      e.preventDefault();
      openContextMenu(button);
    }
    return;
  }
  if (e.target.matches?.('input, select, textarea, [contenteditable]')) return;
  if (state === 'dock') {
    if (key === 'pageup' || key === 'pagedown') {
      e.preventDefault();
      turnDockPage(key === 'pageup' ? -1 : 1);
      if (!$('#dock').contains(document.activeElement)) $('#dock .app')?.focus();
      return;
    }
    const buttons = $$('#dock .app');
    if (/^[0-9]$/.test(key)) {
      const target = buttons[key === '0' ? 9 : Number(key) - 1];
      if (target) {
        e.preventDefault();
        target.click();
      }
    }
    if (buttons.length && ['arrowleft', 'arrowright'].includes(key)) {
      e.preventDefault();
      const index = buttons.indexOf(document.activeElement);
      const step = key === 'arrowleft' ? -1 : 1;
      const next = index < 0 ? (step > 0 ? 0 : buttons.length - 1) : (index + step + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  }
  if (state === 'media' && e.target.dataset?.for === 'media' && ['enter', ' '].includes(key)) {
    e.preventDefault();
    mediaPanelPinned = true;
    set('media-x');
  }
  if (key === 'arrowup' || key === 'arrowdown') {
    e.preventDefault();
    adjust(key === 'arrowup' ? 5 : -5);
  }
  if (!Platform.preview) return;
  if (key === '/') { e.preventDefault(); openSearch(); }
  if (key === 'c') openCal();
  if (key === 'k') toggleDock();
  if (key === 'm') toggleMusic();
  if (key === 'n') notifyNext();
  if (key === 't') toggleTimer();
  if (key === 'w') toggleWifi();
  if (key === 'v') showVolume();
  if (key === 'a') setCtx(ctx === 'app' ? 'desktop' : 'app');
});

let userThemes = [];
let appChoices = [];
const preferences = $('#preferences');
const displayModeSetting = preferences.elements.displayMode;
let savedAutostart = false;
const pinFilter = $('#pin-filter');
const pinList = $('#pin-list');
const pinLimit = DOCK_PAGE_SIZE;
let selectedPins = new Set();

function renderPinCount() {
  $('#pin-count').textContent = selectedPins.size + '/' + pinLimit;
}
function renderPinList() {
  const query = pinFilter.value.trim().toLowerCase();
  const focusedPath = pinList.contains(document.activeElement) ? document.activeElement.value : null;
  let focusedCheckbox;
  pinList.replaceChildren();
  for (const app of appChoices) {
    if (!app.name.toLowerCase().includes(query)) continue;
    const label = pinList.appendChild(document.createElement('label'));
    const checkbox = label.appendChild(document.createElement('input'));
    checkbox.type = 'checkbox';
    checkbox.value = app.path;
    if (app.path === focusedPath) focusedCheckbox = checkbox;
    checkbox.checked = selectedPins.has(app.path);
    label.appendChild(document.createElement('span')).textContent = app.name;
    checkbox.onchange = () => {
      const status = $('#preferences-status');
      if (!checkbox.checked) selectedPins.delete(app.path);
      else if (selectedPins.size < pinLimit) selectedPins.add(app.path);
      else {
        checkbox.checked = false;
        status.textContent = 'Up to ' + pinLimit + ' apps can be pinned';
        return;
      }
      status.textContent = '';
      renderPinCount();
    };
  }
  if (!pinList.children.length) pinList.appendChild(document.createElement('p')).textContent = query ? 'No matching apps' : 'No apps available';
  if (focusedPath) (focusedCheckbox ?? pinFilter).focus({ preventScroll: true });
}
pinFilter.oninput = renderPinList;
$('#advanced').hidden = Platform.preview;
let preferencesFromDock = false;
function renderDisplayOptions(displays, selected) {
  const options = [new Option('Primary display', 'primary'), new Option('Follow active window', 'active')];
  options.push(...displays.map(display => new Option(display.label + ' · ' + display.size, display.value)));
  if (!options.some(option => option.value === selected)) {
    options.push(new Option('Disconnected display', selected));
  }
  displayModeSetting.replaceChildren(...options);
  displayModeSetting.value = selected;
}

function openPreferences(fromDock = false) {
  preferencesFromDock = fromDock;
  $('#preferences-back').setAttribute('aria-label', fromDock ? 'Back to Dock' : 'Back to settings');
  const fields = preferences.elements;
  fields.launcher.value = config.hotkeys?.launcher ?? config.hotkey ?? '';
  fields.search.value = config.hotkeys?.search ?? '';
  fields.calendar.value = config.hotkeys?.calendar ?? '';
  fields.offset.value = config.offsetY;
  renderDisplayOptions(config.displays ?? [], config.displayMode ?? 'primary');
  savedAutostart = config.autostart === true;
  fields.autostart.checked = savedAutostart;
  selectedPins = new Set((config.pinned ?? []).filter(Boolean).map(app => app.path));
  pinFilter.value = '';
  renderPinCount();
  renderPinList();
  $('#preferences-status').textContent = config.hotkeyErrors?.length ? 'Unavailable: ' + config.hotkeyErrors.join(', ') : '';
  DIM.preferences[1] = $('.layer.preferences').offsetHeight;
  transient('preferences');
  if (!Platform.preview) refreshAppIndex();
  if (fromDock) pinFilter.focus({ preventScroll: true });
}
$('#advanced').onclick = () => openPreferences();
$('#preferences-back').onclick = () => {
  if (!preferencesFromDock) { openSettings(); return; }
  transient('dock');
  renderDock();
  refreshDock();
};
preferences.onsubmit = async event => {
  event.preventDefault();
  const fields = preferences.elements;
  const save = event.submitter ?? preferences.querySelector('[type="submit"]');
  if (save.disabled) return;
  save.disabled = true;
  displayModeSetting.disabled = true;
  const status = $('#preferences-status');
  status.textContent = 'Saving…';
  try {
    config = await Platform.saveConfig({
      hotkeys: { launcher: fields.launcher.value.trim(), search: fields.search.value.trim(), calendar: fields.calendar.value.trim() },
      offsetY: fields.offset.valueAsNumber, displayMode: displayModeSetting.value, pinned: [...selectedPins],
      ...(fields.autostart.checked !== savedAutostart && { autostart: fields.autostart.checked })
    });
    savedAutostart = config.autostart === true;
    fields.autostart.checked = savedAutostart;
    renderDisplayOptions(config.displays ?? [], config.displayMode ?? 'primary');
    status.textContent = config.hotkeyErrors?.length ? 'Unavailable: ' + config.hotkeyErrors.join(', ') : 'Saved';
  } catch {
    status.textContent = 'Could not save settings';
  } finally {
    save.disabled = false;
    displayModeSetting.disabled = false;
    if (state === 'preferences') {
      DIM.preferences[1] = $('.layer.preferences').offsetHeight;
      set('preferences');
    }
  }
};
let themeIcons = {};
let iconPack;
let appliedVars = [];
function applyDockAccent() {
  const accent = config.dockAccent ?? 'default';
  island.dataset.dockAccent = accent;
  for (const choice of dockAccentChoices) choice.checked = choice.value === accent;
}
function applyTheme() {
  const theme = userThemes.find(item => item.name === config.theme);
  const base = theme?.extends ?? config.theme;
  island.dataset.itheme = ['light', 'neon'].includes(base) ? base : 'dark';
  for (const key of appliedVars) island.style.removeProperty(key);
  appliedVars = Object.keys(theme?.vars ?? {}).filter(key => key.startsWith('--'));
  for (const key of appliedVars) island.style.setProperty(key, theme.vars[key]);
  themeStyle.textContent = theme?.css ?? '';
  iconPack = theme?.iconPack;
  themeIcons = { ...theme?.icons, ...config.iconOverrides };
  for (const button of $$('[data-t]')) button.setAttribute('aria-pressed', button.dataset.t === config.theme);
  for (const element of $$('[data-ico]')) element.innerHTML = ico(element.dataset.ico, Number(element.dataset.size) || 20);
  applyDockAccent();
  updateConfigSwitches();
  timeFormatSetting.value = config.timeFormat ?? '12';
  renderDock();
  renderClock();
  renderMedia();
  renderTimer();
  renderAudio();
  set(state);
}

function toDockApp(item) {
  return Object.assign([item.name, '', 'files', item.running], {
    path: item.path, icon: item.icon, customIcon: item.customIcon, pinned: item.pinned
  });
}

function setSwitch(button, on, available = true) {
  button.classList.toggle('on', Boolean(on));
  button.setAttribute('aria-checked', Boolean(on));
  button.disabled = !available;
  button.closest('.setting-row')?.classList.toggle('radio-on', Boolean(on));
}
const radioControls = { wifi: $('#settings-wifi'), bluetooth: $('#settings-bluetooth') };
async function readRadio(device, on) {
  const control = radioControls[device];
  control.disabled = true;
  try {
    const result = await Platform.radio(device, on);
    setSwitch(control, result?.enabled, result?.available);
    if (!result?.available) control.title = 'Radio unavailable';
    else control.title = '';
  } catch (error) {
    control.disabled = false;
    $('#settings-status').textContent = String(error.message).replace(/^.*?Error: /, '');
    if (state === 'settings') set('settings');
  }
}
const configSwitches = [
  [$('#settings-hide'), 'autoHide'],
  [$('#settings-running'), 'showRunning']
];
function updateConfigSwitches() {
  for (const [button, key] of configSwitches) {
    if (!button.hasAttribute('aria-busy')) setSwitch(button, config[key], !Platform.preview);
  }
}
function openSettings() {
  updateConfigSwitches();
  $('#settings-status').textContent = '';
  if (!Platform.preview) {
    readRadio('wifi');
    readRadio('bluetooth');
  } else {
    setSwitch(radioControls.wifi, wifiOn);
    setSwitch(radioControls.bluetooth, false, false);
  }
  transient('settings');
}
$('#wifi-details').onclick = openWifi;
async function openWindowsConnection(device) {
  if (Platform.preview) return;
  try { await Platform.connectionSettings(device); }
  catch (error) { notify('Windows settings', error.message); }
}
$('#wifi-windows').hidden = Platform.preview;
$('#bluetooth-devices').hidden = Platform.preview;
$('#wifi-windows').onclick = () => openWindowsConnection('wifi');
$('#bluetooth-devices').onclick = () => openBluetooth();
$('#wifi-refresh').onclick = () => { if (!Platform.preview) updateWifi('state'); };
let networkToJoin = '';
function openWifiJoin(name) {
  networkToJoin = name;
  $('#wifi-join-title').textContent = name;
  $('#wifi-password').value = '';
  $('#wifi-join-status').textContent = '';
  transient('wifi-join');
  $('#wifi-password').focus();
}
$('#wifi-join-back').onclick = () => transient('wifi');
$('#wifi-join-form').onsubmit = async event => {
  event.preventDefault();
  const button = event.submitter ?? $('#wifi-join-form button');
  if (button.disabled) return;
  button.disabled = true;
  const input = $('#wifi-password');
  const request = { name: networkToJoin, password: input.value };
  input.value = '';
  $('#wifi-join-status').textContent = 'Connecting…';
  set('wifi-join');
  try {
    const connected = await updateWifi('connect', request);
    if (state !== 'wifi-join' || request.name !== networkToJoin) return;
    if (connected) transient('wifi');
    else {
      $('#wifi-join-status').textContent = wifiError;
      set('wifi-join');
      input.focus();
    }
  } finally {
    button.disabled = false;
  }
};

let bluetoothBusy = false;
async function openBluetooth(discover = false) {
  if (bluetoothBusy) return;
  bluetoothBusy = true;
  const list = $('#bt-list');
  const status = $('#bt-status');
  const scan = $('#bt-scan');
  scan.disabled = true;
  list.replaceChildren();
  status.textContent = discover ? 'Looking for nearby devices…' : 'Loading paired devices…';
  if (state !== 'bluetooth') transient('bluetooth'); else set('bluetooth');
  try {
    const result = await Platform.bluetoothDevices(discover);
    const devices = (result?.devices ?? []).sort((a, b) => Number(b.connected) - Number(a.connected) || Number(b.paired) - Number(a.paired) || a.name.localeCompare(b.name));
    for (const device of devices) {
      const row = list.appendChild(document.createElement('div'));
      row.className = 'bt-device';
      const label = row.appendChild(document.createElement('div'));
      label.textContent = device.name;
      const badge = label.appendChild(document.createElement('small'));
      badge.textContent = device.connected ? 'Connected' : device.paired ? 'Paired' : 'Nearby';
      if (!device.connected && (device.canPair || device.paired)) {
        const action = row.appendChild(document.createElement('button'));
        action.className = 'chip';
        action.textContent = device.paired ? 'Connect in Windows' : 'Pair';
        action.onclick = async () => {
          if (device.paired) { openWindowsConnection('bluetooth'); return; }
          action.disabled = true;
          status.textContent = 'Waiting for Windows pairing…';
          set('bluetooth');
          try { await Platform.pairBluetooth(device.id); }
          catch (error) {
            status.textContent = String(error.message).replace(/^.*?Error: /, '');
            action.disabled = false;
            if (state === 'bluetooth') set('bluetooth');
            return;
          }
          if (state === 'bluetooth') openBluetooth();
        };
      }
    }
    status.textContent = !result?.enabled ? 'Bluetooth is off.' :
      devices.length ? '' : discover ? 'No nearby devices found.' : 'No paired devices found.';
  } catch (error) {
    status.textContent = String(error.message).replace(/^.*?Error: /, '');
  } finally {
    bluetoothBusy = false;
    scan.disabled = false;
    if (state === 'bluetooth') set('bluetooth');
  }
}
$('#bt-scan').onclick = () => openBluetooth(true);
$('#bt-windows').onclick = () => openWindowsConnection('bluetooth');
for (const [device, control] of Object.entries(radioControls)) {
  control.onclick = () => {
    if (Platform.preview && device === 'wifi') {
      wifiOn = !wifiOn;
      setSwitch(control, wifiOn);
      renderWifi();
    } else {
      $('#settings-status').textContent = '';
      readRadio(device, control.getAttribute('aria-checked') !== 'true');
    }
  };
}
for (const [button, key] of configSwitches) {
  button.onclick = async () => {
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    try {
      config = await Platform.saveConfig({ [key]: !config[key] });
    } catch { $('#settings-status').textContent = 'Could not save this setting.'; }
    finally {
      button.removeAttribute('aria-busy');
      updateConfigSwitches();
    }
  };
}
$$('.utility-back[aria-label="Back to settings"]:not([id])').forEach(button => button.onclick = openSettings);
let dockMenuAnchor;
let dockMenuX;
let dockEditPending = false;
function openContextMenu(button, clientX) {
  if (dockEditPending) return;
  const dock = $('#dock');
  const item = button ? APPS[Number(button.dataset.i)] : null;
  const bounds = dock.getBoundingClientRect();
  dockMenuX = clientX === undefined ? dock.offsetWidth / 2
    : (clientX - bounds.left) * dock.offsetWidth / bounds.width;
  dockMenuAnchor?.removeAttribute('aria-expanded');
  dockMenuAnchor = button;
  button?.setAttribute('aria-expanded', 'true');
  activeDockItem = item;
  $('#dock-menu').setAttribute('aria-label', item ? 'Dock app options' : 'Dock options');
  const title = item?.[0] ?? 'Dock';
  $('#dock-app-name').textContent = title;
  $('#dock-app-name').title = title;
  $('#dock-add').hidden = Boolean(item);
  for (const action of $$('[data-dock-app-action]')) action.hidden = !item;
  $('#dock-pin-label').textContent = item?.pinned ? 'Unpin app' : 'Pin app';
  $('#dock-reset').disabled = !item?.customIcon;
  $('#dock-status').textContent = '';
  positionDockMenu();
  transient('dock-menu');
  $('#dock-menu').focus({ preventScroll: true });
}
function positionDockMenu() {
  const menu = $('#dock-menu');
  const dock = $('#dock');
  const scale = Number($('.scale').style.getPropertyValue('--s')) || 1;
  const min = (8 - innerWidth / 2) / scale + dock.offsetWidth / 2;
  const max = (innerWidth / 2 - 8) / scale + dock.offsetWidth / 2 - menu.offsetWidth;
  const x = dockMenuAnchor?.isConnected ? dockMenuAnchor.parentElement.offsetLeft : dockMenuX;
  const left = Math.max(min, Math.min(max, x));
  const anchorX = x + (dockMenuAnchor?.offsetWidth ?? 0) / 2;
  menu.style.left = left + 'px';
  menu.style.setProperty('--dock-popup-origin', Math.max(0, Math.min(menu.offsetWidth, anchorX - left)) + 'px');
}
function closeDockMenu() {
  transient('dock');
  renderDock();
  const index = APPS.findIndex(item => item.path === activeDockItem?.path);
  ($(`#dock .app[data-i="${index}"]`) ?? $('#dock')).focus({ preventScroll: true });
  refreshDock();
}
$('#dock').oncontextmenu = event => {
  if (Platform.preview) return;
  const button = event.target.closest('.app');
  event.preventDefault();
  openContextMenu(button, event.clientX);
};
$('#dock-menu-back').onclick = closeDockMenu;
$('#dock-add').onclick = () => openPreferences(true);
async function editDock(action) {
  if (!activeDockItem || dockEditPending) return;
  dockEditPending = true;
  try {
    const changed = await Platform.editDock(activeDockItem.path, action);
    if (changed && state === 'dock-menu') closeDockMenu();
  } catch (error) {
    if (state === 'dock-menu') {
      $('#dock-status').textContent = String(error.message).replace(/^.*?Error: /, '');
      set('dock-menu');
    } else notify('Dock', String(error.message).replace(/^.*?Error: /, ''));
  } finally { dockEditPending = false; }
}
$('#dock-pin').onclick = () => editDock(activeDockItem?.pinned ? 'unpin' : 'pin');
$('#dock-icon').onclick = () => editDock('icon');
$('#dock-reset').onclick = () => editDock('resetIcon');
$('#manage-groq').hidden = Platform.preview;
$('#manage-license').hidden = Platform.preview;
$('#manage-groq').onclick = () => {
  $('#groq-key').value = '';
  $('#groq-status').textContent = groqAvailable ? 'A key is saved.' : 'Follow-ups include previous messages in this chat.';
  transient('groq-settings');
};
async function saveGroq(key) {
  try {
    groqAvailable = await Platform.saveGroq(key);
    groqChatTokens = 0;
    $('#ai-send').disabled = false;
    $('#groq-key').value = '';
    $('#groq-status').textContent = groqAvailable ? 'API key saved.' : 'API key removed.';
  } catch (error) { $('#groq-status').textContent = String(error.message).replace(/^.*?Error: /, ''); }
  if (state === 'groq-settings') set('groq-settings');
}
$('#groq-save').onclick = () => saveGroq($('#groq-key').value);
$('#groq-remove').onclick = () => saveGroq('');
$('#answer-back').onclick = () => {
  $('#q').value = lastQuestion;
  sel = 0;
  renderSearch();
  transient('search');
};
function openLicense() {
  $('#license-title').textContent = licenseState.trialEnded ? 'Your free trial has ended' : 'License';
  $('#license-intro').hidden = !licenseState.trialEnded;
  $('#license-back').hidden = !licenseState.active;
  $('#license-key').value = '';
  $('#license-device').value = licenseState.deviceId ?? '';
  $('#copy-device').disabled = !licenseState.deviceId;
  $('#copy-device').textContent = 'Copy';
  const until = licenseState.expires ? new Date(licenseState.expires).toLocaleString() : '';
  $('#license-status').textContent = licenseState.type === 'trial'
    ? 'Free trial · Ends ' + until
    : licenseState.active ? 'Active · ' + licenseState.holder + (until ? ' · Expires ' + until : '')
    : licenseState.trialEnded ? '' : licenseState.reason;
  transient('license');
}
$('#copy-device').onclick = async () => {
  try { await Platform.copyDevice(); $('#copy-device').textContent = 'Copied'; }
  catch { $('#license-device').select(); }
};
$('#manage-license').onclick = openLicense;
$('#license-back').onclick = openSettings;
$('#license-buy').onclick = () => Platform.buyLicense().catch(() => {
  $('#license-status').textContent = 'Open islet.lspu.site and select Buy a license.';
});
$('#license-exit').onclick = () => Platform.quit().catch(() => {
  $('#license-status').textContent = 'Could not exit Islet. Try again.';
  set('license');
});
$('#license-activate').onclick = async () => {
  const button = $('#license-activate');
  if (button.disabled) return;
  button.disabled = true;
  $('#license-status').textContent = 'Checking license…';
  try {
    licenseState = await Platform.activate($('#license-key').value);
    initializeFeatures();
    openLicense();
  } catch (error) { $('#license-status').textContent = String(error.message).replace(/^.*?Error: /, ''); set('license'); }
  finally { button.disabled = false; }
};

let usageTimer;
let usagePending = false;
function updateUsage() {
  if (state !== 'usage') { clearInterval(usageTimer); return; }
  if (usagePending) return;
  usagePending = true;
  Platform.usage().then(data => {
    if (state !== 'usage') return;
    const privateMemory = data.memoryKind === 'private';
    $('#usage-memory-label').textContent = privateMemory ? 'Private RAM' : 'Working set';
    $('#usage-cpu').textContent = data.cpu == null ? '—' : data.cpu.toFixed(2) + '%';
    $('#usage-memory').textContent = data.memoryMiB == null ? '—' : Math.round(data.memoryMiB) + ' MiB';
    $('#usage-processes').textContent = data.processes ?? '—';
    const count = data.processes + (data.processes === 1 ? ' app process' : ' app processes');
    const detail = privateMemory
      ? (data.memoryMiB == null ? 'private RAM unavailable' : 'CPU share of system')
      : 'combined working set';
    $('#usage-details').textContent = Platform.preview ? 'Sample readings · Settings → Usage shows live readings on Windows.' : count + ' · ' + detail;
  }).catch(() => {
    if (state !== 'usage') return;
    $('#usage-cpu').textContent = '—';
    $('#usage-memory').textContent = '—';
    $('#usage-processes').textContent = '—';
    $('#usage-details').textContent = 'Resource usage is unavailable.';
  }).finally(() => { usagePending = false; });
}
$('#manage-usage').onclick = () => {
  transient('usage');
  $('#usage-cpu').textContent = '—';
  $('#usage-memory').textContent = '—';
  $('#usage-processes').textContent = '—';
  $('#usage-details').textContent = Platform.preview ? 'Loading sample readings…' : 'Sampling app processes…';
  clearInterval(usageTimer);
  updateUsage();
  if (!Platform.preview) usageTimer = setInterval(updateUsage, 1000);
};
const actions = ITEMS.filter(item => item.k === 'Action' && (Platform.preview || item.n !== 'Notification'));
let pendingDockPins;
function setDockPins(pins) {
  const paths = new Set(pins.map(item => item.path));
  const existing = new Map(APPS.map(item => [item.path, item]));
  const nextPins = pins.map(pin => {
    const previous = existing.get(pin.path);
    if (!previous) return pin;
    return toDockApp({ name: pin[0], path: pin.path, running: previous[3], icon: previous.icon, customIcon: previous.customIcon, pinned: true });
  });
  const running = config.showRunning ? APPS.filter(item => !item.pinned && item[3] && !paths.has(item.path)) : [];
  APPS.splice(0, APPS.length, ...nextPins, ...running);
}
let configRevision = 0;
let indexedApps = null;

function renderAppIndex() {
  const pins = (config.pinned ?? []).filter(item => item?.name && item?.path).slice(0, pinLimit);
  const pinnedPaths = new Set(pins.map(item => item.path));
  appChoices = [...pins, ...(indexedApps ?? []).filter(item => !pinnedPaths.has(item.path))];
  ITEMS = [...appChoices.map(item => {
    const app = toDockApp(item);
    return { n: item.name, i: 'files', k: 'App', run: () => launchApp(app) };
  }), ...actions];
  if (state === 'search') renderSearch();
  if (state === 'preferences') renderPinList();
}

function refreshAppIndex() {
  Platform.searchApps().then(index => {
    if (indexedApps !== null) return;
    indexedApps = index;
    renderAppIndex();
  }).catch(() => {});
}

async function loadConfig() {
  const revision = ++configRevision;
  const [nextConfig, nextThemes] = await Promise.all([Platform.config(), Platform.userThemes()]);
  if (revision !== configRevision) return;
  config = nextConfig;
  userThemes = nextThemes;
  if (Platform.preview) {
    applyTheme();
    return;
  }

  const pinned = (config.pinned ?? []).filter(item => item?.name && item?.path).slice(0, pinLimit);
  const directPins = pinned.map(item => toDockApp({ ...item, pinned: true }));
  if (state === 'dock-menu') pendingDockPins = directPins;
  else setDockPins(directPins);
  dockLoading = false;
  applyTheme();
  renderAppIndex();
  if (state === 'dock') refreshDock();
  if (indexedApps === null) refreshAppIndex();
}

Platform.on('hotkey', action => {
  if (action === 'license') openLicense();
  else if (action === 'search') state === 'search' ? rest() : openSearch();
  else if (action === 'calendar') openCal();
  else if (action === 'settings') state === 'settings' ? rest() : openSettings();
  else toggleDock();
});
Platform.on('license_required', value => {
  licenseKnown = true;
  licenseState = value;
  openLicense();
});
Platform.on('license_restored', value => {
  licenseKnown = true;
  licenseState = value;
  initializeFeatures();
  if (state === 'license') openLicense();
});
Platform.on('blur', () => {
  if (state === 'dock-menu' && dockEditPending) return;
  if (panels.has(state) && (state !== 'license' || licenseState.active)) rest();
});
Platform.on('edge_hidden', hidden => {
  const scale = $('.scale');
  scale.toggleAttribute('data-edge-hidden', hidden);
  scale.inert = hidden;
  if (!scale.hasAttribute('data-edge-motion')) {
    // Establish the initial position before enabling transitions.
    void getComputedStyle(scale).opacity;
    scale.setAttribute('data-edge-motion', '');
  }
});
Platform.on('context_changed', setCtx);
Platform.on('app_index_changed', index => {
  indexedApps = index;
  renderAppIndex();
});
Platform.on('displays_changed', displays => {
  config.displays = displays;
  if (state === 'preferences') {
    const selected = displayModeSetting.value;
    const saved = config.displayMode ?? 'primary';
    renderDisplayOptions(displays, displays.some(display => display.value === selected) ||
      selected === 'primary' || selected === 'active' ? selected : saved);
  }
});
Platform.on('config_changed', () => loadConfig().catch(() => notify('Settings', 'Could not load configuration')));
Platform.on('notify', payload => notify(payload.title, payload.message, payload.duration));
Platform.on('timer_tick', syncTimer);

function fit() {
  const layout = state === 'menu' ? 'idle' : state === 'dock-menu' ? 'dock' : state;
  $('.scale').style.setProperty('--s', Math.min(1, innerWidth / Math.max(400, DIM[layout][0] + 16)));
  if (state === 'dock-menu') positionDockMenu();
}
window.addEventListener('resize', fit);
fit();
applyTheme();
renderWifi();
rest();
scheduleClock();
function initializeFeatures() {
  if (nativeInitialized) return;
  nativeInitialized = true;
  loadConfig().catch(() => notify('Settings', 'Could not load configuration'));
  Platform.getEvents().then(data => {
    events = data;
    if (state === 'calendar') renderCal();
    if (Platform.preview) checkAlarms();
  }).catch(() => notify('Calendar', 'Could not load events'));
  todo.loadTasks();
  Platform.getTimer().then(syncTimer).catch(() => notify('Timer', 'Could not load timer'));
  Platform.getContext().then(setCtx).catch(() => {});
  if (Platform.preview) return;
  NETS.length = 0;
  Platform.on('volume_changed', value => {
    const revision = volumeRevision;
    volumeWrite.then(() => { if (revision === volumeRevision) syncAudio(value); });
  });
  let mediaEventReceived = false;
  Platform.on('media_changed', value => {
    mediaEventReceived = true;
    syncMedia(value);
  });
  Platform.getMedia().then(value => {
    if (!mediaEventReceived) syncMedia(value);
  }).catch(() => {});
  Platform.volume('get').then(syncAudio).catch(() => syncAudio(null));
  Platform.hasGroq().then(value => { groqAvailable = Boolean(value); if (state === 'search') renderSearch(); }).catch(() => {});
  setInterval(() => {
    Platform.license().then(value => {
      const expired = licenseState.active && !value.active;
      licenseState = value;
      if (expired) openLicense();
    }).catch(() => {});
  }, 30000);
  setInterval(() => { if (state === 'dock') refreshDock(); }, 2000);
}

if (Platform.preview) initializeFeatures();
else Platform.license().then(value => {
  licenseKnown = true;
  licenseState = value;
  if (licenseState.active) initializeFeatures();
  else openLicense();
}).catch(() => {
  licenseKnown = true;
  licenseState = { active: false, reason: 'Could not read your license.' };
  openLicense();
});


