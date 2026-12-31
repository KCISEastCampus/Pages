const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const script = read('assets/js/main.js');

function events() {
  const listeners = {};
  return {
    addEventListener(type, callback) { (listeners[type] ??= []).push(callback); },
    emit(type, target = this) {
      for (const callback of listeners[type] || []) callback({ target });
    },
  };
}

test('first paint respects a saved theme, then the system even with inaccessible storage', () => {
  const head = read('_includes/head.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const dark of [false, true]) {
    for (const saved of ['light', 'dark', null, 'invalid', 'blocked']) {
      let theme;
      const document = { documentElement: {
        setAttribute(key, value) { assert.equal(key, 'data-bs-theme'); theme = value; },
      } };
      const localStorage = { getItem(key) {
        assert.equal(key, 'site-theme');
        if (saved === 'blocked') throw new Error('No storage');
        return saved;
      } };
      const window = { matchMedia(query) {
        assert.equal(query, '(prefers-color-scheme: dark)');
        return { matches: dark };
      } };
      vm.runInNewContext(head, { document, window, localStorage });
      assert.equal(theme, ['light', 'dark'].includes(saved) ? saved : dark ? 'dark' : 'light');
    }
  }
});

test('Shanghai date rolls over at midnight, then reschedules once on wake and pageshow', () => {
  for (const lang of ['en', 'zh-CN']) {
    let now = Date.parse('2026-12-31T15:59:59.850Z');
    class Clock extends Date {
      constructor(value = now) { super(value); }
    }
    const timers = new Map();
    const label = {};
    const today = { hidden: true, querySelector: () => label };
    const window = events();
    const document = { ...events(), documentElement: { lang }, querySelector: () => today };
    const context = vm.createContext({
      window, document, Date: Clock,
      setTimeout(callback, ms) { const id = Symbol(); timers.set(id, { callback, ms }); return id; },
      clearTimeout(id) { timers.delete(id); },
    });
    vm.runInContext(script, context);
    context.initCampusDate();
    const next = () => {
      assert.equal(timers.size, 1);
      return timers.values().next().value;
    };
    assert.equal(today.hidden, false);
    assert.equal(today.dateTime, '2026-12-31');
    assert.equal(next().ms, 150);
    now += next().ms;
    next().callback();
    assert.equal(today.dateTime, '2027-01-01');
    assert.match(label.textContent, lang === 'en' ? /Friday.*January 1/ : /1月1日 星期五/);
    assert.equal(next().ms, 86_400_000);
    document.hidden = true;
    document.emit('visibilitychange');
    now = Date.parse('2027-01-02T15:58:00Z');
    document.hidden = false;
    document.emit('visibilitychange');
    assert.equal(today.dateTime, '2027-01-02');
    assert.equal(next().ms, 120_000);
    now = Date.parse('2027-01-03T16:00:01Z');
    window.emit('pageshow');
    assert.equal(today.dateTime, '2027-01-04');
    assert.equal(next().ms, 86_399_000);
  }
});

// Model the portal's named sections and native details, without a browser dependency.
const home = ['https://portal.example/', 'https://portal.example/en/'];
const headings = {
  shortcuts: ['校内外均可访问', 'accessible-anywhere'],
  resources: ['校园精选资源', 'featured-campus-resources'],
  print: ['http-网站', 'http-websites'],
  dining: ['仅校内能访问', 'only-accessible-through-school-network'],
  more: ['more', 'more'],
};
const shortcuts = ['常用链接', 'frequently-used-links'];
const loginIds = ['密码说明', 'login-help'];

