const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8').replaceAll('\r\n', '\n');
const script = read('assets/js/print-assistant.js');
const buildings = ['b12', 'b3'];
const stages = ['connect', 'upload', 'collect', 'trouble'];

test('both direct links keep their protocols, old anchors and a warning before the help opens', () => {
  const print = read('_data/links.yml').split('- title: 校园打印')[1].split('\n- title:')[0];
  const protocols = [...print.matchAll(/print_building: (\w+)\n +url: "(https?):/g)];
  assert.deepEqual(protocols.map(([, key, protocol]) => [key, protocol]), [['b12', 'https'], ['b3', 'http']]);
  assert(print.includes('anchor: http-网站') && print.includes('anchor_en: http-websites'));
  assert(/summary: .*校园网.*证书.*HTTP/.test(print));
  assert(/summary_en: .*campus network.*certificate.*HTTP/i.test(print));
  assert(!/description(_en)?:/.test(print));

  const links = read('_includes/quick-links.html');
  const start = links.indexOf('<details class="link-help" id="print-assistant">');
  const direct = links.indexOf('data-print-building=');
  assert(direct >= 0 && direct < start && start < links.indexOf('id="paperpick-print"'));
  assert.match(links.slice(0, direct), /id="print-access"/);
  assert.match(links.slice(direct, start), /aria-describedby="print-access"/);
  assert.match(links, /include print-assistant\.html buildings=section\.buttons/);
});

test('native controls progressively filter complete bilingual guides, with separate HTTP and HTTPS advice', () => {
  const html = read('_includes/print-assistant.html');
  assert.match(html, /<summary id="print-assistant-summary">/);
  assert.match(html, /<div id="print-options" hidden>/);
  assert.match(html, /type="radio" name="print-building"/);
  assert.match(html, /type="radio" name="print-stage"/);
  const guidance = html.split('id="print-guidance"')[1];
  assert.match(guidance, /aria-live="polite"/);
  assert.match(guidance, /guide\.notice/);
  assert.match(guidance, /guide\[step\]/);
  assert.doesNotMatch(guidance, /\bhidden\b/);
  assert.doesNotMatch(html, /<form|type="file"/);
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|FileReader|navigator\.|localStorage|sessionStorage/);

  const copy = read('_data/printing.yml');
  for (const locale of ['zh_CN', 'en']) {
    const text = copy.split('\n' + locale + ':\n')[1].split(/\n\w+:\n/)[0];
    const guides = [...text.matchAll(/^  (b12|b3):\n((?:    .+\n)+)/gm)];
    assert.deepEqual(guides.map(m => m[1]), buildings);
    for (const [, key, guide] of guides) {
      assert.deepEqual([...guide.matchAll(/^    (\w+): .+/gm)].map(m => m[1]), ['notice', ...stages]);
      assert.match(guide, /connect: .*?(校外|Off campus)/);
      assert.match(guide, /trouble: .*IT/);
      if (key === 'b12') assert.match(guide, /notice: .*HTTPS.*(证书警告|certificate warning)/);
      else assert.match(guide, /notice: .*HTTP.*(不要登录或上传|Do not sign in or upload)/);
    }
  }
});

function page(readyState = 'complete') {
  const selected = { building: 'b12', stage: 'connect' };
  const options = {
    hidden: true,
    querySelector(selector) {
      const [, group, value] = selector.match(/^input\[name="print-(building|stage)"\](?::checked|\[value="(\w+)"\])$/);
      return {
        value: value || selected[group],
        set checked(on) { if (on) selected[group] = value; },
      };
    },
  };
  const links = buildings.map(printBuilding => Object.assign(new EventTarget(), { dataset: { printBuilding } }));
  const guides = buildings.map(building => {
    const steps = stages.map(stage => ({ dataset: { stage } }));
    return { dataset: { building }, querySelectorAll: s => s === '[data-stage]' && steps };
  });
  const assistant = Object.assign(new EventTarget(), {
    open: false,
    querySelector: s => s === '#print-options' && options,
    querySelectorAll: s => s === '[data-building]' && guides,
  });
  const document = Object.assign(new EventTarget(), {
    readyState,
    getElementById: id => id === 'print-assistant' && assistant,
    querySelectorAll: s => s === 'a[data-print-building]' && links,
  });
  vm.runInNewContext(script, { document });
  function expectGuide(building, stage) {
    assert.equal(options.hidden, false);
    const visible = guides.filter(g => !g.hidden);
    assert.deepEqual(visible.map(g => g.dataset.building), [building]);
    const steps = visible[0].querySelectorAll('[data-stage]').filter(s => !s.hidden);
    assert.deepEqual(steps.map(s => s.dataset.stage), [stage]);
  }
  return { document, assistant, selected, links, options, expectGuide };
}

test('the assistant shows only the selected step, including on a return to an earlier step', () => {
  const { assistant, selected, expectGuide } = page();
  assert.equal(assistant.open, false);
  expectGuide('b12', 'connect');
  assistant.open = true;
  for (const building of buildings) {
    for (const stage of [...stages, 'upload', 'connect']) {
      Object.assign(selected, { building, stage });
      assistant.dispatchEvent(new Event('change'));
      expectGuide(building, stage);
      assert.equal(assistant.open, true);
    }
  }
});

test('language restoration works both before and after initialization', () => {
  const { document, assistant, options, selected, expectGuide } = page('loading');
  assert.equal(options.hidden, true);
  assistant.open = true;
  Object.assign(selected, { building: 'b3', stage: 'collect' });
  document.dispatchEvent(new Event('DOMContentLoaded'));
  expectGuide('b3', 'collect');
  Object.assign(selected, { building: 'b12', stage: 'trouble' });
  assistant.dispatchEvent(new Event('change'));
  expectGuide('b12', 'trouble');
  assert.equal(assistant.open, true);
});

test('direct links still navigate and select the matching building without opening help or resetting the stage', () => {
  const { assistant, links, selected, expectGuide } = page();
  selected.stage = 'upload';
  for (const link of links.reverse()) {
    assert(link.dispatchEvent(new Event('click', { cancelable: true })));
    expectGuide(link.dataset.printBuilding, 'upload');
    assert.equal(assistant.open, false);
  }
});
