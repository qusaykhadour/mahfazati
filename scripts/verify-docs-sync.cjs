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

/* digits: Arabic-Indic → ASCII, then `150,000` / `150٬000` / `150 000` → `150000` */
const ARABIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const squashNumbers = (text) =>
  text
    .replace(/[٠-٩۰-۹]/g, (ch) => {
      const arabic = ARABIC.indexOf(ch);
      return arabic !== -1 ? String(arabic) : String(PERSIAN.indexOf(ch));
    })
    .replace(/(\d)[,_\u066c\u00a0\u2009\u202f ](?=\d{3})/g, '$1');
const statesNumber = (text, value) => squashNumbers(text).includes(String(value));
const toNumber = (raw) => Number(String(raw).replace(/[,_\s\u066c]/g, ''));

/* one ✓/✗ line per check; `skipped` holds soft checks that cannot run yet */
const results = [];
const skipped = [];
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
const EXPECTED_VERSION = '4.6.7';
const EXPECTED_VERSION_CODE = 40;
/* Recorded full `npm test` run, not a substitute for the test gate itself. */
const TESTS_RUN = 2074;
const TESTS_PASSED = 2064;
const TESTS_FAILED = 10;
const TESTS_SKIPPED = 0;
const SUITES_RUN = 139;
const testSummary = `${TESTS_RUN} tests run across ${SUITES_RUN} suites: ${TESTS_PASSED} passed, ${TESTS_FAILED} failed, ${TESTS_SKIPPED} skipped`;
const RELEASE_DATE_EN = 'December 31, 2026';
const RELEASE_DATE_AR = '٣١ ديسمبر ٢٠٢٦';
const RELEASE_DATE_ISO = '2026-12-31';
const RELEASE_DATE_AR_WESTERN = '31 ديسمبر 2026';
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
  const lock = JSON.parse(read('package-lock.json'));
  if (version !== EXPECTED_VERSION || lock.version !== version || lock.packages?.['']?.version !== version) {
    problems.push(`app.json and both root package-lock versions must match ${EXPECTED_VERSION}`);
  }
  if (appConfig.expo.extra?.releaseDate !== RELEASE_DATE_ISO) {
    problems.push('app.json expo.extra.releaseDate does not match the release date');
  }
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

/* 3 — the configured versionCode is documented outside the changelog */
check(`android.versionCode is ${versionCode} and a non-CHANGELOG doc states it`, (problems) => {
  if (versionCode !== EXPECTED_VERSION_CODE) {
    problems.push(`app.json expo.android.versionCode is ${versionCode}, expected ${EXPECTED_VERSION_CODE}`);
  }
  const mention = new RegExp(`versionCode[^0-9]{0,12}${versionCode}\\b`, 'i');
  if (!mention.test(doc['SECURITY.md']) && !mention.test(doc['README.md'])) {
    problems.push(`neither SECURITY.md nor README.md states \`versionCode\` ${versionCode}`);
  }
});

