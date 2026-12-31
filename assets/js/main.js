function initNavigation() {
  const hamburger = document.querySelector('.hamburger');
  const links = document.getElementById('nav-links');
  if (!hamburger || !links) return;
  const nav = hamburger.closest('nav');
  const setExpanded = (expanded) => {
    hamburger.setAttribute('aria-expanded', String(expanded));
    links.classList.toggle('active', expanded);
  };
  hamburger.addEventListener('click', () => {
    setExpanded(hamburger.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && hamburger.getAttribute('aria-expanded') === 'true') {
      setExpanded(false);
      hamburger.focus();
    }
  });
  const closeOutside = (event) => {
    if (hamburger.getAttribute('aria-expanded') === 'true' && !nav.contains(event.target)) {
      setExpanded(false);
    }
  };
  document.addEventListener('focusin', closeOutside);
  document.addEventListener('click', closeOutside);
  links.addEventListener('click', (event) => {
    if (event.target.closest('a')) setExpanded(false);
  });
  window.matchMedia('(max-width: 349px)').addEventListener('change', () => setExpanded(false));
}

function init_theme_toggle_btn() {
  const html_element = document.documentElement;
  const theme_button = document.getElementById('theme-toggle-button');
  if (!theme_button) return;

  const theme_icon = theme_button.querySelector('use');
  const theme_label = theme_button.querySelector('.theme-toggle-label');

  function get_preferred_theme() {
    try {
      const saved_theme = localStorage.getItem('site-theme');
      if (saved_theme === 'dark' || saved_theme === 'light') {
        return saved_theme;
      }
    } catch (error) {
      // ignore storage errors
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function is_dark_theme() {
    return html_element.getAttribute('data-bs-theme') === 'dark';
  }

  function update_theme_button_status() {
    if (!theme_icon || !theme_label) return;
    if (is_dark_theme()) {
      theme_icon.setAttribute('href', '/assets/images/icons.svg#sun');
      theme_label.textContent = theme_button.dataset.lightLabel;
    } else {
      theme_icon.setAttribute('href', '/assets/images/icons.svg#moon');
      theme_label.textContent = theme_button.dataset.darkLabel;
    }
    const action = is_dark_theme() ? theme_button.dataset.lightAction : theme_button.dataset.darkAction;
    theme_button.setAttribute('aria-label', action);
    theme_button.setAttribute('title', action);
  }

  function display_theme(theme) {
    html_element.setAttribute('data-bs-theme', theme);
    update_theme_button_status();
  }

  function apply_theme(theme) {
    display_theme(theme);
    try {
      localStorage.setItem('site-theme', theme);
      sessionChoice = undefined;
    } catch (error) {
      // Keep the manual choice in this document even when storage is denied.
      sessionChoice = theme;
    }
  }

  let sessionChoice;
  if (!html_element.getAttribute('data-bs-theme')) {
    html_element.setAttribute('data-bs-theme', get_preferred_theme());
  }
  update_theme_button_status();

  theme_button.addEventListener('click', function () {
    apply_theme(is_dark_theme() ? 'light' : 'dark');
  });
  // Match other open tools and pages restored by the browser back/forward cache.
  const win = document.defaultView;
  const sync = () => display_theme(sessionChoice || get_preferred_theme());
  win?.addEventListener('storage', (event) => {
    if (event.key === 'site-theme' || event.key === null) sync();
  });
  win?.addEventListener('pageshow', (event) => { if (event.persisted) sync(); });
  win?.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', sync);
}

function focusDestination(target) {
  if (!target) return;
  if (target.tabIndex < 0) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

function initPortalLanguage() {
  const link = document.getElementById('switch-language-button');
  if (!link) return;
  const groups = Array.from(document.querySelectorAll('main .group[aria-labelledby]'));
  if (!groups.length) return;

  const base = link.href;
  const header = link.closest('header');
  const print = document.getElementById('print-assistant') || document.querySelector('.group--print details');
  const login = document.querySelector('details.login-help');
  if (print && !print.id) print.id = 'document-print-help';
  const help = { print, login };
  const choices = print?.querySelectorAll('input[type="radio"][name="print-building"], input[type="radio"][name="print-stage"]') || [];

  // Group headings come from links.yml. The additional bookmarks live in the templates.
  const translations = new Map();
  for (const key of ['shortcuts', 'print', 'dining', 'more']) {
    const group = document.querySelector(`.group--${key}`);
    const other = link.getAttribute(`data-anchor-${key}`);
    if (group && other) translations.set(group.getAttribute('aria-labelledby'), other);
  }
  for (const [zh, en = zh] of [
    ['常用链接', 'frequently-used-links'],
    ['校园精选资源', 'featured-campus-resources'],
    ['密码说明', 'login-help'],
    ['paperpick-print'], ['paperpick-featured'],
  ]) {
    if (link.lang === 'en') translations.set(zh, en);
    else translations.set(en, zh);
  }
  if (print) translations.set(print.id, print.id);

  let current;
  function remember(event) {
    const group = event.target.closest('.group');
    if (group) current = event.target.closest('details') || group;
    else if (event.target.id === 'main-content') current = null;
  }
  document.addEventListener('focusin', remember);
  document.addEventListener('click', remember);
  document.addEventListener('change', remember);

  function position() {
    const top = header.getBoundingClientRect().bottom;
    const visible = (node) => {
      const rect = node.getBoundingClientRect();
      return rect.bottom > top && rect.top < window.innerHeight;
    };
    if (current && visible(current)) return current;
    if (window.scrollY <= 0) return null;
    const openHelp = Object.values(help).find(item => item?.open && visible(item));
    if (openHelp) return openHelp;
    const distance = group => Math.abs(group.getBoundingClientRect().top - top);
    return groups.filter(visible).sort((a, b) => distance(a) - distance(b))[0];
  }

  function updateLink() {
    const url = new URL(base);
    const target = position();
    const group = target?.closest('.group');
    const id = target?.id && translations.has(target.id) && target.open !== false
      ? target.id : group?.getAttribute('aria-labelledby');
    if (translations.has(id)) url.hash = translations.get(id);
    for (const [key, item] of Object.entries(help)) {
      if (item?.open && item.id !== id) url.searchParams.append('open', key);
    }
    for (const option of choices) {
      if (option.checked && (print.open || !option.defaultChecked)) {
        url.searchParams.set(option.name, option.value);
      }
    }
    link.href = url.href;
  }
  // Keep native navigation, including opening the translated page in another tab.
  link.addEventListener('pointerdown', updateLink);
  link.addEventListener('click', updateLink);

  function restore(withOptions) {
    current = null;
    const url = new URL(window.location.href);
    let id;
    try {
      id = decodeURIComponent(url.hash.slice(1));
    } catch {
      return;
    }
    if (id === 'document-print-help' && print) id = print.id;
    const anchor = translations.has(id) && document.getElementById(id);
    if (id && !anchor) return;
    const open = withOptions ? url.searchParams.getAll('open') : [];
    for (const [key, item] of Object.entries(help)) {
      if (item && (item === anchor || open.includes(key))) item.open = true;
    }
    // Match only the two sets of native radio values. The assistant may have loaded already.
    if (withOptions) {
      for (const option of choices) {
        if (url.searchParams.get(option.name) === option.value && !option.checked) {
          option.checked = true;
          option.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }
    current = anchor;
    if (!anchor) return;
    // Let the print assistant filter its steps before measuring the final position.
    window.requestAnimationFrame(() => {
      if (window.location.hash !== url.hash) return;
      const target = anchor.querySelector('summary, h1, h2') || anchor;
      focusDestination(target);
      // On tall screens keep the building names and access conditions above the open guide.
      const section = anchor === print && anchor.closest('.group');
      const fits = section && target.getBoundingClientRect().bottom - section.getBoundingClientRect().top
        < window.innerHeight - header.getBoundingClientRect().bottom - 120;
      (fits ? section : target).scrollIntoView({ block: 'start', behavior: 'instant' });
      current = anchor;
    });
  }
  restore(true);
  window.addEventListener('hashchange', () => restore(false));
}

/* ========================================
   Scroll-to-Top Button
   ======================================== */
function initScrollToTop() {
  const btn = document.createElement('button');
  btn.className = 'scroll-top-btn';
  const label = document.documentElement.lang.startsWith('en') ? 'Back to top' : '回到顶部';
  btn.setAttribute('aria-label', label);
  btn.setAttribute('title', label);
  btn.innerHTML = '<svg class="icon" aria-hidden="true"><use href="/assets/images/icons.svg#arrow-up"></use></svg>';
  document.body.appendChild(btn);

  // 页面内容不足一屏时（无滚动空间）不显示“回到顶部”
  const canScroll = () => document.documentElement.scrollHeight > window.innerHeight + 10;

  let ticking = false;
  const update = () => {
    btn.classList.toggle('visible', canScroll() && window.scrollY > 320);
    ticking = false;
  };
  const scheduleUpdate = () => {
    if (!ticking) {
      requestAnimationFrame(update);
      ticking = true;
    }
  };
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  update();

  btn.addEventListener('click', () => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    focusDestination(document.querySelector('main'));
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' });
  });
}

function initCampusDate() {
  const today = document.querySelector('.today');
  if (!today) return;
  const format = new Intl.DateTimeFormat(document.documentElement.lang, {
    timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', weekday: 'long',
  });
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  let timer;
  function updateDate() {
    const now = new Date();
    // Shanghai is UTC+8. Recalculate from the clock after sleep or a restored tab.
    const shanghaiTime = now.getTime() + 8 * hour;
    today.dateTime = new Date(shanghaiTime).toISOString().slice(0, 10);
    today.querySelector('span').textContent = format.format(now).replace('日星期', '日 星期');
    today.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(updateDate, day - shanghaiTime % day);
  }
  updateDate();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateDate();
  });
  window.addEventListener('pageshow', updateDate);
}

document.addEventListener('DOMContentLoaded', function () {
  init_theme_toggle_btn();
  initNavigation();
  if (!document.body.classList.contains('werewolf-page')) initScrollToTop();
  initCampusDate();
  initPortalLanguage();
});
