const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = readFileSync(path.join(__dirname, '..', 'assets/js/chess.js'), 'utf8');
const source = script.replace(/\}\)\(\);\s*$/, `
  window.testChess = { normalizeMatch, formatDate, renderQuickInfo, renderTimeline, computeLeaderboard, renderLeaderboard, initScheduleLinks, renderPassword, init };
})();`);
const historical = { ssn: 1, series: 'ec', date: '2025-11-25', winners: [{ rank: 1, name: 'Past player' }] };
const scheduled = { ssn: 2, series: 'ec', date: '2026-12-01' };
const now = new Date(2026, 9, 20);
const container = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });

test('copy password reports success, permission rejection and unavailable clipboard', async () => {
  for (const outcome of ['success', 'rejected', 'unavailable']) {
    let click;
    let copied;
    let reset;
    const status = { textContent: '' };
    const code = { textContent: '' };
    const button = {
      textContent: '复制', disabled: false,
      classList: { add() {}, remove() {} },
      addEventListener(type, callback) { click = callback; },
    };
    const window = { CHESS_DATA: { config: { password: 'test-only-password' } } };
    const document = {
      readyState: 'loading', addEventListener() {},
      querySelector: (selector) => ({ '[data-copy-password]': button, '[data-copy-status]': status, '[data-password-code]': code })[selector],
    };
    const navigator = outcome === 'unavailable' ? {} : { clipboard: { async writeText(value) {
      if (outcome === 'rejected') throw new Error('Permission denied');
      copied = value;
    } } };
    vm.runInNewContext(source, { window, document, navigator, setTimeout(callback) { reset = callback; } });
    window.testChess.renderPassword();
    await click();
    assert.equal(code.textContent, 'test-only-password');
    if (outcome === 'success') {
      assert.equal(copied, 'test-only-password');
      assert.match(status.textContent, /已复制/);
      assert.equal(button.disabled, true);
      reset();
      assert.equal(button.disabled, false);
      assert.equal(button.textContent, '复制');
    } else {
      assert.match(status.textContent, /复制失败.*手动复制/);
      assert.equal(button.disabled, false);
    }
  }
});

function load(matches, scoring = {}) {
  const window = { CHESS_DATA: {
    scoring,
    config: { current_season: 2, season_label: 'S2' },
    seasons: [{ id: 1, label: 'S1 · 2025-2026' }, { id: 2, label: 'S2 · 当前赛季' }],
    series: [{ id: 'ec', full_name: 'E.C. {season}' }], matches,
  } };
  const document = { readyState: 'loading', addEventListener() {}, querySelector: () => null };
  vm.runInNewContext(source, { window, document });
  return window.testChess;
}

test('history cards and current match dates keep their year', () => {
  const chess = load([historical]);
  const matches = [historical].map(chess.normalizeMatch);
  const timeline = container();
  chess.renderTimeline(timeline, matches, now, 1);
  assert.match(timeline.innerHTML, /2025年11月25日/);
  assert.match(chess.formatDate(new Date(2026, 11, 1)), /2026年12月1日/);
});

test('unpublished current season explains empty overview, schedule and rankings', () => {
  const chess = load([historical]);
  const matches = [historical].map(chess.normalizeMatch);
  const quick = container(), timeline = container(), rankings = container();
  chess.renderQuickInfo(quick, matches, now);
  chess.renderTimeline(timeline, matches, now, 2);
  chess.renderLeaderboard(rankings, matches, now, 2);
  assert.match(quick.innerHTML, /S2 尚无已发布赛程/);
  assert.match(timeline.innerHTML, /赛程尚未发布/);
  assert.match(rankings.innerHTML, /赛果录入后显示/);
  for (const output of [quick, timeline, rankings]) {
    assert.match(output.innerHTML, /data-show-season="1"/);
    assert.match(output.innerHTML, /查看历史赛程/);
  }
  assert.doesNotMatch(rankings.innerHTML, /Past player/);
});