/* 3b — the public site and agent instructions carry the release identity/date */
check('site, demo and AGENTS.md match the release version, versionCode and date', (problems) => {
  const site = read('docs/index.html');
  const demo = read('docs/demo.html');
  const dateMetadata = `name="release-date" content="${RELEASE_DATE_ISO}"`;
  const versionMetadata = `name="application-version" content="${version} (${versionCode})"`;
  if (!site.includes(dateMetadata) || !site.includes(versionMetadata)) {
    problems.push('docs/index.html release metadata is stale');
  }
  if (!demo.includes(dateMetadata) || !demo.includes(versionMetadata) ||
      !squashNumbers(demo).includes(`versionCode ${versionCode} · Release · Tests: ${testSummary}`)) {
    problems.push('docs/demo.html release metadata or test results are stale');
  }
  const lab = read('docs/01-workplan.md').split('### F4')[1]?.split('\n## ')[0] ?? '';
  for (const token of ['qusaykhadour/mahfazati-qa-agents', 'mahfazati-qa-x86_64.apk',
    'Redmi Pad 2', '1280x800', '800x1280', '390x844', version, `versionCode ${versionCode}`,
     testSummary]) {
    if (!squashNumbers(lab).includes(token)) problems.push(`F4 contract missing ${token}`);
  }
  const agents = read('AGENTS.md');
  for (const [label, text] of [['docs/index.html', site], ['AGENTS.md', agents]]) {
    if (!text.includes(version)) problems.push(`${label} does not mention the version "${version}"`);
    if (!new RegExp(`versionCode[^0-9]{0,12}${versionCode}\\b`, 'i').test(text)) {
      problems.push(`${label} does not mention versionCode ${versionCode}`);
    }
    if (/\b4\.(?:3\.[012]|4\.0|5\.0)\b/.test(text) || /versionCode[^0-9]{0,12}(?:2[789]|3[01])\b/i.test(text)) {
      problems.push(`${label} still contains a previous release identity`);
    }
  }
  if (!site.includes(RELEASE_DATE_AR)) {
    problems.push(`docs/index.html does not state the Arabic release date ${RELEASE_DATE_AR}`);
  }
  if (!site.includes(RELEASE_DATE_EN)) {
    problems.push(`docs/index.html does not state the English release date ${RELEASE_DATE_EN}`);
  }
  if (!agents.includes(RELEASE_DATE_EN)) {
    problems.push(`AGENTS.md does not state the release date ${RELEASE_DATE_EN}`);
  }
});

