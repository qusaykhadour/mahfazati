// Copyright © 2026 Qusay Khadour. All Rights Reserved.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const sha = 'bfb5062448e74544f92132f414fc00e818f0220a';
const digest = 'sha256:' + 'b'.repeat(64);
const repo = 'qusaykhadour/mahfazati';
const run = { id: 123, repository: { full_name: repo }, workflow_id: 429359911,
  path: '.github/workflows/ci.yml', event: 'workflow_dispatch', head_sha: sha,
  status: 'completed', conclusion: 'success' };
const job = { name: 'QA APK (x86_64, manual dispatch only)', conclusion: 'success' };
const artifact = { id: 456, workflow_run: { id: 123, head_sha: sha }, digest,
  name: 'mahfazati-qa-x86_64-apk', expired: false, expires_at: '2030-01-09T00:00:00Z' };
const fixture = { run, jobs: [job], artifact, runId: '123', artifactId: '456', now: Date.parse('2030-01-02Z') };

test('manual Maestro consumer checks the selected artifact before starting the emulator', () => {
  const file = path.join(root, '.github/workflows/maestro.yml');
  assert.ok(fs.existsSync(file), 'missing manual Maestro consumer for the QA artifact');
  const yaml = fs.readFileSync(file, 'utf8');
  assert.match(yaml, /workflow_dispatch:/);
  assert.doesNotMatch(yaml, /\b(push|pull_request|workflow_run):|secrets\.|: write\b/);
  const verify = yaml.indexOf('node scripts/qa-artifact.cjs');
  assert.ok(verify > 0 && yaml.indexOf('android-emulator-runner@') > verify);
  assert.match(yaml, /maestro test .*maestro\/cloud-launch.yaml/);
  for (const action of yaml.matchAll(/uses:\s*(\S+)/g)) assert.match(action[1], /@[0-9a-f]{40}$/);
});

test('accepts the matching build and returns the archive digest', () => {
  assert.equal(require('./qa-artifact.cjs').verify(fixture), digest);
});

for (const [reason, patch] of Object.entries({
  'untrusted ID': { runId: '../123' }, 'other run': { runId: '124' },
  'other workflow': { run: { ...run, workflow_id: 99 } },
  'other repo': { run: { ...run, repository: { full_name: 'other/repo' } } },
  'old source': { run: { ...run, head_sha: '41cd5a705b57c56d2896ef8b2980792b914a939b' } },
  'push': { run: { ...run, event: 'push' } }, 'failed': { run: { ...run, conclusion: 'failure' } },
  'skipped build': { jobs: [{ ...job, conclusion: 'skipped' }] }, 'missing build': { jobs: [] },
  'other ID': { artifactId: '457' }, 'wrong name': { artifact: { ...artifact, name: 'app-release-apk' } },
  'unrelated run': { artifact: { ...artifact, workflow_run: { id: 12, head_sha: sha } } },
  'expired flag': { artifact: { ...artifact, expired: true } }, 'expired date': { now: Date.parse(artifact.expires_at) },
  'invalid date': { artifact: { ...artifact, expires_at: 'unknown' } }, 'absent digest': { artifact: { ...artifact, digest: null } },
})) {
  test(`refuses ${reason}`, () => {
    const { verify } = require('./qa-artifact.cjs');
    assert.throws(() => verify({ ...fixture, ...patch }));
  });
}
