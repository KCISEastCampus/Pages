// Run with Node 18+ and the Ruby used by Jekyll:
//   node --test tests/werewolf.test.cjs
// Set RUBY to an alternative Ruby executable when it is not on PATH.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const parsed = spawnSync(process.env.RUBY || 'ruby', [
  '-rjson', '-ryaml', '-e', 'puts JSON.generate(YAML.load_file(ARGV.fetch(0)))',
  path.join(root, '_data/werewolf.yml'),
], { encoding: 'utf8' });
assert.equal(parsed.status, 0, `Cannot read game data with Ruby: ${parsed.error || parsed.stderr}`);
const data = JSON.parse(parsed.stdout);

// Expose the existing closure only inside the test VM; the browser script keeps
// its private state and does not need a production-only testing interface.
const script = readFileSync(path.join(root, 'assets/js/werewolf.js'), 'utf8');
assert.match(script, /\}\)\(\);\s*$/);
const source = script.replace(/\}\)\(\);\s*$/, `
  window.testGame = { state, checkWin, newGame, endNight, handleAction, exile, renderGame, saveSession };
})();`);

const sessionKey = 'werewolf-session-v1';
function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

function setup(roles, options = {}) {
  const storage = options.storage || memoryStorage();
  const status = { textContent: '进度仅保存在当前标签页。', classList: { toggle(_, state) { status.warning = state; } } };
  const retry = { hidden: true, addEventListener(name, fn) { this[name] = fn; } };
  const confirmMessage = { textContent: '' };
  const confirmSubmit = { textContent: '' };
  const outcome = {}, detail = {}, winnerLog = {};
  const scroll = { focus() { view.focused = 'winner-scroll'; } };
  function mockDialog(controls) {
    const listeners = {};
    return {
      controls, open: false,
      addEventListener(name, fn) { listeners[name] = fn; },
      getAttribute() { return null; },
      querySelectorAll() { return controls; },
      showModal() { assert.equal(this.open, false); this.open = true; },
      close(value) {
        if (!this.open) return;
        if (value) this.returnValue = value;
        this.open = false;
        listeners.close();
      },
      tab(target, shiftKey) {
        let prevented = false;
        listeners.keydown({ target, key: 'Tab', shiftKey, preventDefault() { prevented = true; } });
        return prevented;
      },
    };
  }
  const dialog = mockDialog([]);
  if (!options.deferConfirm) {
    dialog.showModal = function () {
      this.open = true;
      this.close(!options.confirm || options.confirm(confirmMessage.textContent) ? 'confirm' : 'cancel');
    };
  }
  const winner = mockDialog([scroll, {}, { focus() { view.focused = 'again'; } }]);
  let tick = () => {};
  const view = {
    innerHTML: '',
    focused: null,
    querySelector(selector) {
      if (['[data-stage-title]', '[data-picker-title]', '[data-action="result"]'].includes(selector) &&
          this.innerHTML.includes(selector.slice(1, -1))) {
        return { focus: () => { this.focused = selector; } };
      }
      if (selector === '[data-action="timer"][data-op="toggle"]') {
        return this.querySelectorAll().find((b) => b.getAttribute('data-action') === 'timer' && b.getAttribute('data-op') === 'toggle') || null;
      }
      return null;
    },
    querySelectorAll() {
      return [...this.innerHTML.matchAll(/<button\b([^>]*)>/g)].map((match) => {
        const attrs = Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
        return { getAttribute: (name) => attrs[name] ?? null, focus: () => { this.focused = attrs; } };
      });
    },
    addEventListener() {},
  };
  const elements = {
    'wolf-view': view, 'wolf-save-status': status, 'wolf-retry': retry,
    'wolf-confirm': dialog, 'wolf-confirm-message': confirmMessage, 'wolf-confirm-submit': confirmSubmit,
    'wolf-winner': winner, 'wolf-winner-scroll': scroll, 'wolf-winner-log': winnerLog,
    'wolf-outcome': outcome, 'wolf-outcome-detail': detail,
  };
  const context = {
    window: { WEREWOLF_DATA: structuredClone(data) },
    document: { readyState: 'complete', getElementById: (id) => elements[id] || null },
    sessionStorage: storage,
    setInterval: (fn) => { tick = fn; return 1; },
    clearInterval() { tick = () => {}; },
  };
  vm.runInNewContext(source, context, { filename: 'werewolf.js' });
  const api = context.window.testGame;
  if (roles) {
    api.state.players = roles.map((role, idx) => ({
      idx, name: `玩家${idx + 1}`, role, camp: data.roles[role].camp, alive: true,
    }));
    api.state.step = 'game';
    api.state.game = api.newGame();
  }
  return {
    ...api,
    view, storage, status, retry, dialog, confirmMessage, confirmSubmit, winner, winnerLog, outcome,
    tick(seconds = 1) { for (let i = 0; i < seconds; i++) tick(); },
    act(action, attrs = {}) {
      if (typeof attrs === 'number') attrs = { idx: attrs };
      const values = { 'data-action': action };
      for (const [name, value] of Object.entries(attrs)) values[`data-${name}`] = String(value);
      api.handleAction(action, {
        disabled: false,
        focus: () => { view.focused = values; },
        getAttribute: (name) => values[name] ?? null,
        hasAttribute: (name) => name in values,
      });
    },
  };
}

function finishDeal(game) {
  while (game.state.dealIdx < game.state.players.length) {
    game.act('deal-reveal');
    game.act('deal-next');
  }
  game.act('start');
}

const standardRoles = ['狼人', '狼人', '女巫', '预言家', '猎人', '平民', '平民', '平民'];
const kingRoles = ['白狼王', ...standardRoles.slice(1)];

