#!/usr/bin/env node
/**
 * يفشل عند وجود مفتاح في كتالوغ لكنه ناقص في آخر، أو مفتاح بلا قيمة نصية.
 * الاستعمال: node scripts/check-i18n.js
 */
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'src', 'lib', 'i18n');
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.json'));

if (files.length < 2) {
  console.error(`i18n: expected at least 2 catalogs in ${dir}, found ${files.length}`);
  process.exit(1);
}

const catalogs = files.map((f) => ({
  name: f,
  keys: Object.keys(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))),
}));

const base = catalogs[0];
const baseSet = new Set(base.keys);
let failed = false;

for (const { name, keys } of catalogs.slice(1)) {
  const other = new Set(keys);
  const missing = base.keys.filter((k) => !other.has(k));
  const extra = keys.filter((k) => !baseSet.has(k));
  if (missing.length) {
    failed = true;
    console.error(`i18n: ${name} is missing ${missing.length} key(s) present in ${base.name}:`);
    for (const k of missing) console.error(`  - ${k}`);
  }
  if (extra.length) {
    failed = true;
    console.error(`i18n: ${name} has ${extra.length} key(s) not present in ${base.name}:`);
    for (const k of extra) console.error(`  - ${k}`);
  }
}

for (const { name, keys } of catalogs) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  for (const k of keys) {
    if (typeof raw[k] !== 'string' || !raw[k].trim()) {
      failed = true;
      console.error(`i18n: ${name} key "${k}" is empty or not a string`);
    }
  }
}

if (failed) process.exit(1);
console.log(`i18n OK: ${catalogs.map((c) => `${c.name} (${c.keys.length} keys)`).join(', ')}`);