check('release identity, date and test totals agree across current documents', (problems) => {
  const sources = {
    ...doc,
    'CHANGELOG.md': doc['CHANGELOG.md'].split(/\n## \[/)[1] ?? '',
    'docs/index.html': read('docs/index.html'),
    'AGENTS.md': read('AGENTS.md'),
    'PROJECT_HANDOVER.md': read('PROJECT_HANDOVER.md').split('## 15.')[0].slice(0, 500),
    'docs/01-workplan.md': read('docs/01-workplan.md').split('## 4.3.2')[0],
    'docs/03-decisions.md': read('docs/03-decisions.md').split(/(?=^## 20\d\d-\d\d-\d\d)/m).at(-1),
  };
  for (const [label, raw] of Object.entries(sources)) {
    const text = squashNumbers(raw);
    if (!text.includes(version) || !new RegExp(`versionCode\\D{0,12}${versionCode}\\b`, 'i').test(text)) {
      problems.push(`${label} must identify release ${version} / ${versionCode}`);
    }
    if (!text.includes(RELEASE_DATE_EN) && !text.includes(RELEASE_DATE_ISO)) {
      problems.push(`${label} has no current release date`);
    }
    if (/unpublished|ready for preview|Download available (upon|once)|يتاح التنزيل عند نشر|غير منشور|(?:4\.5\.1|٤\.٥\.١)[^\n]{0,60}(?:official release|has been published|تم نشره)/i.test(text)) {
      problems.push(`${label} has contradictory release status`);
    }
    if (['README.md', 'CHANGELOG.md', 'docs/index.html', 'SECURITY.md', 'PRIVACY_POLICY.md',
      'AGENTS.md', 'docs/01-workplan.md', 'docs/03-decisions.md'].includes(label) && !text.includes(testSummary)) {
      problems.push(`${label} test results are stale`);
    }
  }
  for (const label of ['SECURITY.md', 'PRIVACY_POLICY.md']) {
    const header = sources[label].split('\n').slice(0, 7).join(' ');
    if (!header.includes(RELEASE_DATE_EN) || !header.includes(RELEASE_DATE_AR_WESTERN) ||
        !header.includes('Release') || !header.includes(version)) problems.push(`${label} header is stale`);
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

/* ---- helpers shared by checks 9–11 (deterministic, offline, zero deps) ---- */

/* SQLCipher يجوز ذكره فقط ليُقال إنه غير مستخدم */
const notUsingSqlCipher =
  /(no SQLCipher|SQLCipher is not used|SQLCipher[^.\n]{0,40}not used|not used[^.\n]{0,40}SQLCipher|لا نستخدم SQLCipher|بدون SQLCipher|دون SQLCipher|SQLCipher غير مستخدم)/i;

/* A schema proves infrastructure exists, not that the UI ledger migrated. */
const falseLiveSqliteClaims = [
  /the live store is[^\n]{0,50}(?:encrypted )?SQLite/i,
  /the storage engine is now encrypted\s*`?SQLite/i,
  /محرّك التخزين صار[^\n]{0,30}SQLite/,
  /لم يبقَ المخزون كتلة JSON/,
  /the store is no longer one JSON blob/i,
];

/* الملفات النصية المفحوصة: كل src/ + ملفا الجذر (وi18n JSON داخل src أصلاً) */
const SOURCE_EXT = /\.(?:ts|tsx|js|jsx|mjs|cjs|json)$/i;
function sourceFiles() {
  const files = [];
  const walk = (absDir) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile() && SOURCE_EXT.test(entry.name)) files.push(abs);
    }
  };
  const srcRoot = path.join(ROOT, 'src');
  if (fs.existsSync(srcRoot)) walk(srcRoot);
  for (const rel of ['app.json', 'package.json']) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs)) files.push(abs);
  }
  return files;
}

/* تقشير التعليقات قبل البحث عن استعمال API: التعليق ليس كوداً */
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(?<!:)\/\/[^\n]*/g, '');
}

/* 9 — retain the SQLite architecture facts, with an explicit infrastructure scope. */
check('SQLite infrastructure documented: expo-sqlite + WAL + no SQLCipher + column-level encryption', (problems) => {
  for (const label of ['SECURITY.md', 'PRIVACY_POLICY.md']) {
    const text = doc[label];
    if (!/expo-sqlite/i.test(text)) {
      problems.push(`${label} does not name the \`expo-sqlite\` storage engine`);
    }
    if (!/\bWAL\b/.test(text)) {
      problems.push(`${label} does not mention \`WAL\` journaling`);
    }
    if (!/SQLCipher/.test(text)) {
      problems.push(`${label} does not mention SQLCipher at all`);
    } else if (!notUsingSqlCipher.test(text)) {
      problems.push(`${label} mentions SQLCipher without stating that it is not used`);
    }
    if (!/(column|حقل)/i.test(text)) {
      problems.push(`${label} does not describe encryption at the column/field level`);
    }
    if (!/(infrastructure|تهيئة|بنية تحتية)/i.test(text) || !/(schema|مخطط)/i.test(text) || !/(migration|هجرات|ترحيل)/i.test(text) || !/(envelope|مغلّف|المغلف)/i.test(text)) {
      problems.push(`${label} must scope SQLite to infrastructure/schema, migrations and the key-envelope core`);
    }
  }
});

/* 10 — check the actual ledger route, never infer activation from schema existence. */
check('live ledger is store.tsx -> storage.ts -> encrypted AsyncStorage; SQLite is infrastructure', (problems) => {
  const storeSource = stripComments(read('src/lib/store.tsx'));
  const storageSource = stripComments(read('src/lib/storage.ts'));
  if (!/import\s*\{[^}]*\bloadDB\b[^}]*\}\s*from\s*['"]\.\/storage['"]/.test(storeSource) || !/await\s+loadDB\(/.test(storeSource) || !/await\s+saveDB\(/.test(storeSource)) {
    problems.push('cannot verify the live StoreProvider loadDB/saveDB route through ./storage; review the storage documentation');
  }
  if (!/AsyncStorage\.getItem\(activeKey\)/.test(storageSource) || !/const\s+payload\s*=\s*await\s+encryptText\(json\)/.test(storageSource) || !/await\s+AsyncStorage\.setItem\(dataKey,\s*payload\)/.test(storageSource)) {
    problems.push('cannot verify encrypted payload persistence in storage.ts; review the storage documentation');
  }
  for (const label of ['README.md', 'SECURITY.md', 'PRIVACY_POLICY.md']) {
    const text = doc[label];
    for (const needle of ['store.tsx', 'storage.ts', 'AsyncStorage']) {
      if (!text.includes(needle)) problems.push(`${label} does not state the live ledger route (${needle})`);
    }
    if (!/(encrypted payload|حمولة مشفّرة|حمولة مشفرة)/i.test(text) || !/(not the live ledger|ليست الدفتر الحي)/i.test(text)) {
      problems.push(`${label} must distinguish the encrypted payload of the live ledger from SQLite infrastructure`);
    }
    for (const pattern of falseLiveSqliteClaims) {
      if (pattern.test(doc[label])) {
        problems.push(`${label} incorrectly claims SQLite is the live ledger (matched ${pattern})`);
      }
    }
  }
});

/* 11 — no UTF-8 BOM and no executable I18nManager.forceRTL anywhere in tracked source */
check('no UTF-8 BOM and no I18nManager.forceRTL in tracked source', (problems) => {
  for (const abs of sourceFiles()) {
    const label = path.relative(ROOT, abs).split(path.sep).join('/');
    const bytes = fs.readFileSync(abs);
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      problems.push(`${label}: file starts with a UTF-8 BOM`);
    }
    // التعليقات تُقشَّر أولاً: ذكر المنع في تعليق توثيقي ليس استعمالاً للـ API
    const code = stripComments(bytes.toString('utf8'));
    if (/forceRTL/.test(code)) {
      problems.push(`${label}: executable code references I18nManager.forceRTL (RTL is derived from src/lib/rtl.ts only)`);
    }
  }
});

