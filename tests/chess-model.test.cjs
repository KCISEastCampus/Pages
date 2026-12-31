'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const ChessModel = require('../assets/js/chess-model.js');

// Self-contained fixtures only. No site data, wall-clock time or DOM required.
const later = new Date('2031-03-01T00:00:00Z');
const series = [
  { id: 'ec', full_name: '{month} · {season}', prize: [{ rank: 1, label: 'P' }] },
  { id: 'pro', name: 'P', time: '09:30', duration_hours: 1.5, weight: 2 },
];
function event(overrides = {}) {
  return {
    ssn: 7, series: 'ec', date: '2031-01-02', season: 3,
    results_published: true, winners: [{ rank: 1, name: 'X' }], ...overrides,
  };
}
function build(matches, scoring = {}) {
  return ChessModel.create({ matches, series, scoring });
}

test('browser and CommonJS expose the same model contract without a DOM', () => {
  const browser = { window: {} };
  vm.runInNewContext(readFileSync(require.resolve('../assets/js/chess-model.js'), 'utf8'), browser);
  for (const api of [ChessModel, browser.window.ChessModel]) {
    const model = api.create({ matches: [event()] });
    assert.deepEqual(Object.keys(model).sort(),
      ['currentSeason', 'formatDate', 'formatTime', 'leaderboard', 'matches', 'phase', 'seasons']);
    assert.equal(model.currentSeason, 7);
    assert.equal(model.leaderboard(7, later)[0].value, 10);
    assert.equal(api.create({}).leaderboard(7, later).length, 0);
  }
});

test('seasons include the configured empty season and visible history, with numeric ids', () => {
  const model = ChessModel.create({
    config: { current_season: '8', season_label: 'Now' },
    seasons: [{ id: '7', label: 'Previous' }, { id: 6, label: 'Older' }],
    matches: [event({ ssn: '7' }), event({ ssn: 5 }), event({ ssn: 9, published: false })],
  });
  assert.equal(model.currentSeason, 8);
  assert.deepEqual(model.seasons, [
    { id: 8, label: 'Now' }, { id: 7, label: 'Previous' }, { id: 6, label: 'Older' }, { id: 5, label: 'S5' },
  ]);
  assert.deepEqual(model.leaderboard(undefined, later), []);
  assert.equal(model.leaderboard('7', later).length, 1);
  assert.equal(model.matches.length, 2);
});

test('normalization preserves fields, expands names and keeps ids stable when results or order change', () => {
  const original = event({ extra: 'unchanged' });
  const other = event({ series: 'pro', id: 42 });
  const before = structuredClone(original);
  const [first, second] = build([original, other]).matches;
  assert.equal(first.extra, 'unchanged');
  assert.equal(first.name, '1月 · 3');
  assert.equal(first.seriesId, 'ec');
  assert.equal(first.startTime.toISOString(), '2031-01-02T10:00:00.000Z');
  assert.equal(first.endTime.toISOString(), '2031-01-02T12:00:00.000Z');
  assert.deepEqual(first.prizes, series[0].prize);
  assert.equal(second.id, '42');
  assert.equal(second.startTime.toISOString(), '2031-01-02T01:30:00.000Z');
  assert.equal(second.endTime.toISOString(), '2031-01-02T03:00:00.000Z');
  assert.ok(typeof first.id === 'string' && first.id);
  assert.equal(build([other, event({ winners: [] })]).matches[1].id, first.id);
  assert.deepEqual(original, before);
});

test('A06 special affiliation supplies the weight but requires separate points and wins opt-ins', () => {
  const special = {
    ssn: 7, name: 'Demo', special_type: 'pro', results_published: true,
    start_time: '2031-01-02 10:00', end_time: '2031-01-02 11:00',
    winners: [{ rank: 1, name: 'X' }], prizes: [{ rank: 1, label: 'Q' }],
  };
  for (const [points, wins] of [[false, false], [true, false], [false, true], [true, true]]) {
    const flags = points || wins ? { counts_points: points, counts_wins: wins } : {};
    if (points && wins) flags.rule_version = 'legacy-pending';
    const model = build([{ ...special, ...flags }]);
    const [match] = model.matches;
    assert.equal(match.seriesId, 'pro');
    assert.equal(match.isSpecial, true);
    assert.equal(match.countsPoints, points);
    assert.equal(match.countsWins, wins);
    assert.deepEqual(match.prizes, special.prizes);
    if (points && wins) assert.equal(match.ruleVersion, 'legacy-pending');
    assert.deepEqual(model.leaderboard(7, later), points ? [{ name: 'X', rank: 1, value: 20 }] : []);
    assert.deepEqual(model.leaderboard(7, later, 'pro', 'wins'), wins ? [{ name: 'X', rank: 1, value: 1 }] : []);
    assert.deepEqual(model.leaderboard(7, later, 'ec'), []);
  }
  assert.deepEqual(build([{ ...special, special_type: undefined }]).leaderboard(7, later), []);
  assert.deepEqual(build([{ ...special, rule_version: 'legacy-pending' }]).leaderboard(7, later), []);
});