test('a site without history does not offer a broken history button', () => {
  const chess = load([]), quick = container(), rankings = container();
  chess.renderQuickInfo(quick, [], now);
  chess.renderLeaderboard(rankings, [], now, 2);
  assert.match(quick.innerHTML, /尚无已发布赛程/);
  assert.doesNotMatch(quick.innerHTML + rankings.innerHTML, /data-show-season/);
});

test('published matches beyond seven days link to the current schedule', () => {
  const chess = load([historical, scheduled]), quick = container(), rankings = container();
  const matches = [historical, scheduled].map(chess.normalizeMatch);
  chess.renderQuickInfo(quick, matches, now);
  chess.renderLeaderboard(rankings, matches, now, 2);
  assert.match(quick.innerHTML, /未来 7 天暂无比赛/);
  assert.match(quick.innerHTML, /data-show-season="2"/);
  assert.match(rankings.innerHTML, /暂无已录入赛果/);
  assert.doesNotMatch(rankings.innerHTML, /尚无已发布赛程|Past player/);
});

test('recording current season results replaces the empty ranking message', () => {
  const chess = load([historical, scheduled]), rankings = container();
  const current = { ...scheduled, winners: [{ rank: 1, name: 'Current player' }] };
  const matches = [historical, current].map(chess.normalizeMatch);
  chess.renderLeaderboard(rankings, matches, new Date(2026, 11, 2), 2);
  assert.match(rankings.innerHTML, /Current player/);
  assert.doesNotMatch(rankings.innerHTML, /Past player|尚无已发布赛程|暂无已录入赛果/);
});

test('history navigation selects the season, opens the schedule and moves focus', () => {
  const chess = load([historical]);
  const actions = [];
  let onClick;
  chess.initScheduleLinks({
    addEventListener(type, callback) { assert.equal(type, 'click'); onClick = callback; },
    querySelector(selector) {
      if (selector === '[data-season="1"]') return { click: () => actions.push('season') };
      if (selector === '#tab-schedule') return { click: () => actions.push('tab'), focus: () => actions.push('focus') };
      assert.fail(`Unexpected selector: ${selector}`);
    },
  });
  onClick({ target: { closest: () => null } });
  assert.deepEqual(actions, []);
  onClick({ target: { closest: () => ({ getAttribute: () => '1' }) } });
  assert.deepEqual(actions, ['season', 'tab', 'focus']);
});

test('initialization and history selection keep schedule and rankings on the same season', () => {
  const node = (attrs = {}) => {
    const listeners = {};
    return {
      ...container(), listeners,
      getAttribute: (name) => attrs[name] ?? null,
      setAttribute(name, value) { attrs[name] = value; },
      classList: { toggle() {} },
      addEventListener(type, listener) { listeners[type] = listener; },
      click() { listeners.click?.(); }, focus() {},
    };
  };
  const timeline = node(), rankings = node(), filter = node();
  const seasons = [node({ 'data-season': '2' }), node({ 'data-season': '1' })];
  filter.querySelectorAll = () => seasons;
  const names = ['overview', 'schedule', 'rankings', 'rules'];
  const tabs = names.map((name) => node({ 'data-tab': name }));
  const panels = names.map((name) => ({ ...node(), id: `panel-${name}` }));
  const root = node();
  root.querySelectorAll = (selector) => selector === '.chess-tab' ? tabs : panels;
  root.querySelector = (selector) => ({
    '[data-timeline]': timeline, '[data-leaderboard]': rankings, '[data-season-filter]': filter,
    '[data-season="1"]': seasons[1], '#tab-schedule': tabs[1],
  })[selector] || null;
  const window = { CHESS_DATA: {
    config: { current_season: 2, season_label: 'S2' },
    seasons: [{ id: 1, label: 'S1 · 2025-2026' }, { id: 2, label: 'S2 · 当前赛季' }],
    series: [{ id: 'ec', full_name: 'E.C. {season}' }], matches: [historical],
  } };
  const document = {
    readyState: 'loading', addEventListener() {}, querySelector: () => null,
    getElementById: (id) => id === 'chess-app' ? root : null,
  };
  vm.runInNewContext(source, {
    window, document, setTimeout() {},
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [2026, 9, 20])); } },
  });
  window.testChess.init();
  assert.match(filter.innerHTML, /data-season="2" aria-pressed="true"/);
  assert.match(timeline.innerHTML, /赛程尚未发布/);
  assert.match(rankings.innerHTML, /S2.*尚无已发布赛程/);

  root.listeners.click({ target: { closest: () => ({ getAttribute: () => '1' }) } });
  tabs[2].click();
  assert.match(timeline.innerHTML, /2025年11月25日/);
  assert.match(rankings.innerHTML, /S1 · 2025-2026/);
  assert.match(rankings.innerHTML, /Past player/);
  assert.doesNotMatch(rankings.innerHTML, /S2 · 当前赛季/);

  seasons[0].click();
  assert.match(rankings.innerHTML, /S2.*尚无已发布赛程/);
  assert.doesNotMatch(rankings.innerHTML, /Past player/);
});

