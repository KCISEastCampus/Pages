/* KC Gaming Chess. The schedule and the leaderboard share a single season. */
(function () {
  'use strict';

  const tabNames = ['schedule', 'rankings', 'rules'];
  const statusLabel = { live: '进行中', upcoming: '未开始', ended: '已结束', unknown: '时间待定' };
  const order = { live: 0, upcoming: 1, unknown: 2, ended: 3 };
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="/assets/images/icons.svg#${name}"></use></svg>`;
  const seasonButton = (id, text) => `<button type="button" class="league-link" data-season="${id}">${text}${icon('arrow-right')}</button>`;

  function initTabs(root, onChange = () => {}) {
    const tabs = [...root.querySelectorAll('.chess-tab')];
    const panels = root.querySelectorAll('[role="tabpanel"]');
    function select(name, focus = false) {
      for (const tab of tabs) {
        const active = tab.getAttribute('data-tab') === name;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        if (active && focus) tab.focus({ preventScroll: true });
      }
      for (const panel of panels) panel.hidden = panel.id !== 'panel-' + name;
    }
    tabs.forEach((tab, index) => {
      function activate(target) {
        const name = target.getAttribute('data-tab');
        select(name, true);
        onChange(name);
      }
      tab.addEventListener('click', () => activate(tab));
      tab.addEventListener('keydown', (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const keys = { Home: 0, End: tabs.length - 1, ArrowLeft: (index + tabs.length - 1) % tabs.length,
          ArrowRight: (index + 1) % tabs.length };
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        activate(tabs[keys[event.key]]);
      });
    });
    return select;
  }

  function readView(model, location) {
    const requested = new URLSearchParams(location.search).get('season');
    const season = model.seasons.find((s) => String(s.id) === requested)?.id ?? model.currentSeason;
    const tab = location.hash.slice(1).replace(/^panel-/, '');
    return { season, tab: tabNames.includes(tab) ? tab : 'schedule' };
  }

  function buildSchedule(model, season, now) {
    const inSeason = (id) => model.matches.filter((m) => m.ssn === id);
    const phase = (m) => model.phase(m, now);
    const newest = (a, b) => b.startTime - a.startTime;
    const matches = inSeason(season).sort((a, b) => order[phase(a)] - order[phase(b)]
      || (phase(a) === 'ended' ? newest(a, b) : a.startTime - b.startTime));
    const previous = model.seasons.find((s) => s.id < season && inSeason(s.id).some((m) => phase(m) === 'ended'));
    const review = previous && !matches.length ? inSeason(previous.id).filter((m) => phase(m) === 'ended').sort(newest) : [];
    const first = matches[0];
    let summary = `S${season} · 赛程尚未发布`;
    let action = null;
    if (first) {
      const state = phase(first);
      const start = model.formatDate(first.startTime) + ' ' + model.formatTime(first.startTime);
      if (state === 'live') summary = `S${season} · 正在比赛，${model.formatTime(first.endTime)} 结束`;
      if (state === 'upcoming') summary = `S${season} · 下一场 ${start}`;
      if (state === 'unknown') summary = `S${season} · 比赛时间待定`;
      if (state === 'ended') summary = `S${season} · 已结束 ${matches.length} 场比赛`;
      if (state === 'ended' && season !== model.currentSeason) {
        action = { season: model.currentSeason, label: `返回 S${model.currentSeason} 赛程` };
      } else {
        action = { season, label: state === 'live' ? '查看进行中的比赛' : state === 'upcoming' ? '查看下一场' : '查看赛程' };
      }
    } else if (previous) {
      action = { season: previous.id, label: `查看 S${previous.id} 赛程` };
    }
    return { matches, review, summary, action, previous: previous?.id };
  }

  function matchRow(model, match, now, series) {
    const state = model.phase(match, now);
    const info = series.find((s) => s.id === match.seriesId);
    const title = match.name.replace(/^KC Gaming Chess\s+/i, '');
    const date = model.formatDate(match.startTime);
    const endDate = model.formatDate(match.endTime);
    const time = state === 'unknown' ? '' : `${model.formatTime(match.startTime)} – ${date === endDate ? '' : endDate + ' '}${model.formatTime(match.endTime)}`;
    const duration = match.time_control ?? (match.isSpecial ? null : info?.time_control);
    const history = match.ruleVersion === 'legacy-pending' ? '，暂沿用历史记录，资格待核实' : '';
    const scoring = `${match.countsPoints ? '计' : '不计'}积分 · ${match.countsWins ? '计' : '不计'}胜场${history}`;
    const description = String(match.description || '').split(/\s*\|\s*/).map((part) =>
      part.replace(/\*\*/g, '').replace(/^[👑🏆🎯⭐\s-]+/u, '').trim()).filter(Boolean);
    const prizes = match.prizes.map((entry) => escape(entry.amount)).filter(Boolean);
    const winners = state === 'ended' && match.resultsPublished && match.winners.length
      ? `<ol class="league-podium" aria-label="已发布赛果">${match.winners.map((w, i) =>
        `<li><span>第 ${escape(w.rank ?? i + 1)} 名</span><strong>${escape(w.name)}</strong></li>`).join('')}</ol>`
      : state === 'ended' ? '<p>赛果尚未发布。</p>' : '';
    const link = /^https:\/\/(?:www\.)?lichess\.org\//i.test(match.link)
      ? `<a href="${escape(match.link)}" target="_blank" rel="noopener noreferrer" class="league-link">
          ${state === 'ended' ? '在 Lichess 查看比赛' : '前往 Lichess 参赛'}${icon('arrow-up-right')}<span class="sr-only">（新标签页）</span></a>`
      : '';
    return `<details class="league-match" data-match="${escape(match.id)}">
      <summary>
        <span class="match-date">${escape(date || '时间待定')}<small>${escape(time)}</small></span>
        <span class="match-title"><strong>${escape(title)}</strong><small>${match.isSpecial ? '特殊赛事' : '常规赛'}${duration ? ' · ' + escape(duration) : ''}</small></span>
        <span class="match-state" data-state="${state}">${statusLabel[state]}</span>${icon('chevron-down')}
      </summary>
      <div class="match-details">
        ${description.length ? `<p>${description.map(escape).join('<br>')}</p>` : ''}
        <p>${scoring}</p>
        ${prizes.length ? `<p>前三名奖金　${prizes.join(' · ')}</p>` : ''}
        ${winners}${link}
      </div>
    </details>`;
  }

  function scheduleHtml(model, schedule, now, series) {
    const rows = (list) => list.map((match) => matchRow(model, match, now, series)).join('');
    if (schedule.matches.length) return rows(schedule.matches);
    const { previous, review } = schedule;
    const empty = `<div class="league-empty">${icon('calendar-days')}<div><strong>赛程尚未发布</strong><p>新比赛发布后，这里会显示时间和参赛入口。</p></div></div>`;
    if (!review.length) return empty;
    return empty + `<div class="league-recap"><h3>${previous === model.currentSeason - 1 ? '上赛季回顾' : '往届回顾'} · S${previous}</h3>
      ${seasonButton(previous, `全部 ${review.length} 场`)}</div>${rows(review.slice(0, 3))}`;
  }

  function boardHtml(model, schedule, now, view, scoring = {}) {
    const { season, metric, seriesId } = view;
    const rows = model.leaderboard(season, now, seriesId, metric);
    const label = metric === 'wins' ? '胜场' : '积分';
    if (!rows.length) {
      const noSeason = !schedule.matches.length;
      const disabled = scoring.enabled === false;
      const message = disabled ? '本联赛暂未开启排名' : noSeason ? `S${season} 赛程尚未发布`
        : seriesId !== 'all' ? `该系列暂无可计入的${label}` : `S${season} 暂无可计入的${label}`;
      const previous = schedule.previous;
      const offer = !disabled && noSeason && previous != null && model.leaderboard(previous, now, 'all', metric).length;
      return `<div class="league-empty">${icon('medal')}<div><strong>${message}</strong>
        <p>${disabled ? '你仍可在赛程中查看各场比赛。' : '比赛结束并发布赛果后，符合条件的成绩将计入排名。'}</p>
        ${offer ? seasonButton(previous, `查看 S${previous} 排行榜`) : ''}</div></div>`;
    }
    return `<div class="board-legend"><span>名次</span><span>棋手</span><span>${label}</span></div>
      <ol class="league-board" aria-label="S${season} ${label}榜">${rows.map((row) =>
        `<li><span class="board-rank" data-rank="${row.rank}">${row.rank}</span><span>${escape(row.name)}</span><strong>${row.value}</strong></li>`
      ).join('')}</ol><p class="league-note">展示前 ${escape(scoring.top_n ?? 10)} 名，含并列名次。</p>`;
  }

  function refreshRows(root, html) {
    const expanded = new Set([...root.querySelectorAll('details[open]')].map((d) => d.dataset.match));
    const focused = root.ownerDocument.activeElement;
    const old = root.contains(focused) && focused.closest('details');
    const action = focused?.tagName === 'A' ? 'a' : 'summary';
    const seasonLink = root.contains(focused) && focused.hasAttribute('data-season');
    root.innerHTML = html;
    for (const row of root.querySelectorAll('details')) {
      if (expanded.has(row.dataset.match)) row.open = true;
      if (old && old.dataset.match === row.dataset.match) row.querySelector(action)?.focus({ preventScroll: true });
    }
    if (seasonLink) root.querySelector('[data-season]')?.focus({ preventScroll: true });
  }

  function watchClock(model, refresh, doc, win, clock = () => new Date()) {
    let timer;
    function tick() {
      win.clearTimeout(timer);
      const now = clock();
      refresh(now);
      const future = model.matches.flatMap((m) => [m.startTime, m.endTime]).filter((d) => d > now);
      if (future.length) timer = win.setTimeout(tick, Math.min(2147483647, Math.min(...future) - now + 5));
    }
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) tick(); });
    win.addEventListener('pageshow', (event) => { if (event.persisted) tick(); });
    tick();
  }

  async function copyPassword(code, status, clipboard) {
    try {
      await clipboard.writeText(code.textContent);
      status.textContent = '已复制比赛密码。';
    } catch {
      status.textContent = '无法自动复制，请选中密码手动复制。';
    }
  }

  function initSide(root, doc) {
    const button = root.querySelector('[data-copy-password]');
    button?.addEventListener('click', () => copyPassword(root.querySelector('[data-password-code]'),
      root.querySelector('[data-copy-status]'), navigator.clipboard));
    const tv = root.querySelector('[data-tv]');
    if (!tv) return;
    const load = tv.querySelector('[data-lichess-load]');
    const slot = tv.querySelector('[data-tv-slot]');
    load.hidden = false;
    load.addEventListener('click', () => {
      const frame = doc.createElement('iframe');
      frame.title = 'Lichess TV 公开对局';
      frame.src = 'https://lichess.org/tv/frame?theme=green&bg=' + (doc.documentElement.dataset.bsTheme === 'dark' ? 'dark' : 'light');
      frame.referrerPolicy = 'no-referrer';
      slot.replaceChildren(frame);
      load.hidden = true;
      frame.focus();
    });
    tv.addEventListener('toggle', () => {
      if (!tv.open) {
        slot.replaceChildren();
        load.hidden = false;
      }
    });
  }

  function mount(root, data, model, doc, win) {
    const get = (selector) => root.querySelector(selector);
    const picker = get('#league-season');
    const primary = get('[data-primary-action]');
    const toolbar = get('.league-toolbar');
    const view = { ...readView(model, win.location), metric: 'points', seriesId: 'all' };
    const timeline = get('[data-timeline]');
    const board = get('[data-leaderboard]');
    const select = initTabs(root, (tab) => {
      view.tab = tab;
      updateURL();
    });
    picker.innerHTML = model.seasons.map((s) => `<option value="${s.id}">${escape(s.label)}</option>`).join('');
    let schedule;

    function updateURL() {
      const url = new URL(win.location.href);
      url.searchParams.set('season', view.season);
      url.hash = view.tab;
      if (win.location.href !== url.href) win.history.pushState(null, '', url.href);
    }

    function renderBoard(now) {
      for (const button of root.querySelectorAll('[data-series], [data-metric]')) {
        const selected = button.dataset.series === view.seriesId || button.dataset.metric === view.metric;
        button.setAttribute('aria-pressed', String(selected));
      }
      const html = boardHtml(model, schedule, now, view, data.scoring);
      if (html !== board.innerHTML) {
        const wasFocused = board.contains(doc.activeElement);
        board.innerHTML = html;
        if (wasFocused) (board.querySelector('button') || get('#panel-rankings')).focus({ preventScroll: true });
      }
    }

    function render(now) {
      const next = buildSchedule(model, view.season, now);
      picker.value = String(view.season);
      get('[data-season-summary]').textContent = next.summary;
      primary.hidden = !next.action;
      primary.textContent = next.action?.label ?? '';
      get('[data-schedule-name]').textContent = `S${view.season} 赛程与赛果`;
      get('[data-board-name]').textContent = `S${view.season} 排行榜`;
      if (!schedule || schedule.summary !== next.summary) get('#league-update').textContent = next.summary;
      schedule = next;
      refreshRows(timeline, scheduleHtml(model, schedule, now, data.series || []));
      renderBoard(now);
    }

    function navigate(season, tab, jump = true, push = true) {
      if (season !== view.season) view.seriesId = 'all';
      Object.assign(view, { season, tab });
      select(tab, jump);
      render(new Date());
      if (push) updateURL();
      if (jump) toolbar.scrollIntoView({ block: 'start' });
    }
    primary.addEventListener('click', () => {
      if (!schedule.action) return;
      const first = schedule.matches[0];
      const join = first && ['live', 'upcoming'].includes(model.phase(first));
      navigate(schedule.action.season, 'schedule');
      if (join) {
        const row = timeline.querySelector('details');
        row.open = true;
        row.querySelector('summary').focus({ preventScroll: true });
      }
    });
    get('[data-goto]').addEventListener('click', () => navigate(view.season, 'rules'));
    picker.addEventListener('change', () => navigate(Number(picker.value), view.tab, false));
    root.addEventListener('click', (event) => {
      const target = event.target.closest('button');
      if (!target) return;
      const { season, series, metric } = target.dataset;
      if (season) navigate(Number(season), view.tab);
      if (series || metric) {
        if (series) view.seriesId = series;
        if (metric) view.metric = metric;
        renderBoard(new Date());
        get('#league-update').textContent = `${target.textContent.trim()}，共 ${board.querySelectorAll('li').length} 位棋手上榜`;
      }
    });
    function restore() {
      const state = readView(model, win.location);
      if (state.season === view.season && state.tab === view.tab) return;
      const focusInView = doc.activeElement?.closest?.('[role="tab"], [role="tabpanel"]');
      navigate(state.season, state.tab, false, false);
      if (focusInView) select(state.tab, true);
    }
    win.addEventListener('popstate', restore);
    win.addEventListener('hashchange', restore);
    select(view.tab);
    watchClock(model, render, doc, win);
    initSide(root, doc);
    get('.league-fallback').hidden = true;
    toolbar.hidden = false;
    get('[data-goto]').hidden = false;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { initTabs, readView, buildSchedule, scheduleHtml, boardHtml, refreshRows, watchClock, copyPassword, mount };
  } else if (window.ChessModel) {
    const data = JSON.parse(document.getElementById('league-data').textContent);
    mount(document.querySelector('.league'), data, window.ChessModel.create(data), document, window);
  }
})();
