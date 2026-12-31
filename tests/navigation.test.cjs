const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (file) => readFileSync(path.join(__dirname, '..', file), 'utf8');

test('both portals offer a direct and attributed PaperPick link between the two existing cards', () => {
  for (const file of ['index.md', 'en/index.md']) {
    const html = read(file);
    assert.deepEqual([...html.matchAll(/featured-card--([a-z]+)/g)].map(m => m[1]), ['academic', 'paperpick', 'support']);
    const card = html.match(/<a [^>]*featured-card--paperpick[^>]*>/)[0];
    const url = new URL(card.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
    assert.equal(url.origin + url.pathname, 'https://paperpick.app/');
    assert.deepEqual(Object.fromEntries(url.searchParams), {utm_source: 'pages', utm_medium: 'referral', utm_content: 'featured'});
    assert.match(card, /rel="noopener noreferrer"/);
  }
});

test('both portals show shortcuts first and include the two local PaperPick wordmarks and live offer', () => {
  for (const file of ['index.md', 'en/index.md']) {
    const html = read(file);
    const start = html.indexOf('id="paperpick-featured"');
    const shortcuts = html.indexOf('group="shortcuts"');
    assert(shortcuts >= 0 && shortcuts < start && start < html.indexOf('group="services"'));
    const card = html.slice(start, html.indexOf('</a>', start));
    assert.match(card, /class="pp-light" src="\/assets\/images\/paperpick\.svg"/);
    assert.match(card, /class="pp-dark" src="\/assets\/images\/paperpick-dark\.svg"/);
    assert.match(card, /hidden data-paperpick-offer="[^"]*\{days\}/);
  }
  for (const name of ['paperpick.svg', 'paperpick-dark.svg']) {
    assert.match(read('assets/images/' + name), /<svg\b/);
  }
});

test('the print shortcut keeps the PaperPick app icon after the printing help', () => {
  const template = read('_includes/quick-links.html');
  const help = template.indexOf('class="link-help"');
  const print = template.indexOf('id="paperpick-print"');
  assert(help >= 0 && help < print);
  assert.match(template.slice(print), /<img src="\/assets\/images\/paperpick-app\.png" alt=""/);
  const icon = readFileSync(path.join(__dirname, '..', 'assets/images/paperpick-app.png'));
  assert.equal(icon.toString('ascii', 1, 4), 'PNG');
});