test('werewolf theme names the next action consistently and preserves the shared preference', () => {
  const layout = readFileSync(path.join(root, '_layouts/werewolf.html'), 'utf8');
  assert.match(layout, /include tool-header\.html[\s\S]*assets\/js\/main\.js/);
  const label = {};
  let theme = 'light';
  const attrs = {}, listeners = {};
  const themeButton = {
    dataset: { lightAction: '切换为浅色模式', darkAction: '切换为深色模式', lightLabel: '浅色', darkLabel: '深色' },
    querySelector: sel => sel === 'use' ? { setAttribute() {} } : label,
    setAttribute(name, value) { attrs[name] = value; },
    addEventListener(type, listener) { listeners[type] = listener; },
  };
  const themeRoot = {
    getAttribute: () => theme,
    setAttribute(name, value) { assert.equal(name, 'data-bs-theme'); theme = value; },
  };
  const themeStorage = memoryStorage();
  const context = vm.createContext({
    document: { documentElement: themeRoot, addEventListener() {}, getElementById: () => themeButton },
    localStorage: themeStorage,
  });
  vm.runInContext(readFileSync(path.join(root, 'assets/js/main.js'), 'utf8'), context);
  context.init_theme_toggle_btn();
  assert.equal(attrs['aria-label'], '切换为深色模式');
  listeners.click();
  assert.equal(theme, 'dark');
  assert.equal(label.textContent, '浅色');
  assert.equal(attrs['aria-label'], '切换为浅色模式');
  assert.equal(attrs.title, '切换为浅色模式');
  assert.equal(themeStorage.getItem('site-theme'), 'dark');
});

test('dealing hides each identity until revealed and hands a hidden screen back to the host', () => {
  const game = setup();
  game.act('count', { count: 6 });
  game.act('deal');
  assert.doesNotMatch(game.view.innerHTML, /class="wf-deal-(role|camp)"/);
  game.act('deal-next');
  game.act('start');
  assert.equal(game.state.dealIdx, 0);
  assert.equal(game.state.step, 'deal');
  game.act('deal-reveal');
  assert.match(game.view.innerHTML, /class="wf-deal-role"/);
  game.act('deal-next');
  assert.equal(game.state.dealIdx, 1);
  assert.doesNotMatch(game.view.innerHTML, /class="wf-deal-(role|camp)"/);
  game.act('deal-prev');
  assert.equal(game.state.dealIdx, 0);
  assert.doesNotMatch(game.view.innerHTML, /class="wf-deal-(role|camp)"/);
  for (let i = 0; i < 6; i++) { game.act('deal-reveal'); game.act('deal-next'); }
  assert.match(game.view.innerHTML, /身份已全部隐藏，请交还主持人/);
  assert.doesNotMatch(game.view.innerHTML, /class="wf-deal-(role|camp)"/);
  game.act('start');
  assert.equal(game.state.step, 'game');
});

test('refresh offers to resume dealing without reshuffling or revealing the current identity', () => {
  const first = setup();
  first.act('count', { count: 6 }); first.act('deal');
  first.act('deal-reveal'); first.act('deal-next'); first.act('deal-reveal');
  const players = JSON.stringify(first.state.players);
  const reload = setup(null, { storage: first.storage });
  assert.match(reload.view.innerHTML, /发现未完成的发牌/);
  assert.doesNotMatch(reload.view.innerHTML, /class="wf-deal-role"/);
  reload.act('deal');
  assert.equal(reload.state.step, 'setup', 'recovery prompt blocks starting another deal');
  reload.act('resume');
  assert.equal(reload.state.dealIdx, 1);
  assert.equal(JSON.stringify(reload.state.players), players);
  assert.doesNotMatch(reload.view.innerHTML, /class="wf-deal-role"/);
});

test('resume preserves rules, spent potions, night actions, log and remaining time, with the timer paused', () => {
  const first = setup();
  first.act('rule', { variant: 'witch_double_use', option: 'allow_double' });
  first.act('deal'); finishDeal(first);
  const civilian = first.state.players.find((p) => p.camp === '民').idx;
  first.act('night-target', civilian);
  first.act('witch', { opt: 'save' });
  first.act('witch', { opt: 'none' });
  first.tick(17);
  const before = JSON.stringify(first.state);
  const reload = setup(null, { storage: first.storage });
  assert.match(reload.view.innerHTML, /主持人继续对局/);
  assert.doesNotMatch(reload.view.innerHTML, /玩家 · 身份/);
  reload.act('resume');
  assert.equal(JSON.stringify(reload.state), before);
  assert.equal(reload.state.game.witchGlobal.healUsed, true);
  assert.match(reload.view.innerHTML, /继续计时/);
  reload.tick(10);
  assert.equal(JSON.parse(first.storage.getItem(sessionKey)).timerRemain, 43);
  reload.act('timer', { op: 'toggle' }); reload.tick(1);
  assert.equal(JSON.parse(first.storage.getItem(sessionKey)).timerRemain, 42);
});

test('resume preserves a pending hunter settlement and does not restart ordinary game time', () => {
  const first = setup(); first.act('deal'); finishDeal(first);
  const hunter = first.state.players.find((p) => p.role === '猎人').idx;
  const civilian = first.state.players.find((p) => p.camp === '民').idx;
  first.act('night-target', civilian);
  first.act('witch', { opt: 'none' });
  first.act('night-seer', civilian);
  first.act('night-next');
  first.act('day-exile', hunter);
  const before = JSON.stringify(first.state);
  const reload = setup(null, { storage: first.storage }); reload.act('resume');
  assert.equal(JSON.stringify(reload.state), before);
  assert.equal(reload.state.game.pending, 'hunter');
  assert.match(reload.view.innerHTML, /data-action="hunter-shot"/);
  reload.act('hunter-pass');
  assert.equal(reload.state.game.pending, null);
  assert.equal(reload.state.game.round, 2);
});

test('destructive actions cancel without losing state; confirmed resets clear stored identities', () => {
  let confirmed = false;
  const game = setup(null, { confirm: () => confirmed });
  game.act('deal'); game.act('deal-reveal'); game.act('deal-next');
  const before = game.storage.getItem(sessionKey);
  for (const action of ['deal', 'deal-prev', 'reset']) {
    game.act(action);
    assert.equal(game.storage.getItem(sessionKey), before, action);
  }
  confirmed = true;
  game.act('deal'); assert.equal(game.state.dealIdx, 0);
  assert.doesNotMatch(game.view.innerHTML, /class="wf-deal-role"/);
  const reload = setup(null, { storage: game.storage, confirm: () => confirmed });
  confirmed = false; reload.act('reset');
  assert.match(reload.view.innerHTML, /发现未完成的发牌/);
  confirmed = true; reload.act('reset');
  assert.equal(game.storage.getItem(sessionKey), null);
  assert.equal(reload.state.players.length, 0);
  assert.equal(reload.state.game, null);
});

