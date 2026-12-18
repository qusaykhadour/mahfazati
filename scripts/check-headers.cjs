#!/usr/bin/env node
// Copyright © 2026 Qusay Khadour. All Rights Reserved.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const OWNER = /Copyright (?:©|\(c\)) 2026 Qusay Khadour\. All Rights Reserved\./;
const SOURCE = /\.(?:tsx?|jsx?|[cm]js)$/;
const FROZEN = new Set(['src/lib/crypt.ts', 'src/lib/pin-crypto.ts', 'src/db/sqlite-crypto.ts']);

/** Existing sources inherit the repository license. Preserve every existing notice,
 * reject conflicting top-of-file licenses, and require an owner header on new code.
 * Frozen sources are verified, never rewritten by this check.
 */
function validateHeader(file, text, isNew, previousText = null) {
  const problems = [];
  if (isNew && !OWNER.test(text.slice(0, 1024))) problems.push(`${file}: new source needs the owner copyright header`);
  const header = text.split(/\r?\n/).slice(0, 12).join('\n');
  if (/SPDX-License-Identifier:\s*(?!LicenseRef-Mahfazati-Proprietary\b)\S+/.test(header)) {
    problems.push(`${file}: unexpected top-level SPDX license`);
  }
  if (typeof previousText === 'string') {
    const notices = previousText.match(/^.*Copyright[^\r\n]*$/gmi) || [];
    for (const notice of notices) {
      if (!text.includes(notice.trim())) problems.push(`${file}: existing copyright notice was removed`);
    }
  }
  return problems;
}

function run() {
  const problems = [];
  const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  if (!/Copyright \(c\) 2026 Qusay Khadour/.test(license) || !/PROPRIETARY LICENSE/.test(license)) {
    problems.push('LICENSE: missing proprietary ownership declaration');
  }
  if (pkg.license !== 'SEE LICENSE IN LICENSE') problems.push('package.json: license must refer to LICENSE');
  const names = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
  const files = names(['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  const changed = new Set(names(['diff', 'HEAD', '--name-only', '-z']));
  let checked = 0;
  for (const file of files) {
    if (!SOURCE.test(file)) continue;
    const abs = path.join(ROOT, file);
    if (!fs.existsSync(abs)) continue;
    const text = fs.readFileSync(abs, 'utf8');
    let previous;
    try { previous = execFileSync('git', ['show', `HEAD:${file}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch { previous = null; }
    problems.push(...validateHeader(file, text, previous === null, previous));
    if (FROZEN.has(file) && changed.has(file)) problems.push(`${file}: frozen source must remain unchanged`);
    checked++;
  }
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 1;
  } else console.log(`Headers OK: ${checked} sources, license and existing notices verified.`);
}

module.exports = { validateHeader };
if (require.main === module) run();
