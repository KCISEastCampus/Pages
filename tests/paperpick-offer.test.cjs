const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const script = new vm.Script(read('assets/js/paperpick-offer.js'));
const landing = 'https://paperpick.app/?utm_source=pages';
const offer = { active: true, newDays: 7, validFor: 60 };
const flush = () => new Promise(resolve => setImmediate(resolve));

// Exercise the browser script with a manual clock and no external requests.
function portal(template = 'Get {days} days of Plus') {
  const attrs = new Map([['aria-label', 'PaperPick']]);
  const card = {
    href: landing,
    hasAttribute: name => attrs.has(name),
    getAttribute: name => attrs.get(name) ?? null,
    setAttribute: (name, value) => attrs.set(name, value),
    removeAttribute: name => attrs.delete(name),
  };
  const hint = {
    id: 'paperpick-offer', hidden: true, dataset: { paperpickOffer: template },
    closest: selector => selector === 'a' ? card : null,
  };
  const events = {};
  const addEventListener = (type, callback) => { events[type] = callback; };
  const document = {
    hidden: false, addEventListener,
    querySelector: selector => selector === '[data-paperpick-offer]' ? hint : null,
  };
  const requests = [];
  const timers = new Map();
  let now = 0;
  script.runInNewContext({
    document, window: { addEventListener }, AbortController, URL,
    performance: { now: () => now },
    setTimeout(fn, delay) { timers.set(fn, now + delay); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    fetch(url, options) {
      return new Promise((resolve, reject) => {
        requests.push({ url: String(url), ...options, resolve, reject });
        options.signal.addEventListener('abort', () => reject(options.signal.reason));
      });
    },
  });
  return {
    attrs, card, hint, document, events, requests,
    advance(ms) {
      now += ms;
      for (const [fn, due] of [...timers]) {
        if (due > now) continue;
        timers.delete(fn);
        fn();
      }
    },
    async reply(fields = {}) {
      requests.at(-1).resolve(Response.json({ ...offer, ...fields }));
      await flush();
    },
    checkHidden() {
      assert.equal(hint.hidden, true);
      assert.equal(hint.textContent, '');
      assert.equal(card.href, landing);
      assert.deepEqual([...attrs], [['aria-label', 'PaperPick']]);
    },
  };
}

test('the offer uses the direct public endpoint without referral data or credentials', async () => {
  const page = portal();
  const [request] = page.requests;
  assert.equal(request.url, 'https://paperpick.cn/campus-offer.json');
  assert.equal(request.credentials, 'omit');
  assert.equal(request.referrerPolicy, 'no-referrer');
  assert.equal(request.cache, 'no-store');
  assert.equal(request.redirect, 'error');
  page.checkHidden();
  await page.reply({ newDays: 1 });
  assert.equal(page.hint.textContent, 'Get 1 day of Plus');
  assert.equal(page.hint.hidden, false);
  assert.equal(page.attrs.get('aria-describedby'), page.hint.id);
  assert.equal(page.card.href, landing);
  page.advance(60000);
  page.checkHidden();
  await page.reply({ newDays: 11 });
  assert.equal(page.hint.textContent, 'Get 11 days of Plus');
});

test('Chinese copy keeps its own units and other descriptions survive expiry', async () => {
  const page = portal('赠 {days} 天 Plus');
  page.attrs.set('aria-describedby', 'other');
  await page.reply({ newDays: 1, validFor: 600 });
  assert.equal(page.hint.textContent, '赠 1 天 Plus');
  assert.equal(page.attrs.get('aria-describedby'), 'other paperpick-offer');
  page.advance(300000);
  assert.equal(page.hint.hidden, true);
  assert.equal(page.attrs.get('aria-describedby'), 'other');
  await page.reply();
  assert.equal(page.hint.textContent, '赠 7 天 Plus');
});

test('inactive and invalid offers leave the original link available', async () => {
  for (const fields of [
    { active: false }, { active: 'true' }, { newDays: null }, { newDays: '2' },
    { newDays: 0 }, { newDays: 1.5 }, { newDays: 366 },
    { validFor: 0 }, { validFor: -1 }, { validFor: '60' }, { validFor: null },
  ]) {
    const page = portal();
    await page.reply(fields);
    page.checkHidden();
  }
});

test('redirects, HTTP errors, non-JSON bodies and network failures fail closed', async () => {
  for (const response of [
    Response.json(offer, { status: 302 }), Response.json(offer, { status: 503 }),
    { ok: true, redirected: true, json: async () => offer },
    new Response(null, { status: 204 }), new Response('<html>'), Response.json(null),
    new TypeError('Network error'),
  ]) {
    const page = portal();
    const [request] = page.requests;
    if (response instanceof Error) request.reject(response);
    else request.resolve(response);
    await flush();
    page.checkHidden();
    assert.equal(page.requests.length, 1);
  }
});

test('the four-second timeout aborts a stalled request and allows a later refresh', async () => {
  const page = portal();
  const [request] = page.requests;
  page.advance(3999);
  assert.equal(request.signal.aborted, false);
  page.advance(1);
  await flush();
  assert.equal(request.signal.aborted, true);
  page.checkHidden();
  page.advance(300000);
  await page.reply();
  assert.equal(page.hint.hidden, false);
});

test('request time counts toward expiry and an expired response is never displayed', async () => {
  const page = portal();
  page.advance(500);
  await page.reply({ validFor: 2 });
  page.advance(1499);
  assert.equal(page.hint.hidden, false);
  page.advance(1);
  page.checkHidden();
  page.advance(1200);
  await page.reply({ validFor: 1 });
  page.checkHidden();
  page.advance(1000);
  assert.equal(page.requests.length, 3);
});

test('visibility and back-forward cache restores discard stale results and restart once', async () => {
  const page = portal();
  let finishBody;
  page.requests[0].resolve({ ok: true, json: () => new Promise(resolve => { finishBody = resolve; }) });
  await flush();
  page.document.hidden = true;
  page.events.visibilitychange();
  assert.equal(page.requests[0].signal.aborted, true);
  page.document.hidden = false;
  page.events.visibilitychange();
  await page.reply({ newDays: 2 });
  finishBody(offer);
  await flush();
  assert.equal(page.hint.textContent, 'Get 2 days of Plus');
  page.events.pagehide();
  page.checkHidden();
  page.advance(300000);
  page.events.pageshow({ persisted: false });
  assert.equal(page.requests.length, 2);
  page.events.pageshow({ persisted: true });
  assert.equal(page.requests.length, 3);
  await page.reply();
  assert.equal(page.hint.textContent, 'Get 7 days of Plus');
});

test('the English print link names the Chinese interface and its export option', () => {
  const copy = read('_data/lang/en.yml');
  assert.match(copy, /^print_paper_action: .*PaperPick.*Chinese interface/m);
  assert.match(copy, /^print_paper_detail: .*另纸作答.*PDF without answer spaces/m);
});
