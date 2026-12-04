let themeRevision = 0;

async function loadTheme() {
  const revision = ++themeRevision;
  const [config, themes] = await Promise.all([Platform.config(), Platform.userThemes()]);
  if (revision !== themeRevision) return;
  const theme = themes.find(item => item.name === config.theme);
  const base = theme?.extends ?? config.theme;
  document.body.dataset.itheme = ['light', 'neon'].includes(base) ? base : 'dark';
  for (const key of ['--bg', '--fg', '--dim', '--surface', '--track', '--accent']) {
    const value = theme?.vars?.[key];
    if (value) document.body.style.setProperty(key, value);
    else document.body.style.removeProperty(key);
  }
}

const iconNames = { x: 'X', pin: 'Pin', pinOff: 'PinOff' };
function icon(name, size) {
  const svg = lucide.createElement(lucide.icons[iconNames[name] ?? name]);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  return svg.outerHTML;
}

function setSwitch(button, on) {
  button.classList.toggle('on', on);
  button.setAttribute('aria-checked', String(on));
  button.disabled = false;
}

const todo = createTodoEditor({ ico: icon, setSwitch });
const header = document.querySelector('header');
const editor = document.querySelector('.sticky-editor');
let targetSize;
let sentSize;
let resizing = false;
async function resizeToFit() {
  const contentHeight = Math.ceil(header.getBoundingClientRect().height + editor.getBoundingClientRect().height + 2);
  const height = Math.max(120, Math.min(450, screen.availHeight, contentHeight));
  const pixelRatio = devicePixelRatio;
  if (targetSize?.height !== height || targetSize.pixelRatio !== pixelRatio) targetSize = { height, pixelRatio };
  if (resizing || targetSize === sentSize) return;
  resizing = true;
  try {
    while (targetSize !== sentSize) {
      const size = targetSize;
      await Platform.stickyWindow('resize', size);
      sentSize = size;
    }
  } catch { sentSize = undefined; }
  finally { resizing = false; }
}
const observer = new ResizeObserver(resizeToFit);
observer.observe(header);
observer.observe(editor);
window.addEventListener('resize', resizeToFit);

async function moveWindow(action) {
  try { await Platform.stickyWindow(action); }
  catch { todo.renderTasks('Could not change the Todo window. Try again.'); }
}

for (const element of document.querySelectorAll('[data-icon]')) {
  element.innerHTML = icon(element.dataset.icon, 16);
}
document.getElementById('hide').onclick = () => moveWindow('hide');
document.getElementById('center').onclick = () => moveWindow('center');
document.addEventListener('keydown', event => { if (event.key === 'Escape') moveWindow('hide'); });
const refreshTheme = () => loadTheme().catch(() => {});
Platform.on('config_changed', refreshTheme);
refreshTheme();
todo.open();