test('a finished game clears its recovery snapshot', () => {
  const game = setup(); game.act('deal'); finishDeal(game);
  game.state.players.filter((p) => p.camp === '狼').forEach((p) => { p.alive = false; });
  game.renderGame(); game.saveSession();
  assert.equal(game.state.game.winner, 'good');
  assert.equal(game.storage.getItem(sessionKey), null);
});

test('corrupt or incompatible saved games fall back to setup without exposing identities', () => {
  const first = setup(); first.act('deal'); finishDeal(first);
  const snapshot = first.storage.getItem(sessionKey);
  const badValues = ['{', '{}'];
  for (const change of [
    (s) => { s.version = 99; },
    (s) => { s.state.players[0].role = 'unknown'; },
    (s) => { s.state.game.night.wolfTarget = 999; },
    (s) => { s.state.game.pendingQueue = [{}]; },
    (s) => { s.timerRemain = -1; },
  ]) {
    const broken = JSON.parse(snapshot); change(broken); badValues.push(JSON.stringify(broken));
  }
  for (const raw of badValues) {
    const storage = memoryStorage(); storage.setItem(sessionKey, raw);
    const reload = setup(null, { storage });
    assert.equal(reload.state.step, 'setup');
    assert.match(reload.view.innerHTML, /选择本局人数/);
    assert.match(reload.status.textContent, /无法读取/);
    assert.equal(storage.getItem(sessionKey), null);
  }
});

test('blocked browser storage leaves the game usable and reports that progress cannot be saved', () => {
  const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); }, removeItem() {} };
  const game = setup(null, { storage });
  game.act('deal'); finishDeal(game);
  assert.equal(game.state.step, 'game');
  assert.match(game.status.textContent, /无法保存本局/);
});

test('setup changes preserve the matching control focus and expose the selected option', () => {
  const game = setup();
  for (const [action, attrs, key, expected] of [
    ['count', { count: 8 }, 'data-count', '8'],
    ['option', { idx: 1 }, 'data-idx', '1'],
    ['rule', { variant: 'witch_double_use', option: 'allow_double' }, 'data-option', 'allow_double'],
  ]) {
    game.act(action, attrs);
    assert.equal(game.view.focused[key], expected);
    assert.equal(game.view.focused['aria-pressed'], 'true');
  }
  game.act('deal');
  assert.equal(game.view.focused, '[data-stage-title]');
});

function witchTurn(rule = 'allow_double') {
  const game = setup(standardRoles);
  game.state.ruleSettings.witch_double_use = rule;
  game.state.game.night.idx = game.state.game.night.order.indexOf('女巫');
  game.state.game.night.wolfTarget = 5;
  return game;
}

function actor(game) {
  const night = game.state.game.night;
  return night.order[night.idx];
}

function assertNoWinner(game) {
  assert.equal(game.state.game.winner, null);
  assert.equal(game.winner.open, false);
}

test('every recommended configuration and advanced board can start without declaring a winner', () => {
  for (const [count, options] of Object.entries(data.recommend)) {
    options.forEach((option, idx) => {
      const game = setup();
      game.act('count', { count });
      game.act('option', idx);
      game.act('deal');
      finishDeal(game);
      assert.equal(game.state.players.length, Number(count), `${count} / ${option.name}`);
      assert.equal(game.checkWin(), null, `${count} / ${option.name}`);
      assertNoWinner(game);
      const reload = setup(null, { storage: game.storage }); reload.act('resume');
      assert.equal(JSON.stringify(reload.state), JSON.stringify(game.state), `${count} / ${option.name}: resume`);
    });
  }
  for (const board of data.boards) {
    const game = setup();
    game.act('count', { count: board.players });
    game.act('board', { board: board.id });
    game.act('deal');
    finishDeal(game);
    assert.equal(game.state.players.length, board.players, board.id);
    assert.equal(game.checkWin(), null, board.id);
    assertNoWinner(game);
    const reload = setup(null, { storage: game.storage }); reload.act('resume');
    assert.equal(JSON.stringify(reload.state), JSON.stringify(game.state), `${board.id}: resume`);
  }
});

test('victory follows elimination of all wolves, all gods, or all villagers, not parity', () => {
  assert.equal(setup(['狼人', '狼人', '女巫', '平民']).checkWin(), null);
  assert.equal(setup(['狼人', '平民', '平民', '平民']).checkWin(), 'wolf');
  assert.equal(setup(['狼人', '女巫', '预言家', '猎人']).checkWin(), 'wolf');
  assert.equal(setup(['女巫', '平民']).checkWin(), 'good');
});

for (const mode of ['active', 'exiled']) {
  test(`white wolf king ${mode} explosion eliminates both players once`, () => {
    const game = setup(kingRoles);
    game.state.game.phase = 'day';
    if (mode === 'active') game.act('wolf-explode');
    else {
      game.act('day-exile', 0);
      game.act('langwang_exile_explode');
    }
    game.act(mode === 'active' ? 'explode-target' : 'langwang_exile_target', 5);
    assert.equal(game.state.players[0].alive, false);
    assert.equal(game.state.players[5].alive, false);
    assert.equal(game.state.game.pending, null);
    assert.equal(game.state.game.phase, 'night');
    assert.equal(game.state.game.round, 2);
    const settled = JSON.stringify(game.state);
    game.act(mode === 'active' ? 'explode-target' : 'langwang_exile_target', 6);
    assert.equal(JSON.stringify(game.state), settled, 'replayed target selection must have no effect');
  });
}

for (const order of ['heal-first', 'poison-first']) {
  test(`allow_double permits both potions in ${order} order`, () => {
    const game = witchTurn();
    const heal = () => game.act('witch', { opt: 'save' });
    const poison = () => {
      game.act('witch', { opt: 'poison' });
      game.act('witch-poison', 0);
    };
    const first = order === 'heal-first' ? heal : poison;
    const second = order === 'heal-first' ? poison : heal;
    first();
    assert.equal(actor(game), '女巫');
    assert.equal(game.state.game.night.witchPhase, 'choose');
    second();
    assert.equal(actor(game), '预言家');
    assert.equal(game.state.game.witchGlobal.healUsed, true);
    assert.equal(game.state.game.witchGlobal.poisonUsed, true);
    game.endNight();
    assert.equal(game.state.players[5].alive, true, 'wolf target was healed');
    assert.equal(game.state.players[0].alive, false, 'poison target died');
  });

  test(`no_double ends the witch turn after ${order === 'heal-first' ? 'healing' : 'poisoning'}`, () => {
    const game = witchTurn('no_double');
    if (order === 'heal-first') game.act('witch', { opt: 'save' });
    else {
      game.act('witch', { opt: 'poison' });
      game.act('witch-poison', 0);
    }
    assert.equal(actor(game), '预言家');
    const settled = JSON.stringify(game.state);
    game.act('witch', { opt: order === 'heal-first' ? 'poison' : 'save' });
    game.act('witch-poison', 1);
    assert.equal(JSON.stringify(game.state), settled, 'witch actions cannot run in the seer turn');
  });
}

