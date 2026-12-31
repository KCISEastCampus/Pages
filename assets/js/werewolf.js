/* ============================================
   狼人杀中控台 — 核心逻辑
   配合 assets/css/werewolf.css 与 _layouts/werewolf.html
   数据来源：window.WEREWOLF_DATA（由 Jekyll 从 _data/werewolf.yml 注入）
   ============================================ */
(function () {
  'use strict';

  const DATA = window.WEREWOLF_DATA || {};
  const RECOMMEND = DATA.recommend || {};
  const ROLES = DATA.roles || {};
  const NIGHT_ORDERS = DATA.night_orders || {};
  const BOARDS = DATA.boards || [];
  const RULE_VARIANTS = DATA.rule_variants || [];

  // 从规则变体中提取默认选项
  function getDefaultRuleSettings() {
    const settings = {};
    RULE_VARIANTS.forEach((rv) => {
      const def = rv.options.find((o) => o.default) || rv.options[0];
      settings[rv.id] = def ? def.id : null;
    });
    return settings;
  }

  const view = document.getElementById('wolf-view');
  if (!view) return;

  /* ---------- 工具 ---------- */
  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function campOf(role) {
    return (ROLES[role] && ROLES[role].camp) || '民';
  }
  function icon(name) {
    const sprite = view.dataset?.icons || '/assets/images/icons.svg';
    return `<svg class="icon" aria-hidden="true" focusable="false"><use href="${sprite}#${name}"></use></svg>`;
  }
  function roleText(role) {
    return (ROLES[role] && ROLES[role].text) || '';
  }
  function campBadge(camp) {
    const cls = camp === '狼' ? 'wolf' : camp === '神' ? 'god' : 'villager';
    const label = camp === '狼' ? '狼人阵营' : camp === '神' ? '神职' : '平民';
    return `<span class="wf-badge ${cls}">${label}</span>`;
  }
  function roleAbbr(role) {
    const map = { '狼人': '狼', '白狼王': '王', '预言家': '预', '女巫': '女', '猎人': '猎', '守卫': '守', '白痴': '白', '平民': '民', '丘比特': '丘' };
    return map[role] || role.charAt(0);
  }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /* ---------- 全局状态 ---------- */
  const state = {
    step: 'setup',        // setup | deal | game
    count: 12,
    board: null,          // { id, name, wolf, gods, villager, nightOrder }
    options: [],          // 当前人数的可选配置方案（平衡方向）
    optionIdx: 0,
    roles: [],            // 角色池
    players: [],          // [{ idx, name, role, camp, alive }]
    dealIdx: 0,
    game: null,
    ruleSettings: getDefaultRuleSettings(),  // 规则变体选项
  };
  const SESSION_KEY = 'werewolf-session-v1';
  let savedSession = null;
  let revision = 0;
  let dealRevealed = false;
  const confirmDialog = document.getElementById('wolf-confirm');
  const winnerDialog = document.getElementById('wolf-winner');
  const status = document.getElementById('wolf-save-status');
  const defaultStatus = status.textContent;
  const retryButton = document.getElementById('wolf-retry');
  let pendingConfirmation = null;
  confirmDialog.addEventListener('close', () => {
    const pending = pendingConfirmation;
    pendingConfirmation = null;
    if (!pending) return;
    if (confirmDialog.returnValue === 'confirm') handleAction(pending.action, pending.el, true);
    else pending.el.focus();
  });

  // 原生模态层负责隔离背景。到达首尾时也让 Tab 留在对话框内。
  for (const dialog of [confirmDialog, winnerDialog]) {
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const controls = dialog.querySelectorAll('[tabindex="0"], button:not(:disabled)');
      const first = controls[0], last = controls[controls.length - 1];
      if (event.target === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    });
  }

  function storageMessage(message = defaultStatus, retry = false) {
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle('warning', message !== defaultStatus);
    retryButton.hidden = !retry;
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
      return true;
    } catch {
      // 有些浏览器只允许覆盖。尽量让上一份记录无法再被当作有效恢复点。
      try { sessionStorage.setItem(SESSION_KEY, ''); return true; }
      catch { return false; }
    }
  }

  function saveSession() {
    if (savedSession) return;
    if (state.step === 'setup' || state.game?.winner) {
      revision = 0;
      if (!clearSession()) storageMessage('无法清除旧记录。请关闭此标签页，避免误用此前的恢复点。');
      else storageMessage();
      return;
    }
    const { step, count, optionIdx, players, dealIdx, game, ruleSettings } = state;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        version: 2, revision: revision + 1, savedAt: Date.now(), stage: game?.phase || step,
        state: { step, count, boardId: state.board.id, optionIdx, players, dealIdx, game, ruleSettings },
        timerRemain,
      }));
      revision++;
      if (!retryButton.hidden || status.textContent !== defaultStatus) storageMessage();
    } catch {
      const warning = clearSession() ? '刷新或关闭页面会丢失进度。' : '旧记录可能仍在，刷新后可能回到较早进度。';
      storageMessage(`浏览器无法保存本局，当前进度未保存。${warning}请保留此页面。`, true);
    }
  }

  retryButton.addEventListener('click', () => {
    saveSession();
    if (retryButton.hidden) view.querySelector('[data-stage-title]')?.focus();
  });

  function validPending(s) {
    const g = s.game;
    // 当前牌组每个技能角色至多一人，写入快照时同步队列已取出唯一待决项。
    if (!Array.isArray(g.pendingQueue) || g.pendingQueue.length || typeof g.explodePick !== 'boolean') return false;
    if (g.pending === null) {
      return g.pendingIdx === null && g.pendingResume === null && !g.explodePick && !checkWin(s.players);
    }
    if (g.phase !== 'day' || !Number.isInteger(g.pendingIdx) || (g.explodePick && g.pending !== 'langwang_exile')) return false;
    const p = s.players[g.pendingIdx];
    if (!p) return false;
    const exiled = g.lastExiled === p.idx && g.pendingResume === 'night' && !g.deaths.includes(p.idx);
    switch (g.pending) {
      case 'hunter':
        return p.role === '猎人' && !p.alive && (exiled || (g.pendingResume === 'day' && g.deaths.includes(p.idx) &&
          (g.night.witch.poisonTarget !== p.idx || s.ruleSettings.hunter_poisoned === 'can_shoot')));
      case 'idiot': return p.role === '白痴' && p.alive && exiled && !g.idiotRevealed;
      case 'langwang': return p.role === '白狼王' && p.alive && g.pendingResume === 'night' && !checkWin(s.players);
      case 'langwang_exile': return p.role === '白狼王' && !p.alive && exiled && s.ruleSettings.langwang_exile === 'exile_explode';
      default: return false;
    }
  }

  function validNight(s, board, legacy) {
    const g = s.game, n = g.night;
    const atNight = g.phase === 'night';
    const order = nightOrderFor(board);
    const active = livingOrder(order, s.players);
    if ((!order.includes('守卫') && (n.guardTarget !== null || g.lastGuardTarget !== null)) ||
        (!order.includes('预言家') && n.seer.target !== null) ||
        (g.idiotRevealed && !board.gods.includes('白痴'))) return false;
    if (!Array.isArray(n.order) || !Number.isInteger(n.idx) || n.idx < 0 ||
        (atNight ? n.idx >= n.order.length : n.idx !== n.order.length)) return false;

    // v1 存的是含缺席、已出局角色的整个模板。仅在能对应到同一行动时迁移。
    if (legacy) {
      if (JSON.stringify(n.order) !== JSON.stringify(nightTemplate(board))) return false;
      const actor = n.order[n.idx];
      n.order = atNight ? active : order;
      n.idx = atNight ? active.indexOf(actor) : order.length;
      if (n.idx < 0) return false;
    }
    // 白天保留昨夜的行动顺序。结算后死亡的角色可以仍在其中。
    const expected = atNight ? active : order.filter((role) => n.order.includes(role));
    if (JSON.stringify(n.order) !== JSON.stringify(expected) || active.some((role) => !n.order.includes(role))) return false;
    const w = n.witch, wg = g.witchGlobal;
    const targets = [n.wolfTarget, n.guardTarget, w.saveTarget, w.poisonTarget, n.seer.target];
    if (!targets.every((i) => i === null || (Number.isInteger(i) && s.players[i] && (!atNight || s.players[i].alive)))) return false;
    const acted = (role) => n.order.includes(role) && n.idx > n.order.indexOf(role);
    const actor = n.order[n.idx];
    if (atNight && (g.deaths.length || (g.round === 1 && s.players.some((p) => !p.alive)))) return false;
    if (acted('狼人') !== (n.wolfTarget !== null) || (n.guardTarget !== null && n.guardTarget === g.lastGuardTarget)) return false;
    if (atNight && acted('守卫') !== (n.guardTarget !== null)) return false;
    if (n.seer.target === null ? n.seer.result !== null :
        n.seer.result !== (s.players[n.seer.target].camp === '狼' ? 'wolf' : 'good')) return false;
    if (atNight && n.seer.target !== null && actor !== '预言家') return false;
    if (g.round === 1 && (wg.healUsed !== w.saveUsed || wg.poisonUsed !== (w.poisonTarget !== null))) return false;
    if (w.saveUsed !== (w.saveTarget !== null) || (w.saveUsed && (!wg.healUsed || w.saveTarget !== n.wolfTarget)) ||
        (w.poisonTarget !== null && !wg.poisonUsed) ||
        (w.saveUsed && w.poisonTarget !== null && s.ruleSettings.witch_double_use !== 'allow_double') ||
        (!order.includes('女巫') && (wg.healUsed || wg.poisonUsed)) ||
        ((w.saveUsed || w.poisonTarget !== null) && actor !== '女巫' && !acted('女巫'))) return false;
    if (actor === '女巫') {
      const available = witchAvailability(s);
      if (available.usedTonight && !available.poison && !available.save) return false;
      if (n.witchPhase === 'poison') return available.poison;
    }
    return n.witchPhase === 'choose';
  }

  function validSession(snapshot) {
    const s = snapshot?.state;
    if (!s || ![1, 2].includes(snapshot.version) || !['deal', 'game'].includes(s.step) ||
        !Number.isInteger(s.count) || !RECOMMEND[s.count] || !Number.isInteger(s.optionIdx) ||
        !RECOMMEND[s.count][s.optionIdx] || !Number.isInteger(s.dealIdx) || s.dealIdx < 0 || s.dealIdx > s.count ||
        !Number.isInteger(snapshot.timerRemain) || snapshot.timerRemain < 0 || snapshot.timerRemain > 120) return false;
    if (snapshot.version === 2 && (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1 ||
        !Number.isSafeInteger(snapshot.savedAt) || snapshot.savedAt <= 0 || !Number.isFinite(new Date(snapshot.savedAt).getTime()) ||
        snapshot.stage !== (s.game?.phase || s.step))) return false;
    const board = s.boardId === 'auto' ? RECOMMEND[s.count][s.optionIdx] : BOARDS.find((b) => b.id === s.boardId && b.players === s.count);
    if (!board || !Array.isArray(s.players) || s.players.length !== s.count ||
        !s.players.every((p, i) => p && p.idx === i && p.name === `玩家${i + 1}` && typeof p.role === 'string' && ROLES[p.role] && p.camp === campOf(p.role) && typeof p.alive === 'boolean') ||
        JSON.stringify(s.players.map((p) => p.role).sort()) !== JSON.stringify(buildRoles(board).sort()) ||
        !s.ruleSettings || !RULE_VARIANTS.every((rv) => rv.options.some((o) => o.id === s.ruleSettings[rv.id]))) return false;
    if (s.step === 'deal') return s.game === null && snapshot.timerRemain === 0 && s.players.every((p) => p.alive);
    const g = s.game, n = g?.night;
    const playerIndex = (v) => Number.isInteger(v) && v >= 0 && v < s.count;
    const target = (v) => v === null || playerIndex(v);
    return !!(g && n && s.dealIdx === s.count && Number.isSafeInteger(g.round) && g.round > 0 && ['day', 'night'].includes(g.phase) &&
      (g.phase !== 'night' || snapshot.timerRemain <= 60) && g.winner === null && typeof g.idiotRevealed === 'boolean' &&
      target(g.lastGuardTarget) && target(g.lastExiled) &&
      Array.isArray(g.deaths) && new Set(g.deaths).size === g.deaths.length && g.deaths.every((i) => playerIndex(i) && !s.players[i].alive) &&
      Array.isArray(g.log) && g.log.every((l) => l && typeof l.t === 'string' && ['day', 'night'].includes(l.stage)) &&
      g.witchGlobal && typeof g.witchGlobal.healUsed === 'boolean' && typeof g.witchGlobal.poisonUsed === 'boolean' &&
      n.witch && typeof n.witch.saveUsed === 'boolean' && n.seer && n.seerConfirmed === false &&
      validNight(s, board, snapshot.version === 1) && validPending(s));
  }

  function readSession() {
    let raw;
    try { raw = sessionStorage.getItem(SESSION_KEY); }
    catch {
      storageMessage('浏览器不允许读取本局进度。可重新配置，游戏中请避免刷新页面。');
      return null;
    }
    if (!raw) return null;
    try {
      const snapshot = JSON.parse(raw);
      if (!validSession(snapshot)) throw new Error('Invalid saved game');
      return snapshot;
    } catch {
      storageMessage('上次进度无法读取或与当前规则不兼容。请重新配置。' + (clearSession() ? '' : '旧记录未清除，请关闭此标签页。'));
      return null;
    }
  }

  function resumeSession() {
    const { state: s, timerRemain: remaining } = savedSession;
    revision = savedSession.version === 2 ? savedSession.revision : 0;
    state.count = s.count;
    buildBoard(s.count);
    applyOption(s.optionIdx);
    if (s.boardId !== 'auto') selectBoard(s.boardId);
    Object.assign(state, { step: s.step, players: s.players, dealIdx: s.dealIdx, game: s.game, ruleSettings: s.ruleSettings });
    savedSession = null;
    dealRevealed = false;
    timerRemain = remaining;
    timerPaused = true;
    render();
    if (state.step === 'game') startTimer(remaining, true);
  }

  function renderResume() {
    const s = savedSession.state;
    const g = s.game;
    const point = !g ? `发牌 · 已完成 ${s.dealIdx}/${s.count}`
      : g.phase === 'night' ? `第 ${g.round} 夜 · 行动 ${g.night.idx + 1}/${g.night.order.length}`
      : `第 ${g.round} 天${g.pending ? ' · 技能待处理' : ' · 白天讨论'}`;
    const saved = savedSession.version === 1 ? '旧版记录，保存时间未知'
      : `${new Date(savedSession.savedAt).toLocaleString('zh-CN', { hour12: false })} · 版本 ${savedSession.revision}`;
    view.innerHTML = `<section class="wf-panel">
      <h2 class="wf-panel-title" data-stage-title tabindex="-1">${icon('file-check-2')}发现未完成的${g ? '对局' : '发牌'}</h2>
      <p class="wf-checkpoint"><strong>恢复点 · ${s.count} 人局 · ${point}</strong><br>${escapeHtml(saved)}</p>
      <p>记录可能落后于实际进度，请主持人核对后再继续。${g ? '恢复后计时暂停。' : '身份将保持隐藏。'}</p>
      <div class="wf-actions">
        <button class="wolf-btn primary" data-action="resume">${s.step === 'deal' ? '继续发牌' : '主持人继续对局'}</button>
        <button class="wolf-btn ghost" data-action="reset">放弃进度，重新配置</button>
      </div></section>`;
  }

  /* ---------- 配置 / 板子 ---------- */
  function buildRoles(rec) {
    const roles = [];
    // 狼方构成：优先用 wolves 列表（如白狼王板），否则按 wolf 数量生成普通狼人
    const wolves = rec.wolves || Array.from({ length: rec.wolf || 0 }, () => '狼人');
    wolves.forEach((w) => roles.push(w));
    (rec.gods || []).forEach((g) => roles.push(g));
    for (let i = 0; i < (rec.villager || 0); i++) roles.push('平民');
    return roles;
  }

  // 获取某个规则变体的当前选项 ID
  function ruleOption(variantId) {
    return state.ruleSettings[variantId] || null;
  }

  function nightTemplate(board) {
    const key = board.night_order || (board.gods.includes('守卫') ? 'with_guard' : 'standard');
    return NIGHT_ORDERS[key];
  }

  function nightOrderFor(board) {
    const roles = buildRoles(board);
    return nightTemplate(board).filter((role) =>
      role === '狼人' ? roles.some((r) => campOf(r) === '狼') : roles.includes(role));
  }

  function livingOrder(order, players) {
    return order.filter((role) => players.some((p) => p.alive && (role === '狼人' ? p.camp === '狼' : p.role === role)));
  }

  function rulesForDeck(roles) {
    const required = {
      witch_self_save: ['女巫'],
      guard_witch_conflict: ['女巫', '守卫'],
      hunter_poisoned: ['女巫', '猎人'],
      langwang_exile: ['白狼王'],
      witch_double_use: ['女巫'],
    };
    return RULE_VARIANTS.filter((rv) => (required[rv.id] || []).every((role) => roles.includes(role)));
  }

  function buildBoard(count) {
    state.options = RECOMMEND[count] || [];
    if (!state.options.length) return null;
    applyOption(0);
    return state.board;
  }

  // 应用当前人数的某个配置方案（平衡方向：标准 / 新手友好 / 狼人强势）
  function applyOption(i) {
    const opt = state.options[i];
    if (!opt) return;
    state.optionIdx = i;
    state.board = {
      id: 'auto',
      name: `${state.count}人 · ${opt.name || '自动推荐'}`,
      wolf: opt.wolf,
      wolves: opt.wolves,
      gods: opt.gods || [],
      villager: opt.villager,
      nightOrder: nightOrderFor(opt),
    };
    state.roles = buildRoles(state.board);
  }

  function applyBoard(board) {
    state.board = board;
    state.roles = buildRoles(board);
  }

  function selectBoard(id) {
    const b = BOARDS.find((x) => x.id === id && x.players === state.count);
    if (b) applyBoard({ id: b.id, name: b.name, wolf: b.wolf, wolves: b.wolves, gods: b.gods, villager: b.villager, nightOrder: nightOrderFor(b) });
  }

  /* ---------- 发牌 ---------- */
  function deal() {
    const roles = shuffle([...state.roles]);
    state.players = roles.map((role, idx) => ({
      idx,
      name: '玩家' + (idx + 1),
      role,
      camp: campOf(role),
      alive: true,
    }));
    state.dealIdx = 0;
    dealRevealed = false;
    state.game = null;
  }

  /* ---------- 游戏状态机 ---------- */
  function newGame() {
    return {
      round: 1,
      phase: 'night',
      night: {
        order: [...state.board.nightOrder],
        idx: 0,
        wolfTarget: null,
        guardTarget: null,
        witchPhase: 'choose',
        witch: { saveTarget: null, poisonTarget: null, saveUsed: false },
        seer: { target: null, result: null },
        seerConfirmed: false,
      },
      witchGlobal: { healUsed: false, poisonUsed: false },  // 整局药水状态（只有一救一毒）
      lastGuardTarget: null,  // 上轮守卫守护目标（不可连续守同一人）
      idiotRevealed: false,   // 白痴翻牌整局一次
      deaths: [],
      pending: null,
      pendingIdx: null,
      pendingQueue: [],
      pendingResume: null, // 所有死亡技能结算后，返回白天或进入下一夜
      explodePick: false,
      winner: null,
      lastExiled: null,
      log: [],
    };
  }

  function addLog(msg) {
    const g = state.game;
    if (g) g.log.push({ t: msg, stage: g.phase });
  }

  function checkWin(players = state.players) {
    const alive = players.filter((p) => p.alive);
    const wolves = alive.filter((p) => p.camp === '狼');
    const gods = alive.filter((p) => p.camp === '神');
    const villagers = alive.filter((p) => p.camp === '民');
    if (wolves.length === 0) return 'good';
    if (gods.length === 0 || villagers.length === 0) return 'wolf';
    return null;
  }

  function livingPlayer(idx) {
    return Number.isInteger(idx) && state.players[idx] && state.players[idx].alive;
  }

  function queuePending(kind, idx) {
    state.game.pendingQueue.push({ kind, idx });
  }

  // 先结算本次全部死亡，再处理技能；被毒的猎人按本局规则执行。
  function eliminate(idx, cause) {
    if (!livingPlayer(idx)) return;
    const p = state.players[idx];
    p.alive = false;
    if (p.role === '猎人' && cause !== 'explode') {
      const canShoot = cause !== 'poison' || ruleOption('hunter_poisoned') === 'can_shoot';
      if (cause === 'poison') addLog(canShoot ? '猎人被毒杀，但仍可开枪' : '猎人被毒杀，不能开枪');
      if (canShoot) queuePending('hunter', idx);
    }
  }

  function continueSettlement() {
    const g = state.game;
    g.pending = null;
    g.pendingIdx = null;
    g.explodePick = false;
    const next = g.pendingQueue.shift();
    if (next) {
      g.pending = next.kind;
      g.pendingIdx = next.idx;
      clearTimer();
      renderGame();
      return;
    }
    const resume = g.pendingResume;
    g.pendingResume = null;
    const win = checkWin();
    if (win) { renderGame(); return; }
    if (resume === 'night') {
      g.round++;
      enterNight();
    } else {
      renderGame();
      startTimer(120);
    }
  }

  function startSettlement(resume) {
    state.game.pendingResume = resume;
    continueSettlement();
  }

  function enterNight() {
    const g = state.game;
    if (g.pending || g.pendingQueue.length || g.winner) return;
    g.phase = 'night';
    const n = g.night;
    // 保存上轮守卫目标（不可连续守同一人）
    if (n.guardTarget !== null) {
      g.lastGuardTarget = n.guardTarget;
    }
    n.idx = 0;
    n.wolfTarget = null;
    n.guardTarget = null;
    n.witchPhase = 'choose';
    n.witch = { saveTarget: null, poisonTarget: null, saveUsed: false };
    n.seer = { target: null, result: null };
    n.seerConfirmed = false;
    g.deaths = [];
    // 当夜的行动表在天亮前保持不变，死讯和死亡技能统一在天亮时结算。
    n.order = livingOrder(state.board.nightOrder, state.players);
    if (n.idx >= n.order.length) { endNight(); return; }
    renderGame();
    startTimer(60);
  }

  function nextNight() {
    const g = state.game;
    if (g.phase !== 'night' || g.pending || g.winner) return;
    g.night.idx++;
    g.night.witchPhase = 'choose';
    if (g.night.idx >= g.night.order.length) {
      endNight();
      return;
    }
    renderGame();
    startTimer(60);
  }

  function endNight() {
    const g = state.game;
    if (g.phase !== 'night' || g.pending || g.winner) return;
    const n = g.night;
    n.idx = n.order.length;
    const deaths = [];
    if (n.wolfTarget !== null) {
      const saved = n.witch.saveUsed && n.witch.saveTarget === n.wolfTarget;
      const guarded = n.guardTarget === n.wolfTarget;
      const guardWitchConflict = ruleOption('guard_witch_conflict') === 'conflict_death';
      if (saved && guarded && guardWitchConflict) {
        // 守救同体：守卫和女巫同时救同一人 → 该玩家死亡，解药消耗
        deaths.push(n.wolfTarget);
        addLog('守救同体！守卫与女巫同时作用于同一人，该玩家死亡');
      } else if (!saved && !guarded) {
        deaths.push(n.wolfTarget);
      }
      // 其他情况：saved XOR guarded → 玩家存活（被救或被守）
    }
    if (g.witchGlobal.poisonUsed && n.witch.poisonTarget !== null) deaths.push(n.witch.poisonTarget);
    const uniq = Array.from(new Set(deaths));
    // 同时吃刀和吃毒也按毒杀规则处理，且只触发一次死亡技能。
    uniq.forEach((i) => eliminate(i, i === n.witch.poisonTarget ? 'poison' : 'night'));
    g.deaths = uniq;
    g.phase = 'day';
    if (uniq.length) {
      addLog(`天亮了，昨夜倒下：${uniq.map((i) => state.players[i].name).join('、')}`);
    } else {
      addLog('天亮了，昨夜平安夜');
    }
    startSettlement('day');
  }

  function exile(idx) {
    const g = state.game;
    if (g.phase !== 'day' || g.pending || g.winner || !livingPlayer(idx)) return;
    const p = state.players[idx];
    addLog(`白天放逐了 ${p.name}（${p.role}）`);
    g.lastExiled = idx;
    if (p.role === '白痴' && !g.idiotRevealed) {
      queuePending('idiot', idx);
    } else {
      eliminate(idx, 'exile');
      if (p.role === '白狼王' && ruleOption('langwang_exile') === 'exile_explode') {
        queuePending('langwang_exile', idx);
      }
    }
    startSettlement('night');
  }

  function resolvePending(choice, idx2) {
    const g = state.game;
    if (g.pending === 'hunter') {
      if (choice === 'pass') {
        addLog(`${state.players[g.pendingIdx].name}（猎人）放弃开枪`);
      } else {
        if (!livingPlayer(idx2)) return;
        eliminate(idx2, 'shot');
        addLog(`猎人开枪带走了 ${state.players[idx2].name}`);
      }
    } else if (g.pending === 'idiot') {
      const p = state.players[g.pendingIdx];
      if (choice === 'spare') {
        p.alive = true;
        g.idiotRevealed = true;
        addLog(`${p.name}（白痴）翻牌免死，留在场但不能投票（本局仅此一次）`);
      } else if (choice === 'pass') {
        eliminate(p.idx, 'exile');
        addLog(`${p.name}（白痴）未翻牌，出局`);
      } else return;
    } else return;
    continueSettlement();
  }

  function resolveExplosion(idx) {
    const g = state.game;
    if ((g.pending !== 'langwang' && g.pending !== 'langwang_exile') || !livingPlayer(idx)) return;
    const target = state.players[idx];
    if (target.camp === '狼') return;
    const king = state.players[g.pendingIdx];
    eliminate(king.idx, 'explode');
    eliminate(idx, 'explode');
    addLog(`${king.name}（白狼王）${g.pending === 'langwang_exile' ? '被放逐时' : ''}自爆出局，带走了 ${target.name}（${target.role}）`);
    continueSettlement();
  }

  function afterExile() {
    const g = state.game;
    if (g.phase !== 'day' || g.pending || g.winner) return;
    startSettlement('night');
  }

  function witchAvailability(session = state) {
    const g = session.game;
    const n = g.night;
    const witchIdx = session.players.findIndex((p) => p.alive && p.role === '女巫');
    const isSelf = n.wolfTarget !== null && n.wolfTarget === witchIdx;
    const selfRule = session.ruleSettings.witch_self_save || 'no_self_save';
    const selfBlocked = isSelf && (selfRule === 'no_self_save' || (selfRule === 'first_night_only' && g.round > 1));
    const usedTonight = n.witch.saveUsed || n.witch.poisonTarget !== null;
    const blocked = witchIdx === -1 || (session.ruleSettings.witch_double_use !== 'allow_double' && usedTonight);
    return {
      save: !blocked && !g.witchGlobal.healUsed && session.players[n.wolfTarget]?.alive && !selfBlocked,
      poison: !blocked && !g.witchGlobal.poisonUsed,
      isSelf,
      selfBlocked,
      usedTonight,
    };
  }

  function afterWitchUse() {
    const available = witchAvailability();
    state.game.night.witchPhase = 'choose';
    if (available.save || available.poison) renderGame();
    else nextNight();
  }

  /* ---------- 渲染 ---------- */
  function render() {
    if (state.step === 'setup') renderSetup();
    else if (state.step === 'deal') renderDeal();
    else renderGame();
  }

  function steps(current) {
    return `<ol class="wf-steps" aria-label="对局流程">${['配置', '发牌', '对局'].map((label, i) =>
      `<li class="wf-step ${i < current ? 'done' : i === current ? 'active' : ''}"${i === current ? ' aria-current="step"' : ''}>
        <span class="num">${i + 1}</span>${label}${i < current ? '<span class="sr-only">已完成</span>' : ''}
      </li>`).join('')}</ol>`;
  }

  /* --- 配置视图 --- */
  function renderSetup() {
    const wasOpen = view.querySelector('.wf-collapsible')?.open;
    const counts = Object.keys(RECOMMEND).map(Number).sort((a, b) => a - b);
    const { roles, board, count } = state;
    const rules = rulesForDeck(roles);
    const boards = BOARDS.filter((b) => b.players === count);
    const parts = [steps(0)];
    parts.push(`<div class="wf-setup">
      <div class="wf-panel">
        <h2 class="wf-panel-title" data-stage-title tabindex="-1">${icon('contact-round')}选择本局人数</h2>
        <div class="wf-num-grid">`);
    counts.forEach((c) => {
      parts.push(`<button class="wf-num-pill" aria-pressed="${c === count}" data-action="count" data-count="${c}">${c} 人</button>`);
    });
    parts.push(`</div><h3 class="wf-label">推荐配置</h3><div class="wf-role-row">`);
    state.options.forEach((opt, i) => {
      const active = board.id === 'auto' && i === state.optionIdx;
      parts.push(`<button class="wf-num-pill" aria-pressed="${active}" data-action="option" data-idx="${i}">${escapeHtml(opt.name || ('方案' + (i + 1)))}</button>`);
    });
    parts.push(`</div>`);
    if (boards.length) {
      parts.push(`<h3 class="wf-label">进阶板子</h3><div class="wf-role-row">`);
      boards.forEach((b) => {
        parts.push(`<button class="wf-num-pill" aria-pressed="${board.id === b.id}" data-action="board" data-board="${b.id}">${escapeHtml(b.name)}</button>`);
      });
      parts.push(`</div>`);
    }
    if (rules.length) {
      parts.push(`<details class="wf-collapsible"${wasOpen ? ' open' : ''}>
        <summary>${icon('chevron-right')}规则变体<span>可调整 ${rules.length} 项</span></summary>`);
      rules.forEach((rv) => {
        parts.push(`<fieldset class="wf-rule"><legend>${escapeHtml(rv.name)}</legend>
          <p>${escapeHtml(rv.description)}</p><div class="wf-role-row">`);
        rv.options.forEach((opt) => {
          const active = state.ruleSettings[rv.id] === opt.id;
          parts.push(`<button class="wf-num-pill" aria-pressed="${active}" data-action="rule" data-variant="${rv.id}" data-option="${opt.id}">${escapeHtml(opt.name)}</button>`);
        });
        parts.push(`</div></fieldset>`);
      });
      parts.push(`</details>`);
    }

    const wolves = roles.filter((role) => campOf(role) === '狼');
    parts.push(`</div>
      <section class="wf-panel">
        <h2 class="wf-panel-title">${icon('scroll-text')}本局规则（主持人宣读）</h2>
        <div class="wf-board-card">
          <strong>${escapeHtml(board.name)}</strong>
          <div class="wf-role-row">
            <span class="wf-badge wolf">狼人 ${wolves.length}</span>
            <span class="wf-badge god">神职 ${board.gods.length}</span>
            <span class="wf-badge villager">平民 ${board.villager}</span>
          </div>
        </div>
        <dl class="wf-brief">
          <dt>阵营构成</dt><dd>${count} 人局，${[...new Set(roles)].map((r) => {
            const total = roles.filter((role) => role === r).length;
            return escapeHtml(r) + (total > 1 ? ` × ${total}` : '');
          }).join('、')}。</dd>
          <dt>夜间顺序</dt><dd class="wf-order">${board.nightOrder.map(escapeHtml).join(' → ')}</dd>
          <dt>胜负条件</dt><dd>全部狼人出局，好人阵营获胜。全部神职或全部平民出局，狼人阵营获胜。</dd>
        </dl>`);
    if (rules.length) {
      parts.push(`<ul class="wf-rules">`);
      rules.forEach((rv) => {
        const selected = rv.options.find((o) => o.id === state.ruleSettings[rv.id]);
        parts.push(`<li>${escapeHtml(selected.rule)}</li>`);
      });
      parts.push(`</ul>`);
    }
    parts.push(`<div class="wf-actions">
      <button class="wolf-btn primary" data-action="deal">开始发牌${icon('arrow-right')}</button>
      <button class="wolf-btn ghost" data-action="reset-config">重置配置</button>
    </div></section></div>`);
    view.innerHTML = parts.join('');
  }

  /* --- 发牌视图 --- */
  function renderDeal() {
    const parts = [steps(1)];
    const p = state.players[state.dealIdx];
    const total = state.players.length;
    parts.push(`<div class="wf-deal-stage">`);
    parts.push(`<div class="wf-deal-counter">${Math.min(state.dealIdx + 1, total)} / ${total} · 逐人查看身份</div>`);
    if (p) {
      parts.push(`<div class="wf-deal-card">`);
      parts.push(`<h2 class="wf-deal-player" data-stage-title tabindex="-1">${dealRevealed ? '' : '请将设备交给'}${escapeHtml(p.name)}</h2>`);
      if (dealRevealed) {
        parts.push(`<div class="wf-deal-camp">${campBadge(p.camp)}</div>`);
        parts.push(`<div class="wf-deal-role">${escapeHtml(p.role)}</div>`);
        parts.push(`<div class="wf-deal-text">${escapeHtml(roleText(p.role))}</div>`);
      } else {
        parts.push(`<p class="wf-deal-text">身份已隐藏。确认只有自己能看到屏幕后，再查看身份。</p>`);
      }
      parts.push(`</div>`);
    } else {
      parts.push(`<h2 class="wf-panel-title" data-stage-title tabindex="-1">身份已全部隐藏，请交还主持人</h2><p>开始对局后会显示完整身份，仅主持人可查看。</p>`);
    }
    parts.push(`<div class="wf-deal-progress" aria-hidden="true"><i style="width:${(state.dealIdx / total) * 100}%"></i></div>`);
    parts.push(`<div class="wf-deal-actions">`);
    if (!p) {
      parts.push(`<button class="wolf-btn primary" data-action="start">主持人开始对局</button>`);
    } else if (dealRevealed) {
      parts.push(`<button class="wolf-btn primary" data-action="deal-next">${state.dealIdx + 1 < total ? '隐藏并交给下一位' : '隐藏并交还主持人'}</button>`);
    } else {
      parts.push(`<button class="wolf-btn primary" data-action="deal-reveal">查看我的身份</button>`);
    }
    parts.push(`</div>`);
    parts.push(`<details class="wf-deal-host"><summary>主持人操作</summary><div class="wf-deal-actions">`);
    if (state.dealIdx > 0) parts.push(`<button class="wolf-btn ghost" data-action="deal-prev">返回上一位（身份隐藏）</button>`);
    parts.push(`<button class="wolf-btn ghost" data-action="deal">重新发牌</button></div></details>`);
    parts.push(`</div>`);

    view.innerHTML = parts.join('');
  }

  /* --- 对局视图 --- */
  function renderGame() {
    const g = state.game;
    const win = g.pending || g.pendingQueue.length ? null : (g.winner || checkWin());
    const parts = [steps(2)];
    const isNight = g.phase === 'night';
    const phaseLabel = isNight ? `第 ${g.round} 夜 · 天黑请闭眼` : `第 ${g.round} 天 · 天亮了`;
    if (win) {
      g.winner = win;
      clearTimer();
      parts.push(`<section class="wf-action-card">
        <h2 class="wf-panel-title">${icon('trophy')}${outcomeLabel(win)}</h2>
        <button class="wolf-btn primary" data-action="result">查看结算</button>
        <button class="wolf-btn ghost" data-action="again">再来一局</button>
      </section>`);
    } else {
      parts.push(`<div class="wf-phase-row">
        <h2 class="wf-phase-name" data-stage-title tabindex="-1">${icon(isNight ? 'moon' : 'sun')}${phaseLabel}</h2>
        <span>${escapeHtml(state.board.name)}</span>
      </div>`);
      if (isNight) parts.push(renderNightAction(g.night.order[g.night.idx]));
      else if (!g.pending) parts.push(renderDay());
      else if (g.pending === 'hunter') parts.push(renderHunter());
      else if (g.pending === 'idiot') parts.push(renderIdiot());
      else if (g.pending === 'langwang') parts.push(`<div class="wf-action-card">${renderTargetPicker('explode-target')}</div>`);
      else if (g.pending === 'langwang_exile') parts.push(renderLangwangExile());
      parts.push(`<div class="wf-actions wf-controls">`);
      if (!g.pending && g.night.witchPhase !== 'poison') {
        parts.push(`<button class="wolf-btn ghost" data-action="timer" data-op="toggle">${timerPaused ? '继续计时' : '暂停计时'}</button>
          <button class="wolf-btn ghost" data-action="timer" data-op="restart">重置计时</button>`);
      }
      parts.push(`<button class="wolf-btn danger" data-action="reset">结束并重置</button></div>`);
    }

    parts.push(`<div class="wf-grid-2">
      <section class="wf-panel"><h2 class="wf-panel-title">${icon('contact-round')}玩家 · 身份</h2><div class="wf-players">`);
    state.players.forEach((p) => {
      parts.push(`<div class="wf-player ${p.alive ? '' : 'dead'}">
        <span class="dot"></span>${p.alive ? '' : '<span class="sr-only">已出局</span>'}${escapeHtml(p.name)}
        <b class="wf-player-role ${p.camp === '狼' ? 'wolf' : p.camp === '神' ? 'god' : 'villager'}" title="${escapeHtml(p.role)}">${roleAbbr(p.role)}</b></div>`);
    });
    parts.push(`</div></section>
      <section class="wf-panel"><h2 class="wf-panel-title">${icon('scroll-text')}行动记录</h2>
      <ul class="wf-log" tabindex="0" aria-label="最近行动">`);
    const logs = g.log.slice(-20);
    if (!logs.length) parts.push(`<li>对局开始…</li>`);
    logs.forEach((l) => parts.push(`<li>${escapeHtml(l.t)}</li>`));
    parts.push(`</ul></section></div>`);
    view.innerHTML = parts.join('');
    if (win) showWinner();
    else updateTimerUI();
  }

  function renderTargetPicker(action) {
    const poison = action === 'witch-poison';
    const targets = state.players.filter((p) => p.alive && (poison || p.camp !== '狼'));
    return `<div class="wf-picker">
      <div class="wf-picker-head">
        <h3 class="wf-action-text" tabindex="-1" data-picker-title>${poison ? '女巫 · 选择毒人目标' : '白狼王自爆 · 选择一名好人'}</h3>
        <button class="wolf-btn ghost" data-action="cancel-target">${icon('arrow-left')}取消并返回</button>
      </div>
      <p>选择后还需确认。${action === 'langwang_exile_target' ? '取消可返回放逐结算。' : '选择期间计时暂停。'}</p>
      <div class="wf-target-grid">${targets.map((p) =>
        `<button class="wf-target" data-action="${action}" data-idx="${p.idx}">${escapeHtml(p.name)}</button>`).join('')}</div>
    </div>`;
  }

  function renderNightAction(actor) {
    const g = state.game;
    const n = g.night;
    const alivePlayers = state.players.filter((p) => p.alive);
    let body = '';

    if (actor === '狼人') {
      const targets = alivePlayers;
      body = `
        <div class="wf-action-role">${escapeHtml(roleText('狼人'))}</div>
        <div class="wf-action-text">选择今晚要袭击的目标</div>
        <div class="wf-target-grid">${targets.map((p) => `<button class="wf-target" data-action="night-target" data-idx="${p.idx}">${escapeHtml(p.name)}</button>`).join('')}</div>`;
    } else if (actor === '守卫') {
      const forbidden = g.lastGuardTarget;
      const targets = alivePlayers;
      body = `
        <div class="wf-action-role">${escapeHtml(roleText('守卫'))}</div>
        <div class="wf-action-text">选择要守护的玩家（不可连续守同一人${forbidden !== null ? '，' + escapeHtml(state.players[forbidden].name) + ' 上轮已守' : ''}）</div>
        <div class="wf-target-grid">${targets.map((p) => `<button class="wf-target" data-action="night-target" data-idx="${p.idx}" ${p.idx === forbidden ? 'disabled' : ''}>${escapeHtml(p.name)}${p.idx === forbidden ? ' (已守)' : ''}</button>`).join('')}</div>`;
    } else if (actor === '女巫') {
      const wg = g.witchGlobal || {};
      const wolfName = n.wolfTarget !== null ? state.players[n.wolfTarget].name : '无人';
      const available = witchAvailability();
      const selfSaveRule = ruleOption('witch_self_save') || 'no_self_save';
      const selfSaveLabel = available.selfBlocked ? '不能自救' : selfSaveRule === 'first_night_only' ? '首夜自救' : '自救';
      if (n.witchPhase === 'choose') {
        body = `
          <div class="wf-action-role">${escapeHtml(roleText('女巫'))}</div>
          <div class="wf-action-text">${wg.healUsed ? '解药已用' : available.selfBlocked ? '女巫不能自救' : '如狼刀见血，可用解药'} · 当前狼刀：<b>${escapeHtml(wolfName)}</b></div>
          <div class="wf-target-grid two-col">
            <button class="wolf-btn primary small" data-action="witch" data-opt="save" ${available.save ? '' : 'disabled'}>救人（${wg.healUsed ? '已用' : available.isSelf ? selfSaveLabel : '解药'}）</button>
            <button class="wolf-btn danger small" data-action="witch" data-opt="poison" ${available.poison ? '' : 'disabled'}>毒人（${wg.poisonUsed ? '已用' : '毒药'}）</button>
            <button class="wolf-btn ghost small" data-action="witch" data-opt="none">${available.usedTonight ? '结束行动' : '不用药'}</button>
          </div>`;
      } else if (n.witchPhase === 'poison') {
        body = renderTargetPicker('witch-poison');
      }
    } else if (actor === '预言家') {
      const seer = n.seer;
      if (seer.result) {
        const isWolf = seer.result === 'wolf';
        body = `
          <div class="wf-action-role">${escapeHtml(roleText('预言家'))}</div>
          <div class="wf-action-text">查验 <b>${escapeHtml(state.players[seer.target].name)}</b> 的身份</div>
          <p class="wf-verdict ${isWolf ? 'wolf' : ''}">${isWolf ? '查杀（狼人）' : '金水（好人）'}</p>
          <button class="wolf-btn primary" data-action="night-next">确认，进入下一阶段${icon('arrow-right')}</button>`;
      } else {
        body = `
          <div class="wf-action-role">${escapeHtml(roleText('预言家'))}</div>
          <div class="wf-action-text">选择要查验身份的目标</div>
          <div class="wf-target-grid">${alivePlayers.map((p) => `<button class="wf-target" data-action="night-seer" data-idx="${p.idx}">${escapeHtml(p.name)}</button>`).join('')}</div>`;
      }
    } else {
      body = `<div class="wf-action-text">${escapeHtml(actor)} 行动</div><div class="wf-target-grid"></div>`;
    }

    return `
      <div class="wf-action-card">
        <div class="wf-phase-name">${escapeHtml(actor)} · 行动（${n.idx + 1}/${n.order.length}）</div>
        ${body}
        <div class="wf-timer" id="wolf-timer">60</div>
      </div>`;
  }

  function renderDay() {
    const g = state.game;
    const deaths = g.deaths;
    const alivePlayers = state.players.filter((p) => p.alive);
    const hasLangwang = state.players.some((p) => p.alive && p.role === '白狼王');
    let deathHtml;
    if (deaths.length) {
      deathHtml = deaths.map((i) => `<span class="wf-role-chip out">${escapeHtml(state.players[i].name)}（${escapeHtml(state.players[i].role)}）</span>`).join(' ');
    } else {
      deathHtml = `<span class="wf-role-chip">平安夜，无人离场</span>`;
    }
    return `
      <div class="wf-action-card">
        <div class="wf-action-role">天亮了 · 昨夜死讯</div>
        <div class="wf-role-row">${deathHtml}</div>
        <div class="wf-divider"></div>
        <div class="wf-action-role">白天 · 投票放逐</div>
        <div class="wf-action-text">选择要放逐的玩家</div>
        <div class="wf-target-grid">${alivePlayers.map((p) => `<button class="wf-target" data-action="day-exile" data-idx="${p.idx}">${escapeHtml(p.name)}</button>`).join('')}</div>
        <div class="wf-actions">
          <button class="wolf-btn small" data-action="day-skip">无人被放逐（直接进入夜晚）</button>
          ${hasLangwang ? `<button class="wolf-btn danger small" data-action="wolf-explode">白狼王自爆</button>` : ''}
        </div>
        <div class="wf-timer" id="wolf-timer">120</div>
      </div>`;
  }

  function renderHunter() {
    const alivePlayers = state.players.filter((p) => p.alive);
    return `
      <div class="wf-action-card">
        <div class="wf-action-role">猎人开枪</div>
        <div class="wf-action-text">${escapeHtml(state.players[state.game.pendingIdx].name)}（猎人）已出局，可开枪带走一名玩家</div>
        <div class="wf-target-grid">${alivePlayers.map((p) => `<button class="wf-target" data-action="hunter-shot" data-idx="${p.idx}">${escapeHtml(p.name)}</button>`).join('')}</div>
        <div class="wf-actions"><button class="wolf-btn ghost small" data-action="hunter-pass">放弃开枪</button></div>
      </div>`;
  }

  function renderIdiot() {
    const p = state.players[state.game.pendingIdx];
    return `
      <div class="wf-action-card">
        <div class="wf-action-role">白痴翻牌</div>
        <div class="wf-action-text">${escapeHtml(p.name)}（白痴）被放逐，是否翻牌免死？（整局仅一次）</div>
        <div class="wf-target-grid two-col">
          <button class="wolf-btn primary small" data-action="idiot" data-opt="spare">翻牌免死（留在场，不能投票）</button>
          <button class="wolf-btn ghost small" data-action="idiot" data-opt="pass">不出牌，出局</button>
        </div>
      </div>`;
  }

  function renderLangwangExile() {
    if (state.game.explodePick) return `<div class="wf-action-card">${renderTargetPicker('langwang_exile_target')}</div>`;
    const p = state.players[state.game.pendingIdx];
    return `
      <div class="wf-action-card">
        <div class="wf-action-role">白狼王被放逐</div>
        <div class="wf-action-text">${escapeHtml(p.name)}（白狼王）被投票放逐，是否自爆带走一名好人？</div>
        <div class="wf-target-grid two-col">
          <button class="wolf-btn danger small" data-action="langwang_exile_explode">自爆带人</button>
          <button class="wolf-btn ghost small" data-action="langwang_exile_pass">不出牌，直接出局</button>
        </div>
      </div>`;
  }

  /* ---------- 结算 ---------- */
  function outcomeLabel(win) {
    return win === 'good' ? '好人阵营胜利' : '狼人阵营胜利';
  }

  function showWinner() {
    if (winnerDialog.open) return;
    const g = state.game;
    const alive = state.players.filter((p) => p.alive);
    const wolves = alive.filter((p) => p.camp === '狼').length;
    const reason = g.winner === 'good' ? '全部狼人出局' : alive.some((p) => p.camp === '神') ? '全部平民出局' : '全部神职出局';
    document.getElementById('wolf-outcome').textContent = outcomeLabel(g.winner);
    document.getElementById('wolf-outcome-detail').textContent = `${reason} · 好人 ${alive.length - wolves} 人存活 · 狼人 ${wolves} 人存活`;
    document.getElementById('wolf-winner-log').innerHTML = g.log.map((l) => `<li>${escapeHtml(l.t)}</li>`).join('');
    winnerDialog.returnValue = 'close';
    winnerDialog.showModal();
    const scroll = document.getElementById('wolf-winner-scroll');
    scroll.scrollTop = 0;
    scroll.focus();
  }

  winnerDialog.addEventListener('close', () => {
    document.getElementById('wolf-winner-log').textContent = '';
    if (winnerDialog.returnValue === 'again') handleAction('again', winnerDialog);
    else view.querySelector('[data-action="result"]')?.focus();
  });

  /* ---------- 定时器 ---------- */
  let timerId = null;
  let timerRemain = 0;
  let timerPaused = false;

  function startTimer(sec, paused = false) {
    clearTimer();
    if (state.game && (state.game.winner || state.game.pending)) return;
    timerRemain = sec;
    timerPaused = paused;
    updateTimerUI();
    timerId = setInterval(() => {
      if (timerPaused || state.game?.night.witchPhase === 'poison') return;
      if (timerRemain > 0) { timerRemain--; updateTimerUI(); saveSession(); }
    }, 1000);
  }
  function clearTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }
  function updateTimerUI() {
    const toggle = view.querySelector('[data-action="timer"][data-op="toggle"]');
    if (toggle) toggle.textContent = timerPaused ? '继续计时' : '暂停计时';
    const el = document.getElementById('wolf-timer');
    if (!el) return;
    el.textContent = timerRemain;
    el.classList.toggle('warn', timerRemain <= 10 && timerRemain > 0);
    el.classList.toggle('danger', timerRemain <= 5 && timerRemain > 0);
  }
  function resetTimer() {
    const g = state.game;
    if (g && g.phase === 'night') startTimer(60);
    else startTimer(120);
  }

  /* ---------- 事件分发 ---------- */
  view.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const action = el.getAttribute('data-action');
    handleAction(action, el);
  });

  // UI 与事件入口同时约束合法操作，待决技能与终局禁止普通回合操作。
  function actionAllowed(action) {
    if (pendingConfirmation || winnerDialog.open) return false;
    if (savedSession) return action === 'resume' || action === 'reset';
    if (state.game?.winner) return action === 'result' || action === 'again';
    if (action === 'reset') return true;
    if (state.step === 'setup') {
      return ['count', 'option', 'board', 'rule', 'reset-config', 'deal'].includes(action);
    }
    if (state.step === 'deal') {
      if (action === 'deal') return true;
      if (action === 'deal-prev') return state.dealIdx > 0;
      if (action === 'start') return state.dealIdx === state.players.length && !dealRevealed;
      return state.dealIdx < state.players.length && (dealRevealed ? action === 'deal-next' : action === 'deal-reveal');
    }
    const g = state.game;
    if (!g) return false;
    if (action === 'timer') return !g.pending && g.night.witchPhase !== 'poison';
    if (g.pending) {
      const actions = {
        hunter: ['hunter-shot', 'hunter-pass'],
        idiot: ['idiot'],
        langwang: ['explode-target', 'cancel-target'],
        langwang_exile: g.explodePick
          ? ['langwang_exile_target', 'cancel-target']
          : ['langwang_exile_explode', 'langwang_exile_pass'],
      };
      return (actions[g.pending] || []).includes(action);
    }
    if (g.phase === 'day') return ['day-exile', 'day-skip', 'wolf-explode'].includes(action);
    const actor = g.night.order[g.night.idx];
    if (actor === '狼人' || actor === '守卫') return action === 'night-target';
    if (actor === '女巫') return g.night.witchPhase === 'poison'
      ? ['witch-poison', 'cancel-target'].includes(action) : action === 'witch';
    if (actor === '预言家') return action === (g.night.seer.result ? 'night-next' : 'night-seer');
    return false;
  }

  function handleAction(action, el, confirmed = false) {
    if (!actionAllowed(action) || el.disabled) return;
    const rawIdx = el.getAttribute('data-idx');
    const idx = /^\d+$/.test(rawIdx) ? Number(rawIdx) : NaN;
    let confirmation = action === 'deal' && state.step === 'deal'
      ? '重新发牌会打乱所有身份，并从玩家1重新开始。确定重新发牌？'
      : action === 'deal-prev' ? '请将设备交给主持人。确定返回上一位？身份将保持隐藏。'
      : action === 'reset' && (savedSession || state.step !== 'setup') ? '将清除本局身份、进度和记录。确定重新配置？' : null;
    let submit = '确认';
    if (action === 'witch-poison') {
      if (!livingPlayer(idx) || !witchAvailability().poison) return;
      confirmation = `确定对${state.players[idx].name}使用毒药？确认后将消耗毒药。`;
      submit = '确认毒人';
    } else if (action === 'explode-target' || action === 'langwang_exile_target') {
      if (!livingPlayer(idx) || state.players[idx].camp === '狼') return;
      confirmation = `确定让白狼王自爆，带走${state.players[idx].name}？确认后将立即结算。`;
      submit = '确认自爆';
    }
    if (confirmation && !confirmed) {
      pendingConfirmation = { action, el };
      document.getElementById('wolf-confirm-message').textContent = confirmation;
      document.getElementById('wolf-confirm-submit').textContent = submit;
      confirmDialog.returnValue = 'cancel';
      confirmDialog.showModal();
      return;
    }

    switch (action) {
      case 'result': { showWinner(); return; }
      case 'resume': { resumeSession(); break; }
      case 'count': {
        const count = Number(el.getAttribute('data-count'));
        if (!RECOMMEND[count]) return;
        state.count = count;
        buildBoard(state.count);
        renderSetup();
        break;
      }
      case 'option': {
        applyOption(Number(el.getAttribute('data-idx')));
        renderSetup();
        break;
      }
      case 'board': {
        selectBoard(el.getAttribute('data-board'));
        renderSetup();
        break;
      }
      case 'rule': {
        const variantId = el.getAttribute('data-variant');
        const optionId = el.getAttribute('data-option');
        if (rulesForDeck(state.roles).some((rv) => rv.id === variantId && rv.options.some((o) => o.id === optionId))) {
          state.ruleSettings[variantId] = optionId;
          renderSetup();
        }
        break;
      }
      case 'reset-config': { state.count = 12; state.ruleSettings = getDefaultRuleSettings(); buildBoard(12); renderSetup(); break; }
      case 'deal': { deal(); state.step = 'deal'; renderDeal(); break; }
      case 'deal-reveal': { dealRevealed = true; renderDeal(); break; }
      case 'deal-prev': { state.dealIdx--; dealRevealed = false; renderDeal(); break; }
      case 'deal-next': { state.dealIdx++; dealRevealed = false; renderDeal(); break; }
      case 'start': {
        state.step = 'game';
        state.game = newGame();
        enterNight();
        break;
      }
      case 'night-target': { // wolf / guard
        if (!livingPlayer(idx)) break;
        const actor = state.game.night.order[state.game.night.idx];
        if (actor === '狼人') { state.game.night.wolfTarget = idx; addLog(`狼人袭击了 ${state.players[idx].name}`); }
        else if (actor === '守卫') {
          if (idx === state.game.lastGuardTarget) break; // 不可连续守同一人
          state.game.night.guardTarget = idx;
          addLog(`守卫守护了 ${state.players[idx].name}`);
        }
        nextNight();
        break;
      }
      case 'night-seer': {
        if (!livingPlayer(idx)) break;
        const g = state.game;
        g.night.seer = { target: idx, result: state.players[idx].camp === '狼' ? 'wolf' : 'good' };
        addLog(`预言家查验了 ${state.players[idx].name}（${g.night.seer.result === 'wolf' ? '查杀' : '金水'}）`);
        renderGame();
        break;
      }
      case 'night-next': { nextNight(); break; }
      case 'witch': {
        const g = state.game;
        const opt = el.getAttribute('data-opt');
        const available = witchAvailability();
        if (opt === 'save') {
          if (!available.save) break;
          g.witchGlobal.healUsed = true;
          g.night.witch.saveUsed = true;
          g.night.witch.saveTarget = g.night.wolfTarget;
          addLog(`女巫使用解药救了 ${state.players[g.night.wolfTarget].name}`);
          afterWitchUse();
        } else if (opt === 'poison') {
          if (!available.poison) break;
          g.night.witchPhase = 'poison';
          renderGame();
        } else if (opt === 'none') {
          addLog(available.usedTonight ? '女巫结束行动' : '女巫没有使用药水');
          nextNight();
        }
        break;
      }
      case 'witch-poison': {
        const g = state.game;
        g.witchGlobal.poisonUsed = true;
        g.night.witch.poisonTarget = idx;
        addLog(`女巫毒杀了 ${state.players[idx].name}`);
        afterWitchUse();
        break;
      }
      case 'day-exile': { exile(idx); break; }
      case 'day-skip': { addLog('白天无人被放逐，直接进入夜晚'); afterExile(); break; }
      case 'wolf-explode': {
        const king = state.players.find((p) => p.alive && p.role === '白狼王');
        if (!king) break;
        queuePending('langwang', king.idx);
        startSettlement('night');
        break;
      }
      case 'cancel-target': {
        const g = state.game;
        if (g.pending === 'langwang') {
          g.pending = g.pendingIdx = g.pendingResume = null;
          startTimer(timerRemain, timerPaused);
        } else if (g.pending === 'langwang_exile') {
          g.explodePick = false;
        } else {
          g.night.witchPhase = 'choose';
        }
        renderGame();
        break;
      }
      case 'explode-target':
      case 'langwang_exile_target': { resolveExplosion(idx); break; }
      case 'hunter-shot': { resolvePending(null, idx); break; }
      case 'hunter-pass': { resolvePending('pass'); break; }
      case 'idiot': { resolvePending(el.getAttribute('data-opt'), idx); break; }
      case 'langwang_exile_explode': {
        state.game.explodePick = true;
        renderGame();
        break;
      }
      case 'langwang_exile_pass': {
        const wolfKing = state.players[state.game.pendingIdx];
        addLog(`白狼王（${wolfKing.name}）被放逐，未自爆`);
        continueSettlement();
        break;
      }
      case 'timer': {
        const op = el.getAttribute('data-op');
        if (op === 'toggle') { timerPaused = !timerPaused; updateTimerUI(); }
        else if (op === 'restart') { timerPaused = false; resetTimer(); }
        break;
      }
      case 'again':
      case 'reset': {
        savedSession = null; dealRevealed = false;
        state.step = 'setup'; state.game = null; state.players = []; state.dealIdx = 0;
        state.count = 12; state.ruleSettings = getDefaultRuleSettings(); buildBoard(12);
        clearTimer(); timerRemain = 0; timerPaused = false; renderSetup(); break;
      }
    }
    saveSession();
    if (action === 'timer' || winnerDialog.open) return;
    const attributes = ['data-action', 'data-count', 'data-idx', 'data-board', 'data-variant', 'data-option'];
    const sameControl = state.step === 'setup' && ['count', 'option', 'board', 'rule'].includes(action)
      ? Array.from(view.querySelectorAll('[data-action]')).find((button) => attributes.every((name) => button.getAttribute(name) === el.getAttribute(name)))
      : null;
    const returnControl = action === 'cancel-target'
      ? view.querySelector('[data-opt="poison"], [data-action="wolf-explode"], [data-action="langwang_exile_explode"]')
      : null;
    (sameControl || returnControl || view.querySelector('[data-picker-title]') || view.querySelector('[data-stage-title]'))?.focus();
  }

  /* ---------- 初始化 ---------- */
  function init() {
    state.count = 12;
    applyBoard(buildBoard(12));
    savedSession = readSession();
    if (savedSession) renderResume();
    else renderSetup();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
