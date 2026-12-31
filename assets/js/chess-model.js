/* Shared by the Chess page and the Node tests. No DOM or implicit local time. */
(function () {
  'use strict';

  const ZONE = 'Asia/Shanghai';
  const calendar = new Intl.DateTimeFormat('zh-CN', {
    timeZone: ZONE, year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
  });
  const clock = new Intl.DateTimeFormat('zh-CN', {
    timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const defaultWeights = { ec: 1, pro: 2, champions: 4 };
  const defaultPoints = { first: 10, second: 6, third: 4 };
  const places = ['first', 'second', 'third'];
  const list = (value) => Array.isArray(value) ? value : [];
  const validDate = (date) => Number.isFinite(date?.getTime?.());

  // YAML dates without an offset describe modern Beijing time. Preserve explicit
  // offsets, including those on opposite sides of a midnight or year boundary.
  function parseDate(value) {
    if (validDate(value)) return new Date(value.getTime());
    const parts = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(String(value ?? '').trim());
    if (!parts) return null;
    const [, year, month, day, h = '0', m = '0', s = '0', fraction = '', zone = '+08:00'] = parts;
    const lastDay = new Date(Date.UTC(+year, +month, 0)).getUTCDate();
    if (+month < 1 || +month > 12 || +day < 1 || +day > lastDay || +h > 23 || +m > 59 || +s > 59) return null;
    const pad = (part) => part.padStart(2, '0');
    const offset = zone.toUpperCase().replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
    const iso = `${year}-${pad(month)}-${pad(day)}T${pad(h)}:${pad(m)}:${pad(s)}${fraction}${offset}`;
    const date = new Date(iso);
    return validDate(date) ? date : null;
  }

  function formatDate(date) {
    return validDate(date) ? calendar.format(date).replace('日周', '日 周') : '';
  }

  function formatTime(date) {
    return validDate(date) ? clock.format(date) : '';
  }

  function phase(match, nowDate = new Date()) {
    const { startTime, endTime } = match;
    if (!validDate(startTime) || !validDate(endTime) || !validDate(nowDate) || endTime <= startTime) return 'unknown';
    if (nowDate < startTime) return 'upcoming';
    return nowDate < endTime ? 'live' : 'ended';
  }

  function normalizeMatch(raw, series, scoring) {
    const ssn = Number(raw.ssn ?? 0);
    const seriesId = String(raw.series || raw.special_type || 'special');
    const info = series.get(seriesId);
    const isSpecial = Boolean(raw.special_type) || raw.special === true || seriesId === 'special';
    // Affiliation determines weighting/filtering, never eligibility for a special event.
    const regular = !isSpecial && (series.has(seriesId) || Object.hasOwn(defaultWeights, seriesId));
    const time = raw.time ?? info?.time ?? '18:00';
    const startTime = parseDate(raw.start_time ?? (raw.date && `${raw.date} ${time}`));
    const hours = Number(raw.duration_hours ?? info?.duration_hours ?? 2);
    let endTime = parseDate(raw.end_time);
    if (raw.end_time == null && startTime && Number.isFinite(hours) && hours > 0) {
      endTime = new Date(startTime.getTime() + Math.round(hours * 3600000));
    }

    // Stable across sorting, inserts and later result updates. Simultaneous
    // events in the same series/round can provide their own explicit id.
    const id = String(raw.id ?? '').trim()
      || [ssn, seriesId, raw.season ?? (isSpecial ? 'special' : 'series'), startTime?.getTime() ?? 'tbd'].join('-');
    const month = startTime ? calendar.formatToParts(startTime).find((part) => part.type === 'month').value + '月' : '';
    const name = raw.name || (info?.full_name || info?.name || seriesId)
      .replaceAll('{season}', String(raw.season ?? '')).replaceAll('{month}', month);
    const resultsPublished = raw.results_published === true;

    return {
      ...raw, id, ssn, seriesId, name, startTime, endTime, isSpecial, resultsPublished,
      winners: resultsPublished ? list(raw.winners).map((winner) => ({ ...winner })) : [],
      prizes: list(raw.prizes ?? (isSpecial ? [] : info?.prize)).map((prize) => ({ ...prize })),
      ruleVersion: raw.rule_version ?? scoring.rule_version ?? 'standard-v1',
      countsPoints: (raw.counts_points ?? regular) === true,
      countsWins: (raw.counts_wins ?? regular) === true,
    };
  }

  function placement(winner) {
    if (winner.rank != null) return Number(winner.rank);
    const label = winner.label || winner.position || '';
    if (/🥇|第一/.test(label)) return 1;
    if (/🥈|第二/.test(label)) return 2;
    if (/🥉|第三/.test(label)) return 3;
    return 0;
  }

  function rankTotals(totals, limit) {
    // Name only orders rows within a tie. Do not use device locale or insertion order.
    const sorted = [...totals].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0));
    const rows = [];
    let rank = 0;
    for (const [index, [name, value]] of sorted.entries()) {
      if (!index || value !== sorted[index - 1][1]) rank = index + 1;
      if (rank > limit) break;
      rows.push({ name, rank, value });
    }
    return rows;
  }

  function create(data = {}) {
    const { config = {}, scoring = {} } = data;
    const series = new Map(list(data.series).map((item) => [String(item.id), item]));
    const matches = list(data.matches)
      .filter((raw) => raw.published !== false)
      .map((raw) => normalizeMatch(raw, series, scoring));

    const labels = new Map(list(data.seasons).map((item) => [Number(item.id), item.label]));
    const ids = new Set([...labels.keys(), ...matches.map((match) => match.ssn)].filter(Number.isInteger));
    const currentSeason = Number(config.current_season ?? Math.max(0, ...ids));
    if (config.current_season != null) ids.add(currentSeason);
    const seasons = [...ids]
      .sort((a, b) => Number(b === currentSeason) - Number(a === currentSeason) || b - a)
      .map((id) => ({ id, label: labels.get(id) || (id === currentSeason && config.season_label) || `S${id}` }));

    const base = scoring.base_points ?? defaultPoints;
    function leaderboard(seasonId = currentSeason, nowDate = new Date(), seriesId = 'all', metric = 'points') {
      if (scoring.enabled === false || (metric !== 'points' && metric !== 'wins')) return [];
      const wins = metric === 'wins';
      const totals = new Map();
      for (const match of matches) {
        if (match.ssn !== Number(seasonId) || (seriesId !== 'all' && match.seriesId !== seriesId)) continue;
        if (!match.resultsPublished || phase(match, nowDate) !== 'ended') continue;
        if (!(wins ? match.countsWins : match.countsPoints)) continue;

        const key = match.seriesId;
        const weight = scoring.weight_map?.[key] ?? series.get(key)?.weight ?? defaultWeights[key] ?? 1;
        for (const winner of match.winners) {
          const name = String(winner.name ?? '').trim().replace(/\s+/g, ' ');
          const place = placement(winner);
          if (!name || !places[place - 1]) continue;
          const value = wins ? Number(place === 1) : base[places[place - 1]] * weight;
          if (Number.isFinite(value) && value > 0) totals.set(name, (totals.get(name) ?? 0) + value);
        }
      }
      return rankTotals(totals, scoring.top_n ?? 10);
    }

    return { matches, seasons, currentSeason, phase, leaderboard, formatDate, formatTime };
  }

  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.ChessModel = api;
})();