test('404 puts the matching home first and only offers Back for usable same-site history', () => {
  const template = read('_layouts/404.html');
  assert.match(template, /<a id="error-home-zh" href="\/" class="error-btn primary"[^>]*>[^<]*<span>中文首页/);
  assert.match(template, /<a id="error-home-en" href="\/en\/" class="error-btn"[^>]*>[^<]*<span>English home/);
  assert.match(template, /<button [^>]*id="error-back"[^>]* hidden>[^<]*<span>返回上页/);
  const script = template.match(/<script id="error-navigation">([\s\S]*?)<\/script>/)[1];
  const origin = 'https://campus.example';
  for (const [pathname, home, length, referrer, showBack, canGoBack] of [
    ['/missing', '/', 1, '', false],
    ['/en/missing', '/en/', 2, '', false],
    ['/en', '/en/', 2, 'https://other.example/', false],
    ['/english', '/', 2, 'invalid', false],
    ['/missing', '/', 1, origin + '/old/', false],
    ['/missing', '/', 2, origin + '/missing', false],
    ['/en/missing', '/en/', 2, origin + '/en/', false, false],
    ['/missing', '/', 2, origin + '/old/', true],
    ['/en/missing', '/en/', 2, origin + '/en/app/', true, true],
  ]) {
    const zh = element({ href: '/' });
    const en = element({ href: '/en/' });
    const homes = [zh, en];
    zh.classList.add('primary');
    zh.before = node => homes.unshift(...homes.splice(homes.indexOf(node), 1));
    const label = { textContent: '返回上页' };
    const back = { ...element(), hidden: true, querySelector: () => label };
    const controls = { 'error-home-zh': zh, 'error-home-en': en, 'error-back': back };
    let calls = 0;
    vm.runInNewContext(script, {
      document: { referrer, getElementById: id => controls[id] },
      window: {
        location: { origin, pathname },
        history: { length, back() { calls++; } },
        navigation: canGoBack === undefined ? undefined : { canGoBack },
      },
      URL,
    });
    assert.deepEqual(homes.map(node => node.attrs.href), home === '/' ? ['/', '/en/'] : ['/en/', '/']);
    assert.deepEqual(homes.map(node => node.classList.contains('primary')), [true, false]);
    assert.equal(back.hidden, !showBack);
    assert.equal(calls, 0);
    if (showBack) {
      assert.equal(label.textContent, home === '/' ? '返回上页' : 'Go back');
      back.listeners.click();
      assert.equal(calls, 1);
    } else {
      assert.equal(back.listeners.click, undefined);
    }
  }
});
function element(attrs = {}) {
  const classes = new Set();
  const listeners = {};
  return {
    attrs, listeners, dataset: {},
    classList: {
      toggle(name, on) { on ? classes.add(name) : classes.delete(name); },
      add: (name) => classes.add(name), remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) { attrs[name] = value; },
    getAttribute(name) { return attrs[name] ?? null; },
    addEventListener(name, fn) { listeners[name] = fn; },
    focus() { this.focused = true; },
  };
}

test('mobile navigation closes on focus leaving in either direction, Escape, outside click and breakpoint change', () => {
  const menu = element({ 'aria-expanded': 'false' });
  const links = element();
  const document = element();
  const viewport = element();
  const language = element(), theme = element(), logo = element();
  const nav = [logo, menu, links, language, theme];
  menu.closest = () => ({ contains: target => nav.includes(target) });
  document.querySelector = () => menu;
  document.getElementById = () => links;
  const context = vm.createContext({ document, window: { matchMedia: () => viewport } });
  vm.runInContext(read('assets/js/main.js'), context);
  context.initNavigation();

  const firstMainLink = element(), skipLink = element();
  for (const [inside, outside] of [
    [[menu, language, theme], firstMainLink],
    [[theme, language, menu, logo], skipLink],
  ]) {
    menu.listeners.click();
    for (const target of inside) {
      document.listeners.focusin({ target });
      assert.equal(links.classList.contains('active'), true);
    }
    document.listeners.focusin({ target: outside });
    assert.equal(menu.getAttribute('aria-expanded'), 'false');
    assert.equal(links.classList.contains('active'), false);
    assert.equal(menu.focused, undefined);
  }

  menu.listeners.click();
  assert.equal(menu.getAttribute('aria-expanded'), 'true');
  document.listeners.click({ target: links });
  assert.equal(links.classList.contains('active'), true);
  document.listeners.keydown({ key: 'Escape' });
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
  assert.equal(links.classList.contains('active'), false);
  assert.equal(menu.focused, true);

  menu.listeners.click();
  document.listeners.click({ target: {} });
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
  menu.listeners.click();
  viewport.listeners.change();
  assert.equal(links.classList.contains('active'), false);
  menu.listeners.click();
  links.listeners.click({ target: { closest: () => ({}) } });
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
});

