// Copyright © 2026 Qusay Khadour. All Rights Reserved.
'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// This is the APK producer commit, not the consumer workflow's github.sha.
const repo = 'qusaykhadour/mahfazati';
const source = 'bfb5062448e74544f92132f414fc00e818f0220a';
const file = 'mahfazati-qa-x86_64.apk';
const checkId = id => assert.match(id, /^[1-9][0-9]{0,15}$/);

function verify({ runId, artifactId, run, jobs, artifact, now = Date.now() }) {
  checkId(runId);
  checkId(artifactId);
  assert.equal(run.repository.full_name, repo);
  assert.equal(String(run.id), runId);
  assert.equal(run.workflow_id, 429359911);
  assert.equal(run.path, '.github/workflows/ci.yml');
  assert.equal(run.event, 'workflow_dispatch');
  assert.equal(run.head_sha, source);
  assert.equal(run.status, 'completed');
  assert.equal(run.conclusion, 'success');
  const builds = jobs.filter(job => job.name === 'QA APK (x86_64, manual dispatch only)');
  assert.equal(builds.length, 1, 'Expected exactly one QA build job');
  assert.equal(builds[0].conclusion, 'success');
  assert.equal(String(artifact.id), artifactId);
  assert.equal(artifact.workflow_run.id, run.id);
  assert.equal(artifact.workflow_run.head_sha, source);
  assert.equal(artifact.name, 'mahfazati-qa-x86_64-apk');
  assert.equal(artifact.expired, false);
  assert.ok(Date.parse(artifact.expires_at) > now, 'Invalid or expired QA artifact');
  assert.match(artifact.digest, /^sha256:[a-f0-9]{64}$/);
  return artifact.digest;
}

function download({ QA_RUN_ID: runId, QA_ARTIFACT_ID: artifactId, RUNNER_TEMP: dir, GITHUB_STEP_SUMMARY: summary }) {
  checkId(runId);
  checkId(artifactId);
  const api = route => ['api', `repos/${repo}/actions/${route}`];
  const get = route => JSON.parse(execFileSync('gh', api(route), { encoding: 'utf8' }));
  const run = get(`runs/${runId}`);
  const { jobs } = get(`runs/${runId}/jobs?per_page=100`);
  const artifact = get(`artifacts/${artifactId}`);
  const expected = verify({ runId, artifactId, run, jobs, artifact });
  const zip = path.join(dir, 'qa-artifact.zip');
  const apk = path.join(dir, file);
  const toFile = (cmd, args, dest) => {
    const fd = fs.openSync(dest, 'wx');
    try { execFileSync(cmd, args, { stdio: ['ignore', fd, 'inherit'] }); }
    finally { fs.closeSync(fd); }
  };
  const sha256 = target => createHash('sha256').update(fs.readFileSync(target)).digest('hex');
  toFile('gh', api(`artifacts/${artifactId}/zip`), zip);
  assert.equal(`sha256:${sha256(zip)}`, expected, 'Archive digest mismatch');
  assert.equal(execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }), file + '\n');
  toFile('unzip', ['-p', zip, file], apk);
  fs.appendFileSync(summary, `QA source ${source} · run ${runId} · artifact ${artifactId} · expires ${artifact.expires_at}\n\nAPK SHA-256: ${sha256(apk)}\n`);
}

module.exports = { verify };
if (require.main === module) download(process.env);