for (const enabled of [false, true]) {
  test(`计分${enabled ? '开启' : '关闭'}时，赛程未发布、未出成绩和已录入赛果都可切换赛季`, () => {
    const result = { ...scheduled, winners: [{ rank: 1, name: 'Test winner' }] };
    for (const current of [null, scheduled, result]) {
      const raw = current ? [historical, current] : [historical];
      const chess = load(raw, { enabled });
      const matches = raw.map(chess.normalizeMatch);
      const timeline = container(), rankings = container();
      const after = new Date(2026, 11, 2);
      for (const season of [2, 1, 2]) {
        const published = season === 1 || !!current;
        const hasWinner = season === 1 || current === result;
        const { countsWins, points } = chess.computeLeaderboard(matches, after, season);
        assert.equal(countsWins.all.size, Number(enabled && hasWinner));
        assert.equal(points.ec.size, Number(enabled && hasWinner));
        chess.renderTimeline(timeline, matches, after, season);
        chess.renderLeaderboard(rankings, matches, after, season);
        assert.equal(timeline.innerHTML.includes('赛程尚未发布'), !published);
        assert.equal(timeline.innerHTML.includes('已结束'), published);
        const winner = season === 1 ? 'Past player' : 'Test winner';
        assert.equal(timeline.innerHTML.includes(winner), hasWinner);
        assert.equal(rankings.innerHTML.includes(winner), enabled && hasWinner);
        assert.equal(rankings.innerHTML.includes('计分已关闭'), !enabled);
        assert.equal(rankings.innerHTML.includes('暂无已录入赛果'), enabled && published && !hasWinner);
        if (!published) assert.match(rankings.innerHTML, /data-show-season="1"/);
        if (!enabled) assert.doesNotMatch(rankings.innerHTML, /data-mode|赛果录入后/);
      }
    }
  });
}