/* 12 — the v3.6.0 launcher-shortcut surface is documented precisely */
check('launcher shortcuts documented: 4 deep links, no amount/save, LockGate, memory-only pending route', (problems) => {
  const security = doc['SECURITY.md'];
  const readme = doc['README.md'];
  const privacy = doc['PRIVACY_POLICY.md'];

  /* كل رابط من الروابط الأربعة مذكور حرفياً في سياسة الأمان */
  const deepLinks = [
    'mahfazati://tx-new?kind=expense&source=shortcut',
    'mahfazati://tx-new?kind=income&source=shortcut',
    'mahfazati://tx-new?kind=transfer&source=shortcut',
    'mahfazati://transactions?focus=search&source=shortcut',
  ];
  for (const link of deepLinks) {
    if (!security.includes(link)) {
      problems.push(`SECURITY.md does not document the ${link} shortcut deep link`);
    }
  }

  /* السطح موصوف بالعربية والإنجليزية في README كما في بقية الوثيقة */
  if (!/shortcuts?/i.test(readme)) problems.push('README.md never mentions the launcher shortcuts (English)');
  if (!/اختصار/.test(readme)) problems.push('README.md never mentions the launcher shortcuts (Arabic)');

  /* القفل يبقى بوابةً قبل كل رابط عميق */
  if (!/LockGate/.test(security)) {
    problems.push('SECURITY.md does not state that LockGate still gates every shortcut deep link');
  }

  /* لا حفظ تلقائي من رابط */
  const noAutoSave = /no automatic sav|not auto-saved|never saved automatically|no auto-save/i;
  const noAutoSaveAr = /لا حفظ تلقائي|بلا حفظ تلقائي/;
  if (!noAutoSave.test(security) && !noAutoSaveAr.test(security)) {
    problems.push('SECURITY.md does not state that a shortcut never saves automatically');
  }

  /* الوجهة المعلّقة في الذاكرة فقط (لا قرص ولا تخزين دائم) */
  const memoryOnly = /in memory only|in the app's memory only|في الذاكرة فقط|في ذاكرة التطبيق فقط/;
  if (!memoryOnly.test(security) && !memoryOnly.test(privacy)) {
    problems.push('neither SECURITY.md nor PRIVACY_POLICY.md states that the pending shortcut route lives in memory only');
  }

  /* لا رابط موثَّق يحمل مبلغاً أو أمر حفظ أو ملاحظة */
  const documentedLinks =
    `${security}\n${readme}\n${privacy}`.match(/mahfazati:\/\/[^\s<>"'()\]]+/g) || [];
  for (const link of documentedLinks) {
    if (/[?&](amount|save|note)=/.test(link)) {
      problems.push(`a documented shortcut deep link carries a forbidden parameter: ${link}`);
    }
  }
});


/* 13 — the v3.7.0 Google Play package is present.
 * Soft on purpose: `docs/play-store/` is written by a parallel task, so a file that
 * has not landed yet is reported as a skip note and never fails the gate. Once the
 * listing and the CSV both exist, their content is checked for real. */
const STORE_DIR = 'docs/play-store';
const storeFiles = () => {
  const dir = path.join(ROOT, STORE_DIR);
  if (!exists(STORE_DIR)) return { names: [], listing: null, csv: null };
  const names = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
  const listing = names.find((name) => /listing[^/]*\.md$/i.test(name)) || null;
  const csv = names.find((name) => /data[-_ ]?safety.*\.csv$/i.test(name)) || names.find((name) => /\.csv$/i.test(name)) || null;
  return { names, listing, csv };
};
const store = storeFiles();
if (!store.listing || !store.csv) {
  const missing = [!store.listing && 'store listing markdown (STORE_LISTING.md)', !store.csv && 'data-safety CSV'].filter(Boolean);
  skipped.push(
    `${STORE_DIR}/ is missing ${missing.join(' + ')} — the Google Play package check is skipped for now` +
      ` (present: ${store.names.join(', ') || 'nothing'})`,
  );
} else {
  check('Google Play package present and non-empty: store listing + data-safety CSV', (problems) => {
    for (const name of [store.listing, store.csv]) {
      const bytes = fs.readFileSync(path.join(ROOT, STORE_DIR, name));
      if (bytes.length < 64) problems.push(`${STORE_DIR}/${name} exists but is empty or a stub (${bytes.length} bytes)`);
    }
  });
}


/* The 19 reference illustrations keep the owner-approved design, colors and
 * geometry. Only their embedded release/test text changes for the release. */
const referenceArtwork = new Set([
  'assets/banners/architecture-ar-dark.svg',
  'assets/banners/architecture-ar-light.svg',
  'assets/banners/architecture-dark.svg',
  'assets/banners/architecture-light.svg',
  'assets/banners/hero-dark.svg',
  'assets/banners/hero-light.svg',
  'assets/brand/hero-banner-dark.svg',
  'assets/brand/hero-banner-light.svg',
  'assets/brand/security-architecture.svg',
  'docs/assets/architecture-flow.svg',
  'docs/assets/banners/architecture-dark.svg',
  'docs/assets/banners/architecture-light.svg',
  'docs/assets/banners/hero-dark.svg',
  'docs/assets/banners/hero-light.svg',
  'docs/assets/brand/hero-banner-dark.svg',
  'docs/assets/brand/hero-banner-light.svg',
  'docs/assets/brand/security-architecture.svg',
  'docs/assets/hero-banner.svg',
  'docs/assets/highlights-cards.svg',
]);
const decodeXml = (text) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, entity) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(Number(lower.slice(1)));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[lower] ?? whole;
  });