test('allow_double can finish after using one potion, and used potions cannot be reused', () => {
  const game = witchTurn();
  game.act('witch', { opt: 'save' });
  const healed = JSON.stringify(game.state);
  game.act('witch', { opt: 'save' });
  assert.equal(JSON.stringify(game.state), healed, 'healing cannot be repeated');
  game.act('witch', { opt: 'none' });
  assert.equal(actor(game), '预言家');
  game.act('night-seer', 0);
  game.act('night-next');
  game.act('day-skip');
  game.act('night-target', 6);
  assert.equal(actor(game), '女巫');
  const nextNight = JSON.stringify(game.state);
  game.act('witch', { opt: 'save' });
  assert.equal(JSON.stringify(game.state), nextNight, 'healing stays spent on later nights');
  game.act('witch', { opt: 'poison' });
  game.act('witch-poison', 0);
  assert.equal(game.state.game.witchGlobal.poisonUsed, true);
  const poisoned = JSON.stringify(game.state);
  game.act('witch-poison', 1);
  assert.equal(JSON.stringify(game.state), poisoned, 'poison cannot be repeated');
});

test('witch self-save rules agree in the controls and action handler during a double-potion turn', () => {
  const scenarios = [
    ['no_self_save', 1, false],
    ['no_self_save', 2, false],
    ['first_night_only', 1, true],
    ['first_night_only', 2, false],
    ['always_self_save', 1, true],
    ['always_self_save', 2, true],
  ];
  for (const [rule, round, allowed] of scenarios) {
    const game = witchTurn();
    game.state.ruleSettings.witch_self_save = rule;
    game.state.game.round = round;
    game.state.game.night.wolfTarget = 2;
    game.renderGame();
    const saveButton = game.view.innerHTML.match(/<button\b[^>]*data-action="witch"[^>]*data-opt="save"[^>]*>/);
    assert.ok(saveButton, `${rule}, round ${round}: save control exists`);
    assert.equal(/\bdisabled\b/.test(saveButton[0]), !allowed, `${rule}, round ${round}: disabled state`);
    game.act('witch', { opt: 'save' });
    assert.equal(game.state.game.witchGlobal.healUsed, allowed, `${rule}, round ${round}: action result`);
    assert.equal(actor(game), '女巫', 'the remaining poison action is still available');
    game.act('witch', { opt: 'poison' });
    game.act('witch-poison', 0);
    if (actor(game) === '女巫') game.act('witch', { opt: 'none' });
    assert.equal(actor(game), '预言家');
    game.endNight();
    assert.equal(game.state.players[2].alive, allowed, `${rule}, round ${round}: survival result`);
    assert.equal(game.state.players[0].alive, false, 'the poison action still resolves');
  }
});

for (const death of ['wolf', 'poison-can-shoot', 'poison-no-shoot']) {
  test(`night hunter death resolves ${death} according to the selected rule`, () => {
    const game = setup(standardRoles);
    if (death === 'wolf') game.state.game.night.wolfTarget = 4;
    else {
      game.state.ruleSettings.hunter_poisoned = death === 'poison-can-shoot' ? 'can_shoot' : 'no_shoot';
      game.state.game.night.witch.poisonTarget = 4;
      game.state.game.witchGlobal.poisonUsed = true;
    }
    game.endNight();
    assert.equal(game.state.players[4].alive, false);
    if (death === 'poison-no-shoot') {
      assert.equal(game.state.game.pending, null);
      assert.doesNotMatch(game.view.innerHTML, /data-action="hunter-shot"/);
    } else {
      assert.equal(game.state.game.pending, 'hunter');
      assert.match(game.view.innerHTML, /data-action="hunter-shot"/);
      game.act('hunter-shot', 0);
      assert.equal(game.state.players[0].alive, false);
      assert.equal(game.state.game.pending, null);
    }
    assert.equal(game.state.game.phase, 'day');
    assert.equal(game.state.game.round, 1);
    assert.match(game.view.innerHTML, /data-action="day-exile"/);
    assert.match(game.view.innerHTML, /id="wolf-timer">120<\/div>/);
  });
}

test('an exiled hunter finishes the skill before the next night starts', () => {
  const game = setup(standardRoles);
  game.state.game.phase = 'day';
  game.act('day-exile', 4);
  assert.equal(game.state.game.pending, 'hunter');
  game.act('hunter-shot', 0);
  assert.equal(game.state.players[0].alive, false);
  assert.equal(game.state.game.pending, null);
  assert.equal(game.state.game.phase, 'night');
  assert.equal(game.state.game.round, 2);
});

for (const pending of ['hunter', 'idiot', 'langwang', 'langwang_exile']) {
  test(`${pending} pending actions hide ordinary day controls and reject forged transitions`, () => {
    const roles = pending === 'idiot' ? [...standardRoles.slice(0, 4), '白痴', ...standardRoles.slice(5)] : kingRoles;
    const game = setup(roles);
    game.state.game.phase = 'day';
    if (pending === 'langwang') game.act('wolf-explode');
    else game.act('day-exile', pending === 'langwang_exile' ? 0 : 4);
    assert.equal(game.state.game.pending, pending);
    assert.doesNotMatch(game.view.innerHTML, /data-action="day-(skip|exile)"/);
    const before = JSON.stringify(game.state);
    for (const action of ['day-skip', 'day-exile', 'night-target', 'night-next', 'night-seer', 'witch-poison', 'wolf-explode']) {
      game.act(action, 6);
      assert.equal(JSON.stringify(game.state), before, action);
    }
  });
}

