'use strict';
// Render the standalone demo against a minimal, non-browser document.
// No network or third-party modules. Check routing and privacy, not visual layout.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const demo = read('docs/demo.html');
const site = read('docs/index.html');
const links = [...new Set(read('README.md').match(/https:\/\/qusaykhadour\.github\.io\/mahfazati\/demo\.html[^)"\s]*/g))];
assert.ok(links.length >= 10, 'Missing direct links to the demo');
assert.match(site, /<iframe[^>]+sandbox="allow-scripts"[^>]+src="demo\.html"/);
assert.ok(site.includes("frame-src 'self'"));
assert.ok(demo.includes("connect-src 'none'"));
assert.doesNotMatch(demo, /<(?:script|img|link|iframe)\b[^>]*(?:src|href)\s*=\s*["'](?:https?:|\/\/|file:)/i);
const code = demo.match(/<script>([\s\S]*?)<\/script>/)[1];
const program = new vm.Script(code + '\n;({page:s.page,dev:s.dev,lang:s.lang,dark:s.dark,body:mainBody(),act,pinField})', {filename:'demo.html'});
function render(search) {
  const elements = new Map();
  const document = {
    addEventListener() {},
    documentElement: {style:{setProperty() {}}},
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, {
        style:{}, offsetHeight:72, clientWidth:1280, clientHeight:900,
        querySelectorAll:() => [],
      });
      return elements.get(id);
    },
  };
  const state = program.runInNewContext({
    document, location:{search}, window:{addEventListener() {}}, URLSearchParams,
  }, {timeout:3000});
  assert.ok(state.body.length > 200 && elements.get('screen').innerHTML.includes(state.body), search);
  assert.equal(document.documentElement.dir, state.lang === 'ar' ? 'rtl' : 'ltr');
  return {...state, screen:elements.get('screen')};
}
for (const link of links) {
  const url = new URL(link);
  const params = url.searchParams;
  const state = render(url.search);
  assert.equal(state.page, params.get('screen') || 'home');
  assert.equal(state.lang, params.get('lang') || 'ar');
  assert.equal(state.dark, params.get('theme') === 'dark');
  assert.equal(state.dev, ({portrait:'port', landscape:'land'})[params.get('device')] || 'phone');
}
const fallback = render('?screen=constructor&lang=other&device=__proto__&theme=unknown');
assert.equal(fallback.page, 'home');
assert.equal(fallback.dev, 'phone');
assert.equal(fallback.lang, 'ar');
assert.equal(fallback.dark, false);

function balances(screen) {
  return ['primary','secondary'].map(slot => {
    const button = screen.innerHTML.match(new RegExp(`<button[^>]*data-act=['"]cycle:${slot}['"][^>]*>(.*?)</button>`, 's'));
    assert.ok(button, 'Missing '+slot+' balance');
    return button[1];
  });
}
for (const lang of ['ar','en']) for (const theme of ['light','dark']) {
  const {act, screen, pinField} = render(`?screen=home&lang=${lang}&theme=${theme}`);
  const original = balances(screen);
  for (const value of original) assert.match(value, /<bdi>[^<]*\d/);
  assert.match(pinField(), /placeholder="••••••"/);
  act('privacy');
  const checkHidden = language => {
    const masked = balances(screen);
    assert.deepEqual(masked.map(html => html.replace(/<[^>]*>/g,'')), ['•••••','•••••'], 'Hidden primary and secondary balances');
    const label = language === 'ar' ? 'المبلغ مخفي' : 'Hidden amount';
    for (const value of masked) {
      assert.ok(value.includes(`aria-label="${label}"`));
      assert.doesNotMatch(value, /\p{Number}|<bdi|class="amount"/u);
    }
    assert.doesNotMatch(screen.innerHTML, /class="amount"/);
  };
  checkHidden(lang);
  const other = lang === 'ar' ? 'en' : 'ar';
  act('lang:'+other);
  checkHidden(other);
  act('lang:'+lang);
  act('privacy');
  assert.deepEqual(balances(screen), original);
  act('privacy');
  act('cycle:primary');
  checkHidden(lang);
  act('cycle:secondary');
  checkHidden(lang);
  act('privacy');
  const control = render(`?screen=home&lang=${lang}&theme=${theme}`);
  control.act('cycle:primary');
  control.act('cycle:secondary');
  const changed = balances(control.screen);
  changed.forEach((value, i) => assert.notEqual(value, original[i]));
  assert.deepEqual(balances(screen), changed);
}
console.log('Demo OK — '+links.length+' public links, sandbox, offline policy, invalid presets and balance privacy (ar/en × light/dark)');
