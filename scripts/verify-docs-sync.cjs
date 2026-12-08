#!/usr/bin/env node
/**
 * verify-docs-sync.cjs — deterministic documentation/CI coherence gate.
 * Zero dependencies, no network, no external commands: exits 0 only when every
 * documented fact matches the code, else 1 with `::error::` lines.
 * Run with: node scripts/verify-docs-sync.cjs   (npm run check:docs)
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

/* digits: Arabic-Indic → ASCII, then `150,000` / `150 000` → `150000` */
const ARABIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const squashNumbers = (text) =>
  text
    .replace(/[٠-٩۰-۹]/g, (ch) => {
      const arabic = ARABIC.indexOf(ch);
      return arabic !== -1 ? String(arabic) : String(PERSIAN.indexOf(ch));
    })
    .replace(/(\d)[,_\u00a0\u2009\u202f ](?=\d{3})/g, '$1');
const statesNumber = (text, value) => squashNumbers(text).includes(String(value));
const toNumber = (raw) => Number(String(raw).replace(/[,_\s]/g, ''));

/* one ✓/✗ line per check */
const results = [];
function check(title, run) {
  const problems = [];
  try {
    run(problems);
  } catch (error) {
    problems.push(`gate crashed while checking this rule: ${error.message}`);
  }
  results.push({ title, problems });
}

const doc = {
  'README.md': read('README.md'),
  'SECURITY.md': read('SECURITY.md'),
  'PRIVACY_POLICY.md': read('PRIVACY_POLICY.md'),
  'CHANGELOG.md': read('CHANGELOG.md'),
};
const appConfig = JSON.parse(read('app.json'));
const pkg = JSON.parse(read('package.json'));
const version = String(appConfig.expo.version);
const versionCode = appConfig.expo.android.versionCode;
const exportSource = read('src/lib/export.ts');
const pinSource = read('src/lib/pin-crypto.ts');

/* numeric `const NAME = 123` declarations; `_` group separators allowed */
function numberConsts(source) {
  const found = new Map();
  const pattern = /(?:^|\n)\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::\s*number\s*)?=\s*([0-9][0-9_]*)\b/g;
  let match;
  while ((match = pattern.exec(source)) !== null) found.set(match[1], toNumber(match[2]));
  return found;
}
const iterationConsts = new Map([...numberConsts(pinSource)].filter(([name]) => /(KDF|ROUND|ITERATION)/i.test(name)));
function resolveIteration(names, preferredValues) {
  for (const name of names) if (iterationConsts.has(name)) return { name, value: iterationConsts.get(name) };
  for (const value of preferredValues) for (const [name, v] of iterationConsts) if (v === value) return { name, value };
  return null;
}
const mfzIterations = resolveIteration(['MFZ_KDF_ITERATIONS', 'MFZ_ITERATIONS', 'MFZ_KDF_ROUNDS', 'MFZ_ROUNDS'], [150000]);
const pinIterations = resolveIteration(['PIN_KDF_ROUNDS', 'PIN_KDF_ITERATIONS', 'PIN_ROUNDS', 'PIN_ITERATIONS'], [100000]);

/* 1 — version sync between app.json and package.json */
check('app.json expo.version equals package.json version', (problems) => {
  if (pkg.version !== version) {
    problems.push(`package.json version is "${pkg.version}" but app.json expo.version is "${version}"`);
  }
});

/* 2 — the same version is stated in every user-facing document */
check(`version ${version} is stated in README/SECURITY/PRIVACY/CHANGELOG`, (problems) => {
  for (const [label, text] of Object.entries(doc)) {
    if (!squashNumbers(text).includes(version)) problems.push(`${label} does not mention the version "${version}"`);
  }
});

/* 3 — versionCode 7 is configured and documented outside the changelog */
check('android.versionCode is 7 and a non-CHANGELOG doc states it', (problems) => {
  if (versionCode !== 7) problems.push(`app.json expo.android.versionCode is ${versionCode}, expected 7`);
  const mention = /versionCode[^0-9]{0,12}7\b/;
  if (!mention.test(doc['SECURITY.md']) && !mention.test(doc['README.md'])) {
    problems.push('neither SECURITY.md nor README.md states `versionCode` 7');
  }
});

/* 4 — crypto strings and KDF figures agree with the code */
check('AES/HMAC/KDF figures match the documented crypto and pin-crypto.ts', (problems) => {
  const docs = [
    ['SECURITY.md', doc['SECURITY.md']],
    ['PRIVACY_POLICY.md', doc['PRIVACY_POLICY.md']],
  ];
  for (const [label, text] of docs) {
    for (const needle of ['AES-256-CTR', 'HMAC-SHA256']) {
      if (!text.includes(needle)) problems.push(`${label} does not mention ${needle}`);
    }
  }
  if (!mfzIterations) problems.push('cannot parse the .mfz iteration constant (expected MFZ_KDF_ITERATIONS or MFZ_ROUNDS = 150_000)');
  if (!pinIterations) problems.push('cannot parse the PIN iteration constant (expected PIN_KDF_ROUNDS or PIN_ROUNDS = 100_000)');
  for (const record of [mfzIterations, pinIterations]) {
    if (!record) continue;
    for (const [label, text] of docs) {
      if (!statesNumber(text, record.value)) {
        problems.push(`${label} never states the ${record.value} iterations coded in ${record.name}`);
      }
    }
  }
  /* any other "N rounds / N دورة" figure must be one the code actually knows */
  const allowed = new Set([1000, 4000, 10000, 12000, ...iterationConsts.values()]);
  const mention = /(?<![\d,])(\d{1,3}(?:[,_ ]\d{3})+|\d+)\s*(?:rounds?|iterations?|دورة|دورات)/gi;
  for (const [label, text] of docs) {
    for (const match of squashNumbers(text).matchAll(mention)) {
      const value = toNumber(match[1]);
      if (value >= 1000 && value <= 10000000 && !allowed.has(value)) {
        problems.push(`${label} states "${value}" iterations, neither a current nor a legacy constant`);
      }
    }
  }
});