function portal(lang, href = home[lang]) {
  const other = 1 - lang;
  const window = {
    ...events(), location: new URL(href), innerHeight: 640, scrollY: 0,
    requestAnimationFrame(callback) { callback(); },
  };
  const document = events();
  const ids = new Map();
  const groups = {};
  const attributes = {};
  const header = { getBoundingClientRect: () => ({ bottom: 64 }) };
  const link = {
    ...events(), lang: lang ? 'zh-CN' : 'en', href: home[other],
    closest: () => header, getAttribute: name => attributes[name],
  };
  ids.set('switch-language-button', link);
  function node(group, id, top) {
    const item = {
      id, top, tabIndex: -1,
      closest(selector) { return selector === '.group' ? group || item : null; },
      querySelector() { return this.summary || this.heading || null; },
      getBoundingClientRect() {
        return { top: this.top - window.scrollY, bottom: this.top + 300 - window.scrollY };
      },
      focus(options) {
        assert.equal(options.preventScroll, true);
        document.activeElement = this;
        document.emit('focusin', this);
      },
      scrollIntoView(options) {
        assert.equal(options.block, 'start');
        window.scrollY = this.top - 80;
        document.scrolled = this;
      },
    };
    if (id) ids.set(id, item);
    return item;
  }
  for (const [key, names] of Object.entries(headings)) {
    const top = Object.keys(groups).length * 320 + 80;
    const group = groups[key] = node(null, '', top);
    group.heading = node(group, names[lang], top);
    group.getAttribute = name => name === 'aria-labelledby' ? group.heading.id : null;
    if (key !== 'resources') attributes['data-anchor-' + key] = names[other];
  }
  node(groups.shortcuts, shortcuts[lang], 80).heading = groups.shortcuts.heading;
  function help(group, id) {
    const item = node(group, id, group.top + 100);
    item.open = false;
    item.summary = node(group, '', item.top);
    item.summary.tabIndex = 0;
    item.summary.closest = selector => selector === 'details' ? item : group;
    return item;
  }
  const login = help(groups.more, loginIds[lang]);
  const print = help(groups.print, 'print-assistant');
  const choices = [];
  const changes = [];
  for (const [name, values] of [['print-building', ['b12', 'b3']], ['print-stage', ['connect', 'collect']]]) {
    for (const value of values) {
      choices.push({
        name, value, checked: value === values[0], defaultChecked: value === values[0],
        closest: print.summary.closest,
        dispatchEvent(event) {
          assert.equal(event.bubbles, true);
          for (const sibling of choices) {
            if (sibling.name === name && sibling !== this) sibling.checked = false;
          }
          changes.push(value);
          document.emit(event.type, this);
        },
      });
    }
  }
  print.querySelectorAll = () => choices;
  document.getElementById = id => ids.get(id);
  document.querySelectorAll = () => Object.values(groups);
  document.querySelector = selector => {
    if (selector === '.group--print details') return print;
    if (selector === 'details.login-help') return login;
    return groups[selector.replace('.group--', '')];
  };
  const context = vm.createContext({ document, window, URL, Event });
  vm.runInContext(script, context);
  context.initPortalLanguage();
  function translate() {
    link.emit('click');
    return new URL(link.href);
  }
  return { document, window, groups, print, login, choices, changes, translate };
}

test('language switch maps existing headings and shortcut bookmarks both ways and focuses the destination', () => {
  const header = read('_includes/header.html');
  assert.match(header, /data-anchor-\{\{ section\.group \}\}="\{\{ section\[other_anchor\] /);
  for (const lang of [0, 1]) {
    assert.equal(portal(lang).translate().href, home[1 - lang]);
    for (const names of [...Object.values(headings), shortcuts, loginIds]) {
      const source = portal(lang, home[lang] + '#' + names[lang]);
      const url = source.translate();
      assert.equal(decodeURIComponent(url.hash.slice(1)), names[1 - lang]);
      const target = portal(1 - lang, url);
      const focused = target.document.activeElement;
      assert.equal(target.document.scrolled, focused);
      if (names === loginIds) {
        assert.equal(target.login.open, true);
        assert.equal(focused, target.login.summary);
      } else {
        assert.equal(focused.id, (names === shortcuts ? headings.shortcuts : names)[1 - lang]);
        assert.equal(focused.tabIndex, -1);
      }
    }
  }
});

test('translated help keeps both expanded items and only valid selections, then follows the current section', () => {
  for (const lang of [0, 1]) {
    const source = portal(lang);
    source.login.open = source.print.open = true;
    source.window.scrollY = source.print.top - 80;
    for (const option of source.choices) {
      option.checked = !option.defaultChecked;
      if (option.checked) source.document.emit('change', option);
    }
    const url = source.translate();
    assert.equal(url.hash, '#print-assistant');
    const target = portal(1 - lang, url);
    assert.equal(target.print.open, true);
    assert.equal(target.login.open, true);
    assert.equal(target.document.activeElement, target.print.summary);
    assert.equal(target.document.scrolled, target.groups.print);
    assert.deepEqual(target.changes, ['b3', 'collect']);
    target.window.scrollY = target.login.top - 80;
    target.document.emit('click', target.login.summary);
    const back = target.translate();
    assert.equal(decodeURIComponent(back.hash.slice(1)), loginIds[lang]);
    assert.equal(portal(lang, back).print.open, true);
    url.searchParams.set('print-building', 'unknown');
    assert.deepEqual(portal(1 - lang, url).changes, ['collect']);
  }
});

test('stale and malformed fragments do not override scrolling or reopen a closed panel', () => {
  const source = portal(0, home[0] + '#%E0%');
  assert.equal(source.document.activeElement, undefined);
  source.window.scrollY = source.groups.dining.top - 80;
  assert.equal(source.translate().hash, '#' + headings.dining[1]);
  source.window.location.hash = '#document-print-help';
  source.window.emit('hashchange');
  assert.equal(source.print.open, true);
  source.print.open = false;
  source.document.emit('click', source.print.summary);
  assert.equal(source.translate().hash, '#' + headings.print[1]);
  source.window.scrollY = 0;
  assert.equal(source.translate().href, home[1]);
});

test('returning to the top preserves choices without moving focus back down the translated page', () => {
  const source = portal(1, home[1] + '?print-stage=collect#print-assistant');
  source.document.emit('focusin', { id: 'main-content', closest: () => null });
  source.window.scrollY = 0;
  const url = source.translate();
  assert.equal(url.hash, '');
  const target = portal(0, url);
  assert.equal(target.print.open, true);
  assert.deepEqual(target.changes, ['collect']);
  assert.equal(target.window.scrollY, 0);
  assert.equal(target.document.activeElement, undefined);
});