test('idiot flip works once per game; a later exile leaves without flipping again', () => {
  const roles = [...standardRoles.slice(0, 4), '白痴', ...standardRoles.slice(5)];
  const game = setup(roles);
  game.state.game.phase = 'day';
  game.act('day-exile', 4);
  assert.equal(game.state.game.pending, 'idiot');
  game.act('idiot', { opt: 'spare' });
  assert.equal(game.state.players[4].alive, true);
  assert.equal(game.state.game.idiotRevealed, true);
  assert.equal(game.state.game.pending, null);
  assert.equal(game.state.game.phase, 'night');
  assert.equal(game.state.game.round, 2);

  // Re-enter day and exile the same player again: flip is spent.
  game.state.game.phase = 'day';
  game.state.game.pending = null;
  game.state.game.pendingResume = null;
  game.act('day-exile', 4);
  assert.equal(game.state.players[4].alive, false);
  assert.equal(game.state.game.pending, null);
  assert.doesNotMatch(game.view.innerHTML, /data-action="idiot"/);
  assert.equal(game.state.game.phase, 'night');
  assert.equal(game.state.game.round, 3);
});

test('idiot can decline the flip and leave without spending the once-per-game skill', () => {
  const roles = [...standardRoles.slice(0, 4), '白痴', ...standardRoles.slice(5)];
  const game = setup(roles);
  game.state.game.phase = 'day';
  game.act('day-exile', 4);
  assert.equal(game.state.game.pending, 'idiot');
  game.act('idiot', { opt: 'pass' });
  assert.equal(game.state.players[4].alive, false);
  assert.equal(game.state.game.idiotRevealed, false);
  assert.equal(game.state.game.pending, null);
  assert.equal(game.state.game.phase, 'night');
  assert.equal(game.state.game.round, 2);
});

test('ordinary day actions are rejected at night, and invalid targets never become player zero', () => {
  const game = setup(standardRoles);
  const before = JSON.stringify(game.state);
  game.act('day-exile', 0);
  game.act('day-skip');
  game.act('night-target');
  game.act('night-target', { idx: 'invalid' });
  game.act('night-target', 99);
  assert.equal(JSON.stringify(game.state), before);
});

test('the last god hunter can resolve a shot before victory is decided', () => {
  const game = setup(['狼人', '猎人', '平民', '平民']);
  game.state.game.night.wolfTarget = 1;
  game.endNight();
  assert.equal(game.state.game.pending, 'hunter');
  assertNoWinner(game);
  game.act('hunter-shot', 0);
  assert.equal(game.state.game.pending, null);
  assert.equal(game.state.game.winner, 'good');
  assert.match(game.view.innerHTML, /好人阵营胜利/);
  const finished = JSON.stringify(game.state);
  game.act('day-exile', 2);
  game.act('day-skip');
  assert.equal(JSON.stringify(game.state), finished, 'gameplay stops after victory');
});

test('the last exiled white wolf king resolves the optional explosion before victory', () => {
  const game = setup(['白狼王', '女巫', '平民', '平民']);
  game.state.game.phase = 'day';
  game.act('day-exile', 0);
  assert.equal(game.state.players[0].alive, false);
  assert.equal(game.state.game.pending, 'langwang_exile');
  assertNoWinner(game);
  game.act('langwang_exile_explode');
  game.act('langwang_exile_target', 2);
  assert.equal(game.state.players[2].alive, false);
  assert.equal(game.state.game.pending, null);
  assert.equal(game.state.game.winner, 'good');
});

test('a hunter can decline the shot and resume the interrupted phase', () => {
  for (const death of ['night', 'exile']) {
    const game = setup(standardRoles);
    if (death === 'night') {
      game.state.game.night.wolfTarget = 4;
      game.endNight();
    } else {
      game.state.game.phase = 'day';
      game.act('day-exile', 4);
    }
    game.act('hunter-pass');
    assert.equal(game.state.game.pending, null);
    assert.equal(game.state.game.phase, death === 'night' ? 'day' : 'night');
    assert.equal(game.state.game.round, death === 'night' ? 1 : 2);
  }
});

test('simultaneous last-wolf poisoning and hunter death finish the hunter action before victory', () => {
  const game = setup(['狼人', '女巫', '猎人', '平民', '平民']);
  game.state.game.night.wolfTarget = 2;
  game.state.game.night.witch.poisonTarget = 0;
  game.state.game.witchGlobal.poisonUsed = true;
  game.endNight();
  assert.equal(game.state.players[0].alive, false);
  assert.equal(game.state.players[2].alive, false);
  assert.equal(game.state.game.pending, 'hunter');
  assertNoWinner(game);
  game.act('hunter-shot', 3);
  assert.equal(game.state.players[3].alive, false);
  assert.equal(game.state.game.pending, null);
  assert.equal(game.state.game.winner, 'good');
  assert.match(game.view.innerHTML, /好人阵营胜利/);
});

for (const rule of ['no_shoot', 'can_shoot']) {
  test(`a hunter hit by both wolves and poison dies once and follows ${rule}`, () => {
    const game = setup(standardRoles);
    game.state.ruleSettings.hunter_poisoned = rule;
    game.state.game.night.wolfTarget = 4;
    game.state.game.night.witch.poisonTarget = 4;
    game.state.game.witchGlobal.poisonUsed = true;
    game.endNight();
    assert.equal(game.state.players[4].alive, false);
    assert.equal(game.state.game.deaths.length, 1);
    assert.equal(game.state.game.deaths[0], 4);
    assert.equal(game.state.game.pendingQueue.length, 0, 'there is no duplicate hunter action queued');
    if (rule === 'can_shoot') {
      assert.equal(game.state.game.pending, 'hunter');
      game.act('hunter-shot', 0);
      assert.equal(game.state.players[0].alive, false);
    } else {
      assert.doesNotMatch(game.view.innerHTML, /data-action="hunter-shot"/);
    }
    assert.equal(game.state.game.pending, null);
    assert.equal(game.state.game.phase, 'day');
    assert.equal(game.state.game.round, 1);
    const settled = JSON.stringify(game.state);
    game.act('hunter-shot', 1);
    assert.equal(JSON.stringify(game.state), settled, 'there is no extra shot after settlement');
  });
}

