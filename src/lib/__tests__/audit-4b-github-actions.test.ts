// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const workflowPath = resolve(process.cwd(), '.github/workflows/ci.yml');

const approvedActionRefs = {
  'actions/checkout': '11d5960a326750d5838078e36cf38b85af677262',
  'actions/setup-node': '49933ea5288caeca8642d1e84afbd3f7d6820020',
  'actions/setup-java': 'cf277c60eb25467037889841efdb72551f06f6c3',
  'actions/upload-artifact': 'ea165f8d65b6e75b540449e92b4886f43607fa02',
  'softprops/action-gh-release': '3bb12739c298aeb8a4eeaf626c5b8d85266b0e65',
} as const;

function readWorkflow(): string {
  return readFileSync(workflowPath, 'utf8');
}

function stepAfter(source: string, marker: string): string {
  const start = source.indexOf(marker);
  if (start < 0) return '';
  const nextStep = source.indexOf('\n      - ', start + marker.length);
  return source.slice(start, nextStep < 0 ? source.length : nextStep);
}

describe('T4B GitHub Actions hardening contracts', () => {
  it('pins every external action to the approved full SHA and keeps the release comment', () => {
    const source = readWorkflow();
    const usesLines = source.match(/^\s*(?:-\s+)?uses:\s*[^\s#]+.*$/gm) ?? [];

    expect(usesLines.length).toBeGreaterThan(0);
    for (const line of usesLines) {
      const match = line.match(/uses:\s*([^\s#]+)\s+#\s*(v\d+(?:\.\d+)*(?:\.\d+)?)/i);
      expect(match).not.toBeNull();
      const [, ref, version] = match ?? [];
      const [owner, sha] = ref.split('@');
      expect(approvedActionRefs).toHaveProperty(owner);
      expect(sha).toMatch(/^[0-9a-f]{40}$/);
      expect(version).toMatch(/^v\d+(?:\.\d+)*$/i);
      expect(sha).toBe(approvedActionRefs[owner as keyof typeof approvedActionRefs]);
    }
  });

  it('does not expose mapping files in GitHub Releases or public artifacts', () => {
    const source = readWorkflow();
    const privateMappingSteps = [
      stepAfter(source, 'name: Retain R8 mapping privately (apk)'),
      stepAfter(source, 'name: Retain R8 mapping privately (tagged build)'),
    ];

    for (const step of privateMappingSteps) {
      expect(step).toContain("if: github.event.repository.visibility == 'private' && vars.MAHFAZATI_RETAIN_PRIVATE_MAPPING == 'true'");
      expect(step).toContain('path: android/app/build/outputs/mapping/release/mapping.txt');
      expect(step).toContain('retention-days: 7');
    }

    expect(privateMappingSteps.every((step) => step.length > 0)).toBe(true);

    const publicSource = privateMappingSteps.reduce((remaining, step) => {
      if (!step) return remaining;
      return remaining.replace(step, '');
    }, source);
    const stageAssets = stepAfter(source, 'name: Stage release assets');
    const publishRelease = stepAfter(source, 'name: Publish GitHub Release');

    expect(stageAssets).not.toMatch(/mapping/i);
    expect(publishRelease).not.toMatch(/mapping/i);
    expect(publicSource).not.toMatch(/mapping\.txt|mapping\.zip|\*-mapping/i);
    expect(publicSource).not.toContain('mahfazati-r8-mapping');
  });

  it('keeps AAB out of public GitHub Releases and only retains it behind a private artifact guard', () => {
    const source = readWorkflow();
    const stageAssets = stepAfter(source, 'name: Stage release assets');
    const publishRelease = stepAfter(source, 'name: Publish GitHub Release');
    expect(stageAssets).toContain('cp app/build/outputs/apk/release/app-release.apk "release-assets/mahfazati-${ver}.apk"');
    expect(stageAssets).not.toMatch(/\.aab/i);
    expect(publishRelease).toContain('uses: softprops/action-gh-release@');
    expect(publishRelease).not.toMatch(/\.aab/i);
    expect(publishRelease.match(/^ {12}\S.*$/gm)?.map(line => line.trim())).toEqual(['android/release-assets/*.apk']);

    const uploads = source.split(/^ {6}- /m).filter(step =>
      step.includes('uses: actions/upload-artifact@') && /\.aab\b/i.test(step));
    expect(uploads).toHaveLength(2);
    for (const step of uploads) {
      expect(step).toMatch(/^ +if: github\.event\.repository\.visibility == 'private'(?: && env\.ANDROID_KEYSTORE_BASE64 != '')?\s*$/m);
      expect(step).toContain('path: android/app/build/outputs/bundle/release/app-release.aab');
      expect(step).toContain('retention-days: 7');
      expect(step).toContain('if-no-files-found: error');
    }
    expect(uploads[0]).toContain("env.ANDROID_KEYSTORE_BASE64 != ''");
  });

  it('keeps tagged private AAB retention fail-closed behind mandatory signing', () => {
    const source = readWorkflow();
    const releaseStart = source.indexOf('\n  release:\n');
    const qaMarker = '\n  # ===========================================================================\n  # QA job';
    const releaseEnd = source.indexOf(qaMarker, releaseStart);
    const releaseJob = source.slice(releaseStart, releaseEnd < 0 ? source.length : releaseEnd);
    const signing = stepAfter(releaseJob, 'name: Configure mandatory release signing');
    const aab = stepAfter(releaseJob, 'name: Retain signed Play Store AAB privately (tagged build)');

    expect(releaseJob).toContain("if: github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')");
    expect(signing).toContain(': "${ANDROID_KEYSTORE_BASE64:?Missing release keystore}"');
    expect(signing).toContain(': "${ANDROID_STORE_PASSWORD:?Missing store password}"');
    expect(signing).toContain(': "${ANDROID_KEY_ALIAS:?Missing key alias}"');
    expect(signing).toContain(': "${ANDROID_KEY_PASSWORD:?Missing key password}"');
    expect(releaseJob.indexOf('name: Configure mandatory release signing')).toBeLessThan(
      releaseJob.indexOf('name: Retain signed Play Store AAB privately (tagged build)')
    );
    expect(aab).toContain("if: github.event.repository.visibility == 'private'");
    expect(aab).toContain('retention-days: 7');
    expect(aab).toContain('if-no-files-found: error');
  });
});
