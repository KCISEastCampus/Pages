const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../assets/js/chess-model.js');
const { readView, buildSchedule, scheduleHtml, boardHtml, refreshRows, watchClock, copyPassword, mount } = require('../assets/js/chess.js');

const series = [{ id: 'ec', name: 'Example', time_control: '15+10' }];
const now = new Date('2026-10-20T10:00:00Z');
const historical = { ssn: 1, series: 'ec', date: '2025-11-25', results_published: true,
  winners: [{ rank: 1, name: 'Example player' }] };
const scheduled = { ssn: 2, series: 'ec', date: '2026-12-01', link: 'https://lichess.org/tournament/example' };
const current = { ...historical, ssn: 2, date: '2026-10-01' };
function state(matches, scoring = {}, season = 2, time = now) {
  const data = { matches, scoring, config: { current_season: 2 }, series };
  const model = create(data);
  const schedule = buildSchedule(model, season, time);
  const render = (override) => boardHtml(model, schedule, time,
    { season, metric: 'points', seriesId: 'all', ...override }, scoring);
  return { data, model, schedule, render, html: scheduleHtml(model, schedule, time, series) };
}

test('clipboard success, permission rejection and missing clipboard give useful feedback', async () => {
  for (const outcome of ['ok', 'denied', 'missing']) {
    const status = {};
    await copyPassword({ textContent: 'example' }, status, outcome === 'missing' ? undefined : {
      async writeText(value) {
        assert.equal(value, 'example');
        if (outcome === 'denied') throw new Error('denied');
      }
    });
    assert.match(status.textContent, outcome === 'ok' ? /已复制/ : /手动复制/);
    assert(!status.textContent.includes('example'));
  }
});

test('unpublished season separates its status from the three latest historical matches', () => {
  const matches = [21, 23, 22, 25].map(day => ({ ...historical, date: '2025-11-' + day }));
  const { schedule, html, render } = state(matches);
  assert.match(schedule.summary, /S2.*尚未发布/);
  assert.equal(schedule.action.season, 1);
  assert.match(html, /上赛季回顾 · S1[\s\S]*全部 4 场/);
  assert.equal((html.match(/<details/g) || []).length, 3);
  assert.match(html, /2025年11月25日/);
  assert(!html.includes('11月21日'));
  assert.match(render(), /S2 赛程尚未发布/);
  assert.match(render(), /查看 S1 排行榜/);
  assert(!render().includes('Example player'));
});

test('no history action is offered without a past season', () => {
  const { schedule, html, render } = state([]);
  assert.equal(schedule.action, null);
  assert.doesNotMatch(html + render(), /data-season=/);
});

test('a later fixture outside this week keeps the year and correct season', () => {
  const { schedule, html } = state([historical, scheduled]);
  assert.match(schedule.summary, /下一场 2026年12月1日/);
  assert.equal(schedule.action.season, 2);
  assert.match(html, /2026年12月1日/);
  assert.match(html, /未开始/);
  assert.doesNotMatch(html, /2025年/);
});