/** visible SVG text + accessible attributes; style/script bodies are ignored */
function svgVisibleText(source) {
  const attrs = [];
  for (const match of source.matchAll(/\b(?:aria-label|aria-description|alt|title)="([^"]*)"/g)) {
    attrs.push(match[1]);
  }
  const body = source
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, '\n');
  return decodeXml(`${attrs.join('\n')}\n${body}`);
}
function walkSvg(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSvg(abs, out);
    else if (entry.isFile() && /\.svg$/i.test(entry.name)) out.push(abs);
  }
}
const SVG_COUNT_RULES = [
  {
    kind: 'total test count',
    expected: TESTS_RUN,
    pattern: /(?<![0-9])(\d+)\s+tests?\s+run\b/gi,
  },
  {
    kind: 'passing test count',
    expected: TESTS_PASSED,
    pattern: /(?<![0-9])(\d+)\+?\s+(?:tests?\s+passed|passing\s+tests?)/gi,
  },
  {
    kind: 'passing test count',
    expected: TESTS_PASSED,
    pattern: /(?<![0-9])(\d+)\s+اختبار\S*\s+ناجح/gi,
  },
  {
    kind: 'skipped count',
    expected: TESTS_SKIPPED,
    pattern: /(?<![0-9])(\d+)\s+(?:tests?\s+)?skipped\b/gi,
  },
  {
    kind: 'skipped count',
    expected: TESTS_SKIPPED,
    pattern: /(?<![0-9])(\d+)\s+اختبار\S*\s+(?:متخط|متجاوز)/gi,
  },
  {
    kind: 'suite count',
    expected: SUITES_RUN,
    pattern: /(?<![0-9])(\d+)\s+(?:test\s+)?suites?\b/gi,
  },
  {
    kind: 'suite count',
    expected: SUITES_RUN,
    pattern: /(?<![0-9])(\d+)\s+مجموعة(?:\s+اختبار)?/gi,
  },
];
check('Reference artwork is intact, other SVG metadata is current and paired copies stay identical', (problems) => {
  const snapshot = [...referenceArtwork].map(file => [file, read(file).replace(/\r\n/g, '\n')]);
  const digest = require('node:crypto').createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  if (digest !== '82560f09e3489d1f68893dd903b1ecc5645928dffc03a73f99734f40c92012d4') {
    problems.push(`Reference artwork differs from the approved v${version} text-updated snapshot`);
  }
  const roots = ['docs/assets', 'assets'];
  const svgFiles = [];
  for (const root of roots) walkSvg(path.join(ROOT, root), svgFiles);
  if (svgFiles.length === 0) {
    problems.push('no SVG assets found under docs/assets or assets — the SVG sweep scanned nothing');
    return;
  }
  for (const abs of svgFiles) {
    const rel = path.relative(ROOT, abs).split(path.sep).join('/');
    const raw = fs.readFileSync(abs, 'utf8');
    const text = squashNumbers(svgVisibleText(raw));
    if (referenceArtwork.has(rel) && !text.includes(`Mahfazati v${version} · versionCode ${versionCode} · ${RELEASE_DATE_ISO} · ${testSummary}.`)) {
      problems.push(`${rel}: release metadata is missing or stale`);
    }
    const seen = new Set();
    const report = (message) => {
      if (seen.has(message)) return;
      seen.add(message);
      problems.push(`${rel}: ${message}`);
    };
    for (const match of text.matchAll(/(?<![0-9A-Za-z])v?(\d+\.\d+\.\d+)(?![0-9A-Za-z])/g)) {
      if (match[1] !== version) {
        report(`stale version "${match[0]}" (expected ${version})`);
      }
    }
    for (const match of text.matchAll(/versionCode[^0-9]{0,12}(\d+)/gi)) {
      if (Number(match[1]) !== versionCode) {
        report(`stale versionCode "${match[0].trim()}" (expected ${versionCode})`);
      }
    }
    for (const rule of SVG_COUNT_RULES) {
      for (const match of text.matchAll(rule.pattern)) {
        const stated = Number(match[1]);
        if (stated !== rule.expected) {
          report(`stale ${rule.kind} "${match[0].trim()}" (expected ${rule.expected})`);
        }
      }
    }
  }
  /* copies shared between assets/ and docs/assets/ must not drift apart */
  const docsAssets = path.join(ROOT, 'docs/assets');
  let pairedCopies = 0;
  if (fs.existsSync(docsAssets)) {
    const walkPairs = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) walkPairs(abs);
        else if (entry.isFile() && /\.svg$/i.test(entry.name)) {
          const rel = path.relative(docsAssets, abs);
          const rootCopy = path.join(ROOT, 'assets', rel);
          if (!fs.existsSync(rootCopy)) continue;
          pairedCopies += 1;
          if (!fs.readFileSync(rootCopy).equals(fs.readFileSync(abs))) {
            problems.push(`assets/${rel.split(path.sep).join('/')} differs from docs/assets/${rel.split(path.sep).join('/')}`);
          }
        }
      }
    };
    walkPairs(docsAssets);
  }
  if (pairedCopies !== 10) problems.push(`expected 10 shared SVG pairs, found ${pairedCopies}`);
});