for (const mode of ['active', 'exiled']) {
  test(`a hunter taken by the white wolf king's ${mode} explosion cannot shoot`, () => {
    const game = setup(kingRoles);
    game.state.game.phase = 'day';
    if (mode === 'active') game.act('wolf-explode');
    else {
      game.act('day-exile', 0);
      game.act('langwang_exile_explode');
    }
    game.act(mode === 'active' ? 'explode-target' : 'langwang_exile_target', 4);
    assert.equal(game.state.players[0].alive, false);
    assert.equal(game.state.players[4].alive, false);
    assert.equal(game.state.game.pending, null);
    assert.equal(game.state.game.pendingQueue.length, 0);
    assert.doesNotMatch(game.view.innerHTML, /data-action="hunter-shot"/);
    assert.equal(game.state.game.phase, 'night');
    assert.equal(game.state.game.round, 2);
    const settled = JSON.stringify(game.state);
    game.act('hunter-shot', 1);
    assert.equal(JSON.stringify(game.state), settled);
  });
}

for (const rule of ['exile_explode', 'exile_no_explode']) {
  test(`an exiled white wolf king leaves alone when explosion is declined or disallowed: ${rule}`, () => {
    const game = setup(kingRoles);
    game.state.ruleSettings.langwang_exile = rule;
    game.state.game.phase = 'day';
    game.act('day-exile', 0);
    if (rule === 'exile_explode') {
      assert.equal(game.state.game.pending, 'langwang_exile');
      game.act('langwang_exile_pass');
    }
    assert.equal(game.state.players[0].alive, false);
    assert.ok(game.state.players.slice(1).every((player) => player.alive));
    assert.equal(game.state.game.pending, null);
    assert.equal(game.state.game.phase, 'night');
    assert.equal(game.state.game.round, 2);
    assertNoWinner(game);
  });
}

function snapshotOf(game) {
  return JSON.parse(game.storage.getItem(sessionKey));
}

function startBoard({ count = 12, option = 0, board, ...options } = {}) {
  const game = setup(null, options);
  game.act('count', { count });
  if (board) game.act('board', { board });
  else game.act('option', option);
  game.act('deal');
  finishDeal(game);
  return game;
}

function finishFirstNight(game, expected) {
  const civilian = game.state.players.find((p) => p.camp === '民').idx;
  for (const [i, role] of expected.entries()) {
    assert.equal(actor(game), role);
    assert.ok(game.view.innerHTML.includes(`${role} · 行动（${i + 1}/${expected.length}）`));
    if (role === '狼人' || role === '守卫') game.act('night-target', civilian);
    else if (role === '女巫') game.act('witch', { opt: 'none' });
    else {
      game.act('night-seer', civilian);
      game.act('night-next');
    }
  }
  assert.equal(game.state.game.phase, 'day');
  assert.equal(game.state.game.night.idx, expected.length);
}

test('the host script, rule controls, live turns and daytime recovery agree for all 24 decks', () => {
  const decks = Object.entries(data.recommend).flatMap(([count, options]) =>
    options.map((deck, option) => ({ count, option, deck })));
  for (const deck of data.boards) decks.push({ count: deck.players, board: deck.id, deck });
  assert.equal(decks.length, 24);
  for (const { count, option, board, deck } of decks) {
    const game = setup();
    game.act('count', { count });
    if (board) game.act('board', { board });
    else game.act('option', option);
    const roles = [...deck.gods, ...(deck.wolves || ['狼人']), '平民'];
    const expected = ['守卫', '狼人', '女巫', '预言家'].filter((r) => roles.includes(r));
    const html = game.view.innerHTML;
    const script = html.slice(html.indexOf('本局规则（主持人宣读）'));
    assert.ok(script.includes(expected.join(' → ')));
    for (const role of Object.keys(data.roles)) {
      if (!roles.includes(role)) assert.ok(!script.includes(role), `unexpected role ${role} in ${count} / ${board || option}`);
    }
    const variants = {
      witch_self_save: roles.includes('女巫'),
      witch_double_use: roles.includes('女巫'),
      guard_witch_conflict: roles.includes('守卫') && roles.includes('女巫'),
      hunter_poisoned: roles.includes('猎人') && roles.includes('女巫'),
      langwang_exile: roles.includes('白狼王'),
    };
    for (const rv of data.rule_variants) {
      assert.equal(html.includes(`data-variant="${rv.id}"`), variants[rv.id]);
      assert.equal(html.includes(rv.options.find((o) => o.default).rule), variants[rv.id]);
    }
    game.act('deal');
    finishDeal(game);
    finishFirstNight(game, expected);
    const reload = setup(null, { storage: game.storage });
    assert.match(reload.view.innerHTML, /恢复点.*第 1 天/);
    reload.act('resume');
    assert.equal(reload.state.game.phase, 'day');
    assert.equal(reload.state.game.night.idx, expected.length);
  }
});

test('later nights remove eliminated actors without renumbering a settled night on refresh', () => {
  const game = startBoard({ board: 'guard_12' });
  finishFirstNight(game, ['守卫', '狼人', '女巫', '预言家']);
  game.act('day-exile', game.state.players.find((p) => p.role === '守卫').idx);
  assert.equal(actor(game), '狼人');
  assert.match(game.view.innerHTML, /狼人 · 行动（1\/3）/);
  const reload = setup(null, { storage: game.storage });
  reload.act('resume');
  assert.deepEqual(Array.from(reload.state.game.night.order), ['狼人', '女巫', '预言家']);
  reload.act('night-target', reload.state.players.find((p) => p.role === '女巫').idx);
  reload.act('witch', { opt: 'none' });
  reload.act('night-seer', reload.state.players.find((p) => p.camp === '狼').idx);
  reload.act('night-next');
  assert.equal(reload.state.game.night.idx, 3);
  const day = setup(null, { storage: reload.storage });
  day.act('resume');
  day.act('day-skip');
  assert.match(day.view.innerHTML, /狼人 · 行动（1\/2）/);
});