test('chess tabs expose one selected panel and support arrow wrapping, Home and End', () => {
  const names = ['schedule', 'rankings', 'rules'];
  const tabs = names.map((name) => element({ 'data-tab': name }));
  const panels = names.map((name) => ({ ...element(), id: `panel-${name}` }));
  const root = { querySelectorAll: (selector) => selector === '.chess-tab' ? tabs : panels };
  const { initTabs } = require('../assets/js/chess.js');
  initTabs(root);
  const selected = (index) => {
    tabs.forEach((tab, i) => {
      assert.equal(tab.getAttribute('aria-selected'), String(i === index));
      assert.equal(tab.tabIndex, i === index ? 0 : -1);
      assert.equal(panels[i].hidden, i !== index);
    });
  };
  const press = (index, key) => {
    let prevented = false;
    tabs[index].listeners.keydown({ key, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
  };
  tabs[1].listeners.click();
  selected(1);
  for (const modifier of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey']) {
    tabs[1].listeners.keydown({ key: 'Home', [modifier]: true, preventDefault() { assert.fail('Browser shortcut was intercepted'); } });
    selected(1);
  }
  press(1, 'End'); selected(2); assert.equal(tabs[2].focused, true);
  press(2, 'ArrowRight'); selected(0);
  press(0, 'ArrowLeft'); selected(2);
  press(2, 'Home'); selected(0);
});

test('portal theme names the next action in both languages and tolerates unavailable storage', () => {
  for (const language of ['zh', 'en']) {
    for (const blocked of [false, true]) {
      const html = element({ 'data-bs-theme': 'dark' });
      const button = element(), icon = element(), label = element();
      button.dataset = language === 'zh'
        ? { darkLabel: '深色', lightLabel: '浅色', darkAction: '切换为深色模式', lightAction: '切换为浅色模式' }
        : { darkLabel: 'Dark', lightLabel: 'Light', darkAction: 'Switch to dark mode', lightAction: 'Switch to light mode' };
      button.querySelector = (selector) => selector === 'use' ? icon : label;
      const document = { ...element(), documentElement: html, getElementById: () => button };
      let saved;
      const localStorage = { setItem(key, value) {
        assert.equal(key, 'site-theme');
        if (blocked) throw new Error('Storage denied');
        saved = value;
      } };
      const context = vm.createContext({ document, localStorage });
      vm.runInContext(read('assets/js/main.js'), context);
      context.init_theme_toggle_btn();
      assert.equal(label.textContent, button.dataset.lightLabel);
      assert.equal(button.getAttribute('aria-label'), button.dataset.lightAction);
      assert.equal(icon.getAttribute('href'), '/assets/images/icons.svg#sun');
      button.listeners.click();
      assert.equal(html.getAttribute('data-bs-theme'), 'light');
      assert.equal(label.textContent, button.dataset.darkLabel);
      assert.equal(button.getAttribute('aria-label'), button.dataset.darkAction);
      assert.equal(button.getAttribute('title'), button.dataset.darkAction);
      assert.equal(icon.getAttribute('href'), '/assets/images/icons.svg#moon');
      assert.equal(saved, blocked ? undefined : 'light');
    }
  }
});

test('chess theme uses the same next-action labels and saves the selected theme', () => {
  assert.match(read('_layouts/chess_v2.html'), /include tool-header\.html[\s\S]*assets\/js\/main\.js/);
  assert.match(read('_includes/tool-header.html'), /include theme-toggle\.html/);
  assert.match(read('_includes/header.html'), /include theme-toggle\.html/);
  const html = element({ 'data-bs-theme': 'light' });
  const button = element();
  const label = element();
  button.dataset = { darkLabel: '深色', lightLabel: '浅色', darkAction: '切换为深色模式', lightAction: '切换为浅色模式' };
  button.querySelector = (selector) => selector === 'use' ? element() : label;
  const document = { ...element(), documentElement: html, getElementById: () => button };
  let saved;
  const context = vm.createContext({
    document,
    localStorage: { setItem(key, value) { assert.equal(key, 'site-theme'); saved = value; } },
  });
  vm.runInContext(read('assets/js/main.js'), context);
  context.init_theme_toggle_btn();
  assert.equal(button.getAttribute('aria-label'), '切换为深色模式');
  button.listeners.click();
  assert.equal(html.getAttribute('data-bs-theme'), 'dark');
  assert.equal(label.textContent, '浅色');
  assert.equal(button.getAttribute('aria-label'), '切换为浅色模式');
  assert.equal(saved, 'dark');
});

test('a second tab, a restored page and a system change resync theme without writing it back', () => {
  const html = element({ 'data-bs-theme': 'light' });
  const button = element(), icon = element(), label = element();
  button.dataset = { lightLabel: 'Light', darkLabel: 'Dark', lightAction: 'Use light', darkAction: 'Use dark' };
  button.querySelector = sel => sel === 'use' ? icon : label;
  const media = { ...element(), matches: false };
  const window = { ...element(), matchMedia: () => media };
  const document = { ...element(), documentElement: html, getElementById: () => button, defaultView: window };
  let saved = 'dark';
  const context = vm.createContext({ document, window, localStorage: {
    getItem: () => saved, setItem() { assert.fail('sync wrote a preference'); }
  } });
  vm.runInContext(read('assets/js/main.js'), context);
  context.init_theme_toggle_btn();
  window.listeners.storage({ key: 'site-theme' });
  assert.equal(label.textContent, 'Light');
  media.listeners.change();
  assert.equal(html.attrs['data-bs-theme'], 'dark');
  saved = null;
  window.listeners.pageshow({ persisted: true });
  assert.equal(html.attrs['data-bs-theme'], 'light');
  media.matches = true;
  media.listeners.change();
  assert.equal(label.textContent, 'Light');
});

test('back-to-top focuses main without a second scroll and rechecks reduced motion on click', () => {
  let reduced = true;
  let scrolled;
  const button = element();
  const main = { tabIndex: -1, focus(options) { this.preventScroll = options.preventScroll; } };
  const document = {
    ...element(), documentElement: { lang: 'en', scrollHeight: 2000 },
    createElement: () => button, body: { appendChild() {} },
    querySelector(selector) { assert.equal(selector, 'main'); return main; },
  };
  const window = {
    innerHeight: 800, scrollY: 400, addEventListener() {},
    matchMedia: () => ({ matches: reduced }), scrollTo(options) { scrolled = options; },
  };
  const context = vm.createContext({ document, window });
  vm.runInContext(read('assets/js/main.js'), context);
  context.initScrollToTop();
  assert.equal(button.getAttribute('aria-label'), 'Back to top');
  assert.equal(button.classList.contains('visible'), true);
  button.listeners.click(); assert.equal(scrolled.behavior, 'instant');
  assert.equal(scrolled.top, 0);
  assert.equal(main.preventScroll, true);
  main.preventScroll = false;
  reduced = false;
  button.listeners.click(); assert.equal(scrolled.behavior, 'smooth');
  assert.equal(main.preventScroll, true);
});

test('the campus printing group keeps both building links and offers a separate A-level export path', () => {
  const sections = read('_data/links.yml');
  assert.equal((sections.match(/paperpick_print: true/g) || []).length, 1);
  const printing = sections.split('- title: 校园打印')[1].split('\n- title:')[0];
  assert.match(printing, /paperpick_print: true/);
  assert.equal((printing.match(/icon: printer/g) || []).length, 2);
  const template = read('_includes/quick-links.html');
  assert(template.indexOf('id="paperpick-print"') > template.indexOf('{% endfor %}'));
  assert.match(template, /{% if section\.paperpick_print %}[\s\S]*id="paperpick-print"/);
  assert.match(template, /href="https:\/\/paperpick\.app\/start\/\?track=alevel&amp;lesson_lang=.*utm_source=pages&amp;utm_medium=referral&amp;utm_content=print" target="_blank" rel="noopener noreferrer"/);
  for (const lang of ['zh_CN', 'en']) {
    const copy = read('_data/lang/' + lang + '.yml');
    assert.match(copy, /print_paper_action: .*PaperPick/);
    assert.match(copy, lang === 'en' ? /PDF without answer spaces/ : /另纸作答/);
  }
});