/* 13 — الترميز: لا UTF-8 BOM ولا محارف مشوّهة (Mojibake) في أي ملف نصي */
const TEXT_EXT = /\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|txt|html|css|svg)$/i;
/** ملفات ويندوز التي تحتاج BOM فعلاً (PowerShell 5.1) — مستثناة صراحةً */
const BOM_ALLOWED_EXT = /\.(?:ps1|bat|cmd)$/i;
/**
 * بصمة «UTF-8 مقروء كـ Latin-1/cp1252»: بايت تمهيدي عالي (U+00C2, U+00C3,
 * U+00D0, U+00D1, U+00D8, U+00D9 …) متبوعاً بمحرف في نطاق 0x80–0xFF.
 * النص السليم — عربياً أو إنجليزياً — لا يحمل تسلسلاً كهذا؛ الأقواس العربية «» و×
 * لا تُطابق لأن شرطها أن يبدأ التسلسل ببايت تمهيدي.
 *
 * ملاحظة مهمة: هذا الملف نفسه لا يحتوي مثالاً حرفياً للمحارف المشوّهة، وإلا كشف نفسه.
 */
const MOJIBAKE = /[\u00c2\u00c3\u00d0\u00d1\u00d8\u00d9\u00ce\u00cf\u00e2\u00f0\u00f9][\u0080-\u00ff]/;
const REPLACEMENT_CHAR = /\ufffd/;