test('finished rounds use a modal with a separate action row, wrap keyboard focus and return to setup', () => {
  const layout = readFileSync(path.join(root, '_layouts/werewolf.html'), 'utf8');
  assert.match(layout, /<main\b[^>]*id="main-content"[^>]*tabindex="-1"/);
  assert.match(layout, /<dialog id="wolf-winner"[^>]*aria-labelledby="wolf-winner-title"[^>]*>[\s\S]*?id="wolf-winner-scroll"[^>]*tabindex="0" autofocus>[\s\S]*?id="wolf-winner-log"[^>]*><\/ol>\s*<\/div>\s*<form method="dialog" class="wf-winner-actions">/);
  const game = startBoard();
  for (let i = 0; i < 120; i++) game.state.game.log.push({ t: `<${i}>`, stage: 'night' });
  for (const p of game.state.players) if (p.camp === '狼') p.alive = false;
  game.renderGame();
  game.saveSession();
  assert.equal(game.winner.open, true);
  assert.equal(game.view.focused, 'winner-scroll');
  assert.equal(game.outcome.textContent, '好人阵营胜利');
  assert.equal((game.winnerLog.innerHTML.match(/<li>/g) || []).length, 120);
  assert.ok(game.winnerLog.innerHTML.includes('&lt;119&gt;'));
  assert.doesNotMatch(game.view.innerHTML, /data-action="(?:timer|reset|day-exile|night-target)"/);
  const [first, , last] = game.winner.controls;
  assert.equal(game.winner.tab(first, true), true);
  assert.equal(game.view.focused, 'again');
  assert.equal(game.winner.tab(last, false), true);
  assert.equal(game.view.focused, 'winner-scroll');
  game.act('again');
  assert.equal(game.state.step, 'game', 'background controls are inert');
  game.winner.close();
  assert.equal(game.view.focused, '[data-action="result"]');
  game.act('result');
  assert.equal(game.winner.open, true);
  game.winner.close('again');
  assert.equal(game.state.step, 'setup');
  assert.equal(game.view.focused, '[data-stage-title]');
  assert.equal(game.storage.getItem(sessionKey), null);
});

for (const mode of ['poison', 'active', 'exiled']) {
  test(`${mode} target selection can be cancelled before or after a pick, resumed and committed exactly once`, () => {
    const game = startBoard({ board: mode === 'poison' ? undefined : 'langwang_12', deferConfirm: true });
    const seats = game.state.players.filter((p) => p.camp === '民').map((p) => p.idx);
    const king = game.state.players.find((p) => p.role === '白狼王')?.idx;
    if (mode === 'poison') game.act('night-target', seats[0]);
    else finishFirstNight(game, ['守卫', '狼人', '女巫', '预言家']);
    if (mode === 'exiled') game.act('day-exile', king);
    const choose = (instance) => {
      if (mode === 'poison') instance.act('witch', { opt: 'poison' });
      else instance.act(mode === 'active' ? 'wolf-explode' : 'langwang_exile_explode');
    };
    const target = mode === 'poison' ? 'witch-poison' : mode === 'active' ? 'explode-target' : 'langwang_exile_target';
    game.tick(7);
    const before = JSON.stringify(game.state);
    const remaining = snapshotOf(game).timerRemain;
    choose(game);
    assert.match(game.view.innerHTML, /取消并返回/);
    game.tick(4);
    game.act('timer', { op: 'restart' });
    game.act('cancel-target');
    assert.equal(JSON.stringify(game.state), before);
    assert.equal(snapshotOf(game).timerRemain, remaining);
    game.tick();
    assert.equal(snapshotOf(game).timerRemain, remaining - (mode === 'exiled' ? 0 : 1));
    if (mode !== 'exiled') game.act('timer', { op: 'toggle' });
    choose(game);
    const selecting = JSON.stringify(game.state);
    game.act(target, seats[1]);
    assert.equal(game.dialog.open, true);
    assert.ok(game.confirmMessage.textContent.includes(`玩家${seats[1] + 1}`));
    assert.equal(game.confirmSubmit.textContent, mode === 'poison' ? '确认毒人' : '确认自爆');
    game.act(target, seats[2]);
    assert.equal(JSON.stringify(game.state), selecting);
    game.dialog.close('cancel');
    assert.equal(game.view.focused['data-action'], target);
    assert.equal(game.view.focused['data-idx'], String(seats[1]));
    assert.equal(JSON.stringify(game.state), selecting);
    game.act('cancel-target');
    assert.equal(JSON.stringify(game.state), before);
    game.tick(3);
    assert.equal(snapshotOf(game).timerRemain, remaining - (mode === 'exiled' ? 0 : 1));
    choose(game);
    game.act(target, seats[0]);
    const reload = setup(null, { storage: game.storage, deferConfirm: true });
    assert.match(reload.view.innerHTML, /恢复点/);
    assert.doesNotMatch(reload.view.innerHTML, /玩家\d+|女巫|白狼王/);
    reload.act('resume');
    assert.equal(reload.dialog.open, false);
    assert.equal(JSON.stringify(reload.state), selecting);
    reload.act('cancel-target');
    assert.equal(JSON.stringify(reload.state), before);
    choose(reload);
    if (mode !== 'poison') {
      reload.act(target, king);
      assert.equal(reload.dialog.open, false);
    }
    reload.act(target, seats[2]);
    assert.equal(JSON.stringify(reload.state), selecting);
    reload.dialog.close('confirm');
    const g = reload.state.game;
    if (mode === 'poison') {
      assert.equal(g.witchGlobal.poisonUsed, true);
      assert.equal(g.night.witch.poisonTarget, seats[2]);
      assert.equal(actor(reload), '预言家');
    } else {
      assert.equal(g.round, 2);
      assert.equal(reload.state.players[king].alive, false);
      assert.equal(reload.state.players[seats[2]].alive, false);
    }
    assert.equal(g.log.length, JSON.parse(before).game.log.length + 1);
    const committed = JSON.stringify(reload.state);
    reload.dialog.close('confirm');
    reload.act(target, seats[1]);
    reload.act('cancel-target');
    assert.equal(JSON.stringify(reload.state), committed);
  });
}

test('the first save can fail, leave a playable hidden deal and be retried without reshuffling', () => {
  const storage = memoryStorage();
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('unavailable'); };
  const game = setup(null, { storage });
  game.act('deal');
  assert.equal(game.status.warning, true);
  assert.match(game.status.textContent, /当前进度未保存/);
  assert.equal(game.retry.hidden, false);
  assert.equal(storage.getItem(sessionKey), null);
  assert.doesNotMatch(game.view.innerHTML, /class="wf-deal-role"/);
  storage.setItem = setItem;
  game.retry.click();
  assert.equal(game.status.warning, false);
  assert.equal(game.retry.hidden, true);
  const snapshot = snapshotOf(game);
  assert.equal(snapshot.version, 2);
  assert.equal(snapshot.stage, 'deal');
  assert.equal(snapshot.revision, 1);
  assert.equal(JSON.stringify(snapshot.state.players), JSON.stringify(game.state.players));
});

