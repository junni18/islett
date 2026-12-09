const header = document.querySelector('.top');
const sections = Array.from(header.querySelectorAll('nav a[href^="#"]'), link => ({
  link,
  section: document.getElementById(link.hash.slice(1))
})).filter(({ section }) => section);
const root = document.documentElement;
let offset;
let active;

function updateCurrentSection() {
  const atBottom = root.scrollTop > 0 && root.scrollHeight - root.scrollTop - root.clientHeight <= 2;
  const current = atBottom
    ? sections.at(-1)
    : sections.findLast(({ section }) => section.getBoundingClientRect().top <= offset + 2);
  if (current === active) return;
  active?.link.removeAttribute('aria-current');
  current?.link.setAttribute('aria-current', 'location');
  active = current;
}

function measureHeader() {
  offset = Math.ceil(header.getBoundingClientRect().height) + 8;
  root.style.setProperty('--site-scroll-offset', `${offset}px`);
  updateCurrentSection();
}

measureHeader();
new ResizeObserver(measureHeader).observe(header);
window.addEventListener('scroll', updateCurrentSection, { passive: true });
window.addEventListener('hashchange', updateCurrentSection);
window.addEventListener('pageshow', updateCurrentSection);

const demoLink = document.querySelector('.demo-cta');
const demoFrame = document.querySelector('.real-demo');

function openDemoDock() {
  const dock = demoFrame.contentDocument?.querySelector('[data-demo-panel="dock"]');
  if (dock?.getAttribute('aria-pressed') === 'false') dock.click();
}

demoLink?.addEventListener('click', event => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const frameDocument = demoFrame?.contentDocument;
  if (frameDocument?.readyState === 'complete' && frameDocument.URL !== 'about:blank') {
    openDemoDock();
  } else {
    demoFrame?.addEventListener('load', () => {
      if (window.location.hash === demoLink.hash) openDemoDock();
    }, { once: true });
  }
});
