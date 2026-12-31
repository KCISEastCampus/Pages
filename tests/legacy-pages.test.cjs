const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const studentSite = 'https://kcp.kcisec.site/';
const languages = [
  { prefix: '/', other: '/en/', locale: 'zh_CN', learning: '校园精选资源', login: '密码说明' },
  { prefix: '/en/', other: '/', locale: 'en', learning: 'featured-campus-resources', login: 'login-help' },
];

test('both support guides explain sign-in, feedback and the limits of anonymity before leaving the portal', () => {
  for (const { prefix, other, locale } of languages) {
    const guide = read(prefix.slice(1) + 'app/index.md');
    assert.ok(guide.includes('translation_url: ' + other + 'app/'));
    assert.ok(guide.includes('class="back-link" href="' + prefix + '"'));
    const action = guide.match(/<a [^>]*class="app-link primary-link"[^>]*>/)[0];
    assert.equal(action.match(/href="([^"]+)"/)[1], studentSite);
    assert.match(action, /target="_blank" rel="noopener noreferrer"/);
    const instructions = guide.slice(0, guide.indexOf(action));
    for (const label of ['学号', '生日', 'YYYYMMDD', '反馈', '回执', '我的 → 联系与反馈']) {
      assert.ok(instructions.includes(label), locale + ' needs ' + label);
    }
    assert.doesNotMatch(guide, /<form\b|\d{8}/);
    if (locale === 'en') {
      assert.match(instructions, /anonymously[\s\S]*real name[\s\S]*privately/);
      assert.match(instructions, /Chinese in a new tab[\s\S]*already signed in/);
      assert.match(instructions, /student ID[\s\S]*date of birth[\s\S]*eight digits/);
      assert.match(instructions, /submit feedback[\s\S]*save your receipt/);
    } else {
      assert.match(instructions, /匿名[\s\S]*实名[\s\S]*单独联系老师/);
      assert.match(instructions, /新标签页[\s\S]*已登录[\s\S]*8 位数字/);
    }
  }
});

test('the static public PMP refresh and every manual fallback go directly to the KCP student site', () => {
  const html = read('pmp/index.html');
  const refresh = html.match(/http-equiv="refresh" content="0;\s*url=([^"]+)"/i);
  assert.equal(refresh?.[1], studentSite);
  const links = Array.from(html.matchAll(/<a [^>]*href="([^"]+)"/g), match => match[1]);
  assert.ok(links.length > 0);
  assert.deepEqual([...new Set(links)], [studentSite]);
  assert.doesNotMatch(html, /<script\b|codemao/i);
});

test('V50 preserves the four manual choices, campus return and one local bookmark alias', () => {
  const page = read('v50/index.html');
  assert.match(page, /^layout: legacy$/m);
  assert.doesNotMatch(page, /redirect_to|http-equiv|<script\b|Math\.random|window\.location/i);
  assert.match(page, /href="\/"[^>]*>.*返回校园导航/);
  assert.match(page, /娱乐页.*新标签页/);
  const choices = Array.from(page.matchAll(/^\s+url: (https:\/\/\S+)/gm), m => m[1]);
  assert.deepEqual(choices.sort(), [
    'https://m.kfc.com.cn/', 'https://www.bkchina.cn/',
    'https://www.cnhls.com/', 'https://www.mcdonalds.com.cn/',
  ]);
  const loop = page.match(/for restaurant in page\.restaurants([\s\S]*?)endfor/)[1];
  assert.match(loop, /<a [^>]*href="{{ restaurant\.url \| escape }}"[^>]*target="_blank" rel="noopener noreferrer"/);
  assert.match(loop, /restaurant\.name/);
  assert.match(loop, /include icon\.html name="arrow-up-right"/);
  assert.match(read('vivo50/index.md'), /^redirect_to: \/v50\/$/m);
});

test('simple views share the service groups and login text and keep language-specific learning links', () => {
  for (const { prefix, other, locale, learning, login } of languages) {
    const page = read(prefix.slice(1) + 'old/index.md');
    assert.match(page, /^layout: legacy$/m);
    assert.ok(page.includes('language: ' + locale));
    assert.ok(page.includes('translation_url: ' + other + 'old/'));
    assert.ok(page.includes('](' + prefix + ')'));
    const groups = Array.from(page.matchAll(/include quick-links\.html group="([^"]+)"/g), m => m[1]);
    assert.deepEqual(groups, ['shortcuts', 'services']);
    assert.ok(page.includes('id="' + learning + '"'));
    if (locale === 'zh_CN') assert.ok(page.includes('id="学习与学生支持"'));
    assert.ok(page.includes('href="https://academic.kcisec.site/"'));
    assert.ok(page.includes('href="' + prefix + 'app/"'));
    const featured = page.match(/id="paperpick-featured" href="([^"]+)"/)[1];
    const paperpick = new URL(featured.replaceAll('&amp;', '&'));
    assert.equal(paperpick.origin + paperpick.pathname, 'https://paperpick.app/');
    assert.equal(paperpick.searchParams.get('utm_source'), 'pages');
    assert.ok(page.includes('id="' + login + '"'));
    for (const key of ['login_title', 'login_help']) {
      assert.ok(page.includes('site.data.lang[page.language].' + key));
      assert.ok(read('_data/lang/' + locale + '.yml').includes(key + ': '));
    }
  }
});

test('the documented bilingual service example uses a symbol in the shared sprite', () => {
  const example = read('README.md').match(/```yaml([\s\S]*?)```/)[1];
  for (const field of ['name', 'name_en', 'detail', 'detail_en', 'url']) {
    assert.ok(example.includes(field + ': '));
  }
  const icon = example.match(/icon:\s*([\w-]+)/)[1];
  assert.ok(read('assets/images/icons.svg').includes('id="' + icon + '"'));
});