/* 5 — the two and only two network scopes, update check disableable */
check('network scopes sp-today.com + api.github.com documented, update check disableable', (problems) => {
  for (const label of ['SECURITY.md', 'PRIVACY_POLICY.md']) {
    for (const host of ['sp-today.com', 'api.github.com']) {
      if (!doc[label].includes(host)) problems.push(`${label} does not mention the ${host} network scope`);
    }
  }
  const arabic = /(تعطيل|إيقاف)[^\n]{0,80}(تحديث|فحص)/;
  const english = /disabl\w*[^\n]{0,80}(update|check)|(update|check)[^\n]{0,60}disabl/i;
  if (!arabic.test(doc['PRIVACY_POLICY.md']) && !english.test(doc['PRIVACY_POLICY.md'])) {
    problems.push('PRIVACY_POLICY.md does not state that the optional update check can be disabled');
  }
});

/* 6 — the Pages site lives at docs/index.html, the old folder is gone */
check('docs/index.html is the site page and docs/Github page/ is gone', (problems) => {
  if (!exists('docs/index.html')) {
    problems.push('docs/index.html is missing — the GitHub Pages site must live at docs/index.html');
  } else if (fs.statSync(path.join(ROOT, 'docs', 'index.html')).size === 0) {
    problems.push('docs/index.html is empty');
  }
  if (exists('docs/Github page')) {
    problems.push('docs/Github page/ still exists — move its content into docs/index.html and delete it');
  }
});

/* 7 — the documented movement cap equals MAX_MULTI_TX */
check('documented movement cap equals MAX_MULTI_TX', (problems) => {
  const declaration = exportSource.match(/MAX_MULTI_TX\s*(?::\s*number\s*)?=\s*([0-9][0-9_]*)/);
  if (!declaration) {
    problems.push('cannot parse MAX_MULTI_TX from src/lib/export.ts');
    return;
  }
  const cap = toNumber(declaration[1]);
  for (const label of ['SECURITY.md', 'PRIVACY_POLICY.md', 'README.md']) {
    if (!statesNumber(doc[label], cap)) problems.push(`${label} never states the ${cap}-movement export cap`);
  }
  const claim = /(\d[\d,]{0,7})\s*(?:rows?|transactions?|movements?|حركة|حركات)/gi;
  for (const label of ['SECURITY.md', 'PRIVACY_POLICY.md']) {
    for (const match of squashNumbers(doc[label]).matchAll(claim)) {
      const stated = toNumber(match[1]);
      if (stated !== cap && stated >= 10) {
        problems.push(`${label} documents a ${stated}-movement cap, but MAX_MULTI_TX is ${cap}`);
      }
    }
  }
});

/* 8 — Play invariants: no all-files access, APKs only opened in a browser */
check('no MANAGE_EXTERNAL_STORAGE grant and APK handling is browser-only', (problems) => {
  const android = appConfig.expo.android || {};
  const granted = Array.isArray(android.permissions) ? android.permissions : [];
  if (granted.some((permission) => /MANAGE_EXTERNAL_STORAGE/.test(permission))) {
    problems.push('app.json grants MANAGE_EXTERNAL_STORAGE in expo.android.permissions');
  }
  const withoutBlocked = read('app.json').replace(/"blockedPermissions"\s*:\s*\[[^\]]*\]/g, '');
  if (/MANAGE_EXTERNAL_STORAGE/.test(withoutBlocked)) {
    problems.push('MANAGE_EXTERNAL_STORAGE appears in app.json outside blockedPermissions');
  }
  const neverInstalls =
    /(never (downloads?|installs?)|does not (download|install))[^.\n]{0,120}APK|APK[^.\n]{0,120}(never (downloaded|installed)|not downloaded)/i;
  if (!neverInstalls.test(doc['SECURITY.md'])) {
    problems.push('SECURITY.md does not state that the app never downloads or installs an APK');
  }
  if (!/browser/i.test(doc['SECURITY.md'])) problems.push('SECURITY.md does not state that an update is opened in the browser');
});

/* report */
let failed = 0;
results.forEach((result, index) => {
  if (result.problems.length === 0) return console.log(`✓ ${index + 1}. ${result.title}`);
  failed += 1;
  console.log(`✗ ${index + 1}. ${result.title}`);
  for (const problem of result.problems) {
    console.log(`    - ${problem}`);
    console.log(`::error file=scripts/verify-docs-sync.cjs::[docs-sync] ${problem}`);
  }
});
console.log('');
console.log(
  failed === 0
    ? `Docs sync OK — ${results.length}/${results.length} checks passed (version ${version}, versionCode ${versionCode}).`
    : `Docs sync FAILED — ${failed}/${results.length} checks failed (version ${version}, versionCode ${versionCode}).`,
);
process.exit(failed === 0 ? 0 : 1);