test('upcoming and unapproved results stay hidden and match details are escaped', () => {
  for (const entry of [{ ...current, date: scheduled.date }, { ...current, results_published: false }]) {
    const { html, render } = state([{ ...entry, name: '<em>Not markup</em>', link: 'about:blank' }]);
    assert.doesNotMatch(html + render(), /Example player|<em>|href="about:/);
    assert.match(html, /&lt;em&gt;/);
  }
  assert.match(state([current]).render(), /Example player/);
  assert.match(state([current]).render({ metric: 'wins', seriesId: 'pro' }), /该系列暂无可计入的胜场/);
});

test('deep links validate both season and panel', () => {
  const { model } = state([historical]);
  const view = (path) => readView(model, new URL('https://example.test/chess' + path));
  assert.deepEqual(view('?season=1#rankings'), { season: 1, tab: 'rankings' });
  assert.deepEqual(view('?season=x#missing'), { season: 2, tab: 'schedule' });
  assert.deepEqual(view('#panel-rules'), { season: 2, tab: 'rules' });
});

function fakePage(data) {
  const element = (dataset = {}) => ({
    dataset, listeners: {}, hidden: false, innerHTML: '', textContent: '',
    addEventListener(event, fn) { this.listeners[event] = fn; },
    getAttribute(name) { return this[name]; },
    setAttribute(name, value) { this[name] = value; },
    querySelectorAll() { return []; },
    contains() { return false; },
    focus() { this.focused = true; },
    scrollIntoView() { this.scrolled = true; },
  });
  const tabs = ['schedule', 'rankings', 'rules'].map((name) => ({ ...element(), 'data-tab': name }));
  const panels = tabs.map((tab) => ({ ...element(), id: 'panel-' + tab['data-tab'] }));
  const doc = { ...element(), activeElement: {} };
  const nodes = {};
  const get = (key) => {
    if (key === '[data-tv]' || key === '[data-copy-password]') return null;
    return nodes[key] ??= { ...element(), ownerDocument: doc };
  };
  const root = { ...element(), querySelector: get, querySelectorAll(selector) {
    if (selector === '.chess-tab') return tabs;
    if (selector === '[role="tabpanel"]') return panels;
    return [];
  } };
  const win = { ...element(), location: new URL('https://example.test/chess'), setTimeout() {}, clearTimeout() {},
    history: { pushState(_a, _b, href) { win.location = new URL(href); } } };
  mount(root, data, create(data), doc, win);
  return { get, doc, win, tabs, panels, clickSeason(id) { root.listeners.click({ target: { closest: () => ({ dataset: { season: id } }) } }); } };
}

test('browser back moves keyboard focus off the old league tab', () => {
  const { doc, win, tabs } = fakePage(state([historical]).data);
  tabs[2].listeners.click();
  doc.activeElement = { closest: () => tabs[2] };
  win.location = new URL('https://example.test/chess#rankings');
  win.listeners.popstate();
  assert.equal(tabs[1].focused, true);
  assert.equal(tabs[1].tabIndex, 0);
});

for (const enabled of [true, false]) {
  test('history focus and ranking share the schedule season, scoring enabled = ' + enabled, () => {
    const { get, win, tabs, panels, clickSeason } = fakePage(state([historical], { enabled }).data);
    const picker = get('#league-season');
    assert.equal(picker.value, '2');
    assert.match(get('[data-schedule-name]').textContent, /S2/);
    assert.match(get('[data-leaderboard]').innerHTML, enabled ? /赛程尚未发布/ : /暂未开启排名/);
    clickSeason('1');
    assert.equal(picker.value, '1');
    assert.equal(tabs[0].focused, true);
    assert.equal(get('.league-toolbar').scrolled, true);
    assert.match(get('[data-schedule-name]').textContent, /S1/);
    tabs[1].listeners.click();
    assert.equal(panels[1].hidden, false);
    assert.equal(win.location.hash, '#rankings');
    assert.match(get('[data-board-name]').textContent, /S1/);
    assert.match(get('[data-leaderboard]').innerHTML, enabled ? /Example player/ : /暂未开启排名/);
    picker.value = '2';
    picker.listeners.change();
    assert.equal(panels[1].hidden, false);
    assert.equal(win.location.search, '?season=2');
    assert.match(get('[data-board-name]').textContent, /S2/);
    win.location = new URL('https://example.test/chess?season=1#rules');
    win.listeners.popstate();
    assert.equal(picker.value, '1');
    assert.equal(panels[2].hidden, false);
    for (const fixture of [current, { ...scheduled, date: '2099-12-01' }]) {
      const { render } = state([fixture], { enabled });
      assert.match(render(), !enabled ? /暂未开启排名/ : fixture === current ? /Example player/ : /暂无可计入/);
    }
  });
}

test('fake clock crosses start and finish, including a hidden-tab return', () => {
  const { model } = state([scheduled]);
  let clock = Date.parse('2026-12-01T10:00:00Z') - 5000;
  let tick;
  let delay;
  const events = {};
  const win = {
    clearTimeout() { tick = undefined; }, setTimeout(fn, ms) { tick = fn; delay = ms; },
    addEventListener(type, fn) { events[type] = fn; }
  };
  const snapshots = [];
  watchClock(model, (instant) => {
    const schedule = buildSchedule(model, 2, instant);
    snapshots.push(schedule.summary + scheduleHtml(model, schedule, instant, series));
  }, win, win, () => new Date(clock));
  assert.match(snapshots.at(-1), /下一场[\s\S]*未开始/);
  for (const status of [/正在比赛[\s\S]*进行中/, /已结束 1 场比赛[\s\S]*已结束/]) {
    clock += delay;
    tick();
    assert.match(snapshots.at(-1), status);
  }
  assert.equal(tick, undefined);
  events.visibilitychange();
  assert.equal(snapshots.length, 4);
});

test('a refresh preserves expanded rows and focus by stable match ID', () => {
  for (const tagName of ['A', 'SUMMARY']) {
    const old = { dataset: { match: 'same-round' } };
    const focused = { tagName, closest: () => old, hasAttribute: () => false };
    let target;
    const row = { ...old, open: false, querySelector: (tag) => ({ focus: (options) => { target = { tag, ...options }; } }) };
    const root = {
      ownerDocument: { activeElement: focused }, contains: () => true,
      querySelectorAll: (sel) => sel === 'details[open]' ? [old] : [row],
    };
    refreshRows(root, 'new');
    assert.equal(row.open, true);
    assert.deepEqual(target, { tag: tagName.toLowerCase(), preventScroll: true });
  }
});