function textFiles() {
  const files = [];
  const walk = (absDir) => {
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile() && TEXT_EXT.test(entry.name)) files.push(abs);
    }
  };
  for (const dir of ['src', 'docs', 'scripts']) walk(path.join(ROOT, dir));
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (entry.name.startsWith('.env')) continue;
    if (!entry.isFile() || !TEXT_EXT.test(entry.name)) continue;
    if (entry.name === 'package-lock.json') continue;
    files.push(path.join(ROOT, entry.name));
  }
  return files;
}

check('Every text file is clean UTF-8: no BOM, no mojibake, no replacement characters', (problems) => {
  const files = textFiles();
  if (files.length < 50) {
    problems.push(`only ${files.length} text files found — the encoding sweep scanned nothing`);
    return;
  }
  for (const abs of files) {
    const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
    const bytes = fs.readFileSync(abs);
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      if (!BOM_ALLOWED_EXT.test(abs)) {
        problems.push(`${rel} starts with a UTF-8 BOM — remove it (a Windows script that needs one is exempt)`);
      }
    }
    const text = bytes.toString('utf8');
    const mojibake = text.match(MOJIBAKE);
    if (mojibake) {
      const line = text.slice(0, mojibake.index).split('\n').length;
      problems.push(
        `${rel}:${line} has mojibake — UTF-8 bytes decoded as Latin-1/cp1252 (a high lead byte followed by one in 0x80–0xFF); re-save the file as UTF-8`,
      );
    }
    if (REPLACEMENT_CHAR.test(text)) {
      problems.push(`${rel} contains U+FFFD — a byte was lost when the file was decoded, re-save it as UTF-8`);
    }
  }
});

check('public interactive demo and repository links', (problems) => {
  try {
    require('./verify-demo.cjs');
  } catch (error) {
    problems.push(String(error.message).slice(0, 320));
  }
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
if (skipped.length > 0) {
  for (const note of skipped) console.log(`· ${note}`);
  console.log('');
}
console.log(
  failed === 0
    ? `Docs sync OK — ${results.length}/${results.length} checks passed (version ${version}, versionCode ${versionCode}).`
    : `Docs sync FAILED — ${failed}/${results.length} checks failed (version ${version}, versionCode ${versionCode}).`,
);
process.exit(failed === 0 ? 0 : 1);