test('A06 regular eligibility, weights, podium labels, names and filters are applied independently', () => {
  const matches = [
    event({ series: 'pro', winners: [
      { rank: '1', name: ' A   X ' }, { label: '第二名', name: 'B' }, { position: '🥉', name: 'C' },
      { rank: 4, name: 'D' }, { rank: 1, name: '  ' },
    ] }),
    event({ winners: [{ rank: 1, name: 'A X' }], counts_wins: false }),
    event({ counts_points: false, date: '2031-01-03' }),
    event({ ssn: 6 }),
  ];
  const scoring = { base_points: { first: 5, second: 3, third: 1 }, weight_map: { pro: 3 } };
  const model = build(matches, scoring);
  assert.deepEqual(model.leaderboard(7, later), [
    { name: 'A X', rank: 1, value: 20 }, { name: 'B', rank: 2, value: 9 }, { name: 'C', rank: 3, value: 3 },
  ]);
  assert.deepEqual(model.leaderboard(7, later, 'ec', 'wins'), [{ name: 'X', rank: 1, value: 1 }]);
  assert.deepEqual(model.leaderboard(7, later, 'all', 'wins'), [
    { name: 'A X', rank: 1, value: 1 }, { name: 'X', rank: 1, value: 1 },
  ]);
  assert.deepEqual(build(matches, { weight_map: { pro: 0 } }).leaderboard(7, later, 'pro'), []);
  const disabled = build(matches, { enabled: false });
  assert.deepEqual(disabled.leaderboard(7, later), []);
  assert.deepEqual(disabled.leaderboard(7, later, 'pro', 'wins'), []);
});

test('A14 ranking is independent of input order and includes everyone tied at the cutoff', () => {
  const matches = [...'DBACDBAD'].map((name, index) => event({
    date: '2031-01-0' + (index + 1), winners: [{ name, rank: 1 }],
  }));
  for (let i = 0; i < matches.length; i++) {
    const order = matches.slice(i).concat(matches.slice(0, i));
    if (i % 2) order.reverse();
    for (const metric of ['points', 'wins']) {
      const factor = metric === 'points' ? 10 : 1;
      const rows = [
        { name: 'D', rank: 1, value: 3 * factor },
        { name: 'A', rank: 2, value: 2 * factor },
        { name: 'B', rank: 2, value: 2 * factor },
        { name: 'C', rank: 4, value: factor },
      ];
      assert.deepEqual(build(order).leaderboard(7, later, 'all', metric), rows);
      assert.deepEqual(build(order, { top_n: 2 }).leaderboard(7, later, 'all', metric), rows.slice(0, 3));
    }
  }
});

test('A15 offset-free, UTC and offset inputs agree at the Shanghai year boundary', () => {
  for (const start_time of ['2031-1-1 0:05', '2030-12-31T16:05:00Z', '2030-12-31 11:05:00 -0500', '2031-01-01T01:05:00+09:00']) {
    const model = build([event({ start_time, end_time: '2031-01-01T01:05:00+08:00' })]);
    const [match] = model.matches;
    assert.equal(match.startTime.toISOString(), '2030-12-31T16:05:00.000Z');
    assert.match(model.formatDate(match.startTime), /^2031年1月1日/);
    assert.equal(model.formatTime(match.startTime), '00:05');
    assert.equal(match.name, '1月 · 3');
    assert.equal(match.endTime.toISOString(), '2030-12-31T17:05:00.000Z');
  }
});

test('A15 a pre-recorded result first counts at the exact end instant', () => {
  const model = build([event()]);
  const [match] = model.matches;
  for (const [instant, expected] of [
    ['09:59:59', 'upcoming'], ['10:00:00', 'live'], ['10:00:01', 'live'],
    ['11:59:59', 'live'], ['12:00:00', 'ended'], ['12:00:01', 'ended'],
  ]) {
    const now = new Date('2031-01-02T' + instant + 'Z');
    assert.equal(model.phase(match, now), expected);
    for (const metric of ['points', 'wins']) {
      assert.equal(model.leaderboard(7, now, 'all', metric).length, expected === 'ended' ? 1 : 0);
    }
  }
});

test('A15 drafts are hidden and publication of a schedule alone never releases results', () => {
  const model = build([
    event({ published: false }),
    event({ results_published: false }),
    event({ published: true, results_published: undefined }),
    event({ results_published: 'true' }),
  ]);
  assert.equal(model.matches.length, 3);
  assert.ok(model.matches.every((m) => !m.resultsPublished && !m.winners.length));
  assert.deepEqual(model.leaderboard(7, later), []);
  assert.deepEqual(model.leaderboard(7, later, 'all', 'wins'), []);
});

test('A15 missing, malformed or impossible timestamps never count', () => {
  const model = build([
    event({ date: undefined }), event({ date: '2031-02-29' }), event({ time: '24:00' }),
    event({ start_time: '2031-01-01 18:00 garbage' }), event({ end_time: 'invalid' }),
    event({ end_time: '2031-01-02 17:59' }), event({ duration_hours: 0 }),
  ]);
  assert.ok(model.matches.every((match) => model.phase(match, later) === 'unknown'));
  assert.deepEqual(model.leaderboard(7, later), []);
  assert.equal(model.formatDate(null), '');
  assert.equal(model.formatTime(new Date(NaN)), '');
});