for (const removable of [true, false]) {
  test(`a failed mid-turn save warns until recovery with storage removal ${removable ? 'allowed' : 'blocked'}`, () => {
    const game = startBoard();
    const civilian = game.state.players.find((p) => p.camp === '民').idx;
    game.act('night-target', civilian);
    const old = snapshotOf(game);
    const storage = game.storage;
    const { setItem, removeItem } = storage;
    storage.setItem = () => { throw new Error('quota'); };
    if (!removable) storage.removeItem = () => { throw new Error('blocked'); };
    game.act('witch', { opt: 'save' });
    game.tick(2);
    assert.match(game.status.textContent, /当前进度未保存/);
    assert.equal(game.retry.hidden, false);
    assert.equal(game.state.game.witchGlobal.healUsed, true);
    const reload = setup(null, { storage });
    if (removable) {
      assert.equal(storage.getItem(sessionKey), null);
      assert.match(reload.view.innerHTML, /选择本局人数/);
    } else {
      assert.match(game.status.textContent, /旧记录可能仍在/);
      assert.match(reload.view.innerHTML, /恢复点.*第 1 夜 · 行动 2\/3/);
      assert.match(reload.view.innerHTML, /可能落后/);
      assert.ok(reload.view.innerHTML.includes(`版本 ${old.revision}`));
      assert.ok(reload.view.innerHTML.includes(new Date(old.savedAt).toLocaleString('zh-CN', { hour12: false })));
      assert.equal(reload.state.game, null);
    }
    Object.assign(storage, { setItem, removeItem });
    game.retry.click();
    const current = snapshotOf(game);
    assert.equal(current.revision, old.revision + 1);
    assert.equal(current.state.game.witchGlobal.healUsed, true);
    assert.equal(current.stage, 'night');
    assert.equal(game.retry.hidden, true);
    assert.equal(game.status.warning, false);
    const recovered = setup(null, { storage });
    recovered.act('resume');
    assert.equal(recovered.state.game.witchGlobal.healUsed, true);
    assert.equal(snapshotOf(recovered).revision, current.revision + 1);
  });
}

test('legacy six-player beginner saves warn before resuming the same actor and upgrading the order', () => {
  const game = startBoard({ count: 6, option: 1 });
  game.act('night-target', 0);
  const { state, timerRemain } = snapshotOf(game);
  state.game.night.order = [...data.night_orders.standard];
  state.game.night.idx = state.game.night.order.indexOf('预言家');
  const legacy = JSON.stringify({ version: 1, state, timerRemain });
  game.storage.setItem(sessionKey, legacy);
  const reload = setup(null, { storage: game.storage });
  assert.match(reload.view.innerHTML, /保存时间未知/);
  assert.match(reload.view.innerHTML, /行动 2\/2/);
  assert.equal(game.storage.getItem(sessionKey), legacy);
  reload.act('resume');
  assert.equal(actor(reload), '预言家');
  assert.equal(snapshotOf(reload).version, 2);
  assert.deepEqual(snapshotOf(reload).state.game.night.order, ['狼人', '预言家']);
});

function rejectSnapshots(game, changes) {
  for (const change of changes) {
    const broken = snapshotOf(game);
    change(broken.state.game, broken);
    const storage = memoryStorage();
    storage.setItem(sessionKey, JSON.stringify(broken));
    const reload = setup(null, { storage });
    assert.equal(reload.state.game, null);
    assert.match(reload.status.textContent, /无法读取/, change.toString());
    assert.match(reload.view.innerHTML, /选择本局人数/);
    assert.equal(storage.getItem(sessionKey), null);
  }
}

test('out-of-phase indices, potions, targets, pending skills and invalid checkpoint metadata fail closed', () => {
  const game = startBoard();
  rejectSnapshots(game, [
    (g) => { g.night.idx = g.night.order.length; },
    (g) => { g.night.order.splice(1, 1); },
    (g) => { g.night.witchPhase = 'poison'; },
    (g) => { g.night.wolfTarget = 1; },
    (g) => { g.night.seer.target = 1; },
    (g) => { g.night.witch.saveUsed = true; },
    (g) => { g.pendingResume = 'night'; },
    (g) => { g.explodePick = true; },
    (g) => { g.pendingQueue = [{ kind: 'hunter', idx: 0 }]; },
    (g) => { g.pending = 'hunter'; g.pendingIdx = 0; g.pendingResume = 'day'; },
    (g, s) => { s.stage = 'day'; },
    (g, s) => { s.savedAt = 'unknown'; },
    (g, s) => { s.revision = -1; },
    (g, s) => { s.timerRemain = 61; },
    (g, s) => { s.state.dealIdx--; },
  ]);
  finishFirstNight(game, ['狼人', '女巫', '预言家']);
  rejectSnapshots(game, [
    (g) => { g.night.idx--; },
    (g) => { g.night.idx++; },
    (g) => { g.night.witchPhase = 'poison'; },
    (g) => { g.pending = 'langwang'; g.pendingIdx = 0; g.pendingResume = 'night'; },
  ]);
  game.act('day-exile', game.state.players.find((p) => p.role === '猎人').idx);
  rejectSnapshots(game, [
    (g) => { g.pendingResume = 'day'; },
    (g) => { g.pending = 'idiot'; },
    (g) => { g.pendingIdx = (g.pendingIdx + 1) % 12; },
    (g, s) => { s.state.players[g.pendingIdx].alive = true; },
    (g) => { g.explodePick = true; },
  ]);
});

test('double-use poison picker keeps the already confirmed heal through cancellation and reload', () => {
  const game = setup();
  game.act('rule', { variant: 'witch_double_use', option: 'allow_double' });
  game.act('deal');
  finishDeal(game);
  const civilian = game.state.players.find((p) => p.camp === '民').idx;
  game.act('night-target', civilian);
  game.act('witch', { opt: 'save' });
  const before = JSON.stringify(game.state);
  game.act('witch', { opt: 'poison' });
  rejectSnapshots(game, [
    (g) => { g.witchGlobal.poisonUsed = true; },
    (g, s) => { s.state.ruleSettings.witch_double_use = 'no_double'; },
  ]);
  const reload = setup(null, { storage: game.storage });
  reload.act('resume');
  reload.act('cancel-target');
  assert.equal(JSON.stringify(reload.state), before);
  reload.act('witch', { opt: 'none' });
  assert.equal(actor(reload), '预言家');
});