test('假时钟跨越开赛与结束，赛程和概览同步，保留展开内容与键盘焦点', () => {
  const start = new Date(2026, 11, 1, 18).getTime();
  let time = start - 700, next;
  const document = {
    readyState: 'loading', addEventListener() {}, querySelector: () => null,
    getElementById(id) { return id === 'chess-app' ? root : timeline.groups.get(id); },
  };
  // 只模拟本页用到的链接、按钮和折叠区。每次赋值都会替换节点并清掉焦点。
  function section() {
    let html = '', nodes = [];
    return {
      groups: new Map(), contains: (node) => nodes.includes(node),
      get innerHTML() { return html; },
      set innerHTML(value) {
        if (nodes.includes(document.activeElement)) document.activeElement = null;
        html = value;
        this.groups.clear();
        for (const [, id] of value.matchAll(/class="chess-series-extra hidden" id="([^"]+)"/g)) {
          const group = { hidden: true, classList: { toggle(key, hidden) { group.hidden = hidden; } } };
          this.groups.set(id, group);
        }
        nodes = Array.from(value.matchAll(/<(a|button)\s+([^>]+)>/g), ([, tag, attrs]) => {
          const data = Object.fromEntries(Array.from(attrs.matchAll(/(data-[\w-]+)="([^"]*)"/g), ([, k, v]) => [k, v]));
          return {
            tag, getAttribute: (k) => data[k] ?? null, setAttribute(k, v) { data[k] = v; },
            addEventListener(type, fn) { this[type] = fn; }, focus() { document.activeElement = this; },
          };
        });
      },
      querySelectorAll(selector) {
        if (selector === 'a, button') return nodes;
        if (selector === '.chess-toggle-link') return nodes.filter((n) => n.getAttribute('data-target'));
        if (selector === '[data-expanded="true"]') return nodes.filter((n) => n.getAttribute('data-expanded') === 'true');
        return [];
      },
    };
  }
  const timeline = section(), quick = section(), rankings = section();
  const root = {
    addEventListener() {}, querySelectorAll: () => [],
    querySelector: (key) => ({
      '[data-timeline]': timeline, '[data-quick-content]': quick, '[data-leaderboard]': rankings,
    })[key] || null,
  };
  const window = { CHESS_DATA: {
    scoring: { enabled: false }, config: { current_season: 2 },
    series: [{ id: 'ec', name: 'Test', duration_hours: 1 / 60 }],
    matches: [historical, scheduled, ...[10, 11, 12].map((day) => ({ ...scheduled, date: `2026-12-${day}` }))],
  } };
  vm.runInNewContext(source, {
    window, document, Date: class extends Date { constructor(...args) { super(...(args.length ? args : [time])); } },
    setTimeout(fn, delay) { next = { fn, at: time + delay }; },
  });
  window.testChess.init();
  assert.match(quick.innerHTML, /即将开始/);
  assert.doesNotMatch(timeline.innerHTML, /正在进行|已结束/);
  const toggle = () => timeline.querySelectorAll('.chess-toggle-link')[0];
  toggle().click();
  toggle().focus();
  assert.equal(next.at, start);
  time = next.at;
  next.fn();
  assert.match(quick.innerHTML, /● 进行中/);
  assert.match(timeline.innerHTML, /正在进行/);
  assert.equal(document.activeElement, toggle());
  assert.equal(timeline.groups.get('series-extra-ec').hidden, false);
  const firstMatch = () => timeline.querySelectorAll('a, button').find((n) => n.getAttribute('data-match-index') === '1');
  firstMatch().focus();
  assert.equal(next.at, start + 60000);
  time = next.at;
  next.fn();
  assert.match(quick.innerHTML, /未来 7 天暂无比赛/);
  assert.match(timeline.innerHTML, /已结束[\s\S]*2026年12月1日/);
  assert.doesNotMatch(timeline.innerHTML, /正在进行|ongoing/);
  assert.equal(document.activeElement, firstMatch());
  assert.equal(timeline.groups.get('series-extra-ec').hidden, false);
  assert.match(rankings.innerHTML, /计分已关闭/);
  const chess = load([scheduled]);
  const single = container();
  chess.renderTimeline(single, [scheduled].map(chess.normalizeMatch), new Date(start + 7200000), 2);
  assert.match(single.innerHTML, /已结束/);
  assert.doesNotMatch(single.innerHTML, /即将开始|正在进行/);
  const seconds = chess.normalizeMatch({ ssn: 2, start_time: '2026-12-01 18:00:10', end_time: '2026-12-01 18:00:20' }, 0);
  for (const [offset, label] of [[9999, '即将开始'], [10000, '正在进行'], [19999, '正在进行'], [20000, '已结束']]) {
    chess.renderTimeline(single, [seconds], new Date(start + offset), 2);
    assert.ok(single.innerHTML.includes(label));
  }
});
