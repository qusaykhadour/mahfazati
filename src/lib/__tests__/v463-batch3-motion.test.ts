// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'src');
const read = (relative: string): string => fs.readFileSync(path.join(ROOT, relative), 'utf8');

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === '__mocks__') continue;
      walkTs(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Batch 3 — motion curve consistency, dismiss guard, and cold-start stability', () => {
  it('passes easeOutCubic / Easing.out(Easing.cubic) to every withTiming call in src/', () => {
    const files = walkTs(SRC);
    const missing: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const regex = /withTiming\(/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(content)) !== null) {
        const snippet = content.slice(match.index, match.index + 240);
        if (!/easing:\s*(easeOutCubic|Easing\.out\(Easing\.cubic\))/.test(snippet)) {
          const line = content.slice(0, match.index).split('\n').length;
          missing.push(`${path.relative(ROOT, file)}:${line}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('guards KeyboardAwareModal pan-dismiss callback on finished === true', () => {
    const src = read('src/components/KeyboardAwareModal.tsx');
    expect(src).toMatch(/\(finished\)\s*=>\s*\{\s*'worklet';\s*if \(finished\) runOnJS\(requestClose\)\(\);/);
  });

  it('gates StaggerItem, SettingsSectionCascade, and FloatingAddButton on useMotionReady()', () => {
    const jade = read('src/components/JadeMotion.tsx');
    const fab = read('src/components/FloatingAddButton.tsx');

    const staggerSection = jade.slice(jade.indexOf('export function StaggerItem'), jade.indexOf('/* --------', jade.indexOf('export function StaggerItem')));
    expect(staggerSection).toContain('useMotionReady()');
    expect(staggerSection).toContain('if (!motionReady)');

    const settingsSection = jade.slice(jade.indexOf('export function SettingsSectionCascade'), jade.indexOf('export function SettingsUnfold'));
    expect(settingsSection).toContain('useMotionReady()');
    expect(settingsSection).toContain('if (!motionReady)');

    expect(fab).toContain('useMotionReady()');
    expect(fab).toContain('if (!motionReady)');
  });

  it('cancels animations on unmount in SplashExitOverlay and RollingAmount and matches mono digits style', () => {
    const jade = read('src/components/JadeMotion.tsx');

    const splash = jade.slice(jade.indexOf('export function SplashExitOverlay'), jade.indexOf('export function SettingsSectionCascade'));
    expect(splash).toMatch(/return \(\) => \{\s*cancelAnimation\(opacity\);\s*cancelAnimation\(scale\);\s*\};/);

    const rolling = jade.slice(jade.indexOf('function RollingAmount'));
    expect(rolling).toMatch(/return \(\) => \{\s*cancelAnimation\(current\);\s*\};/);
    expect(rolling).toContain('fontFamily: typography.fontFamily.mono');
    expect(rolling).not.toContain("textAlign: 'left'");
  });
});
