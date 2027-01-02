/**
 * اختبارات تحصين الاستخراج والنسخ (WS-B) — دوال نقية، بيئة node، حتمية.
 *
 * يغطّي:
 *  ١) `data_extraction_rules.xml`: `<cloud-backup>` و`<device-transfer>` وكلاهما
 *     يستثني النطاقات الخمسة (`root`, `file`, `database`, `sharedpref`, `external`).
 *  ٢) `full_backup_content.xml`: استثناء النطاقات الخمسة من `<full-backup-content>`.
 *  ٣) دمج المانيفست (نصّاً وبنيةً): السمتان تُضافان، `allowBackup="false"` يبقى،
 *     وصفر `<uses-permission>` يُضاف.
 *  ٤) التسجيل في `app.json` (يُقرأ من القرص).
 *  ٥) idempotency: تكرار الدمج/الكتابة لا يضاعف شيئاً.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';

const plugin = require('../../../plugins/withDataExtractionRules');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const DOMAINS: string[] = ['root', 'file', 'database', 'sharedpref', 'external'];

/** عدد مرات ظهور نص حرفي داخل نص */
const countOf = (haystack: string, needle: string): number => haystack.split(needle).length - 1;

/** يستخرج نص المقطع الأول `<tag>...</tag>` من ملف XML */
const sectionOf = (xml: string, tag: string): string => {
  const open = xml.indexOf(`<${tag}`);
  const close = xml.indexOf(`</${tag}>`, open);
  if (open === -1 || close === -1) throw new Error(`missing section <${tag}>`);
  return xml.slice(open, close + tag.length + 3);
};

/** عدد أسطر الاستثناء داخل مقطع معيّن */
const excludesIn = (section: string): string[] =>
  [...section.matchAll(/<exclude\s+domain="([^"]+)"\s+path="([^"]+)"\s*\/>/g)].map((m) => m[1]);

/** مانيفست مولّد نموذجي (متعدد الأسطر، بلا سمتي الاستخراج) */
const BASE_MANIFEST = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<manifest xmlns:android="http://schemas.android.com/apk/res/android"',
  '    package="com.mahfazati.app">',
  '',
  '    <uses-permission android:name="android.permission.INTERNET" />',
  '',
  '    <application',
  '        android:name=".MainApplication"',
  '        android:label="@string/app_name"',
  '        android:allowBackup="false"',
  '        android:supportsRtl="true"',
  '        tools:targetApi="31">',
  '        <activity android:name=".MainActivity" android:exported="true" />',
  '    </application>',
  '',
  '</manifest>',
  '',
].join('\n');

describe('data_extraction_rules.xml (API 31+)', () => {
  const xml = plugin.buildDataExtractionRulesXml();

  it('declares the data-extraction-rules root and both transport sections', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>')).toBe(true);
    expect(xml).toContain('<data-extraction-rules>');
    expect(xml).toContain('</data-extraction-rules>');
    expect(xml).toContain('<cloud-backup>');
    expect(xml).toContain('<device-transfer>');
  });

  it('excludes all five domains in cloud-backup', () => {
    const excluded = excludesIn(sectionOf(xml, 'cloud-backup'));
    expect(excluded).toEqual(DOMAINS);
  });

  it('excludes all five domains in device-transfer', () => {
    const excluded = excludesIn(sectionOf(xml, 'device-transfer'));
    expect(excluded).toEqual(DOMAINS);
  });

  it('excludes every domain at path "." so nothing leaks through a subfolder', () => {
    const paths = [...xml.matchAll(/<exclude\s+domain="[^"]+"\s+path="([^"]+)"\s*\/>/g)].map(
      (m) => m[1]
    );
    // five domains × three sections (cloud-backup, device-transfer, full-backup-content)
    expect(paths).toHaveLength(15);
    expect(new Set(paths)).toEqual(new Set(['.']));
  });

  it('contains no include rule (zero data copied, not zero data excepted)', () => {
    expect(xml).not.toContain('<include');
  });

  it('also carries the compatibility full-backup-content section required by the spec', () => {
    expect(excludesIn(sectionOf(xml, 'full-backup-content'))).toEqual(DOMAINS);
  });

  it('keeps XML comments well-formed — no nested comment syntax (strict parsers reject it)', () => {
    for (const text of [plugin.buildDataExtractionRulesXml(), plugin.buildFullBackupContentXml()]) {
      expect(text.indexOf('<!-- <!--')).toBe(-1);
      expect(countOf(text, '<!--')).toBe(countOf(text, '-->'));
    }
  });

  it('is deterministic (same text on every call)', () => {
    expect(plugin.buildDataExtractionRulesXml()).toBe(xml);
  });
});

describe('full_backup_content.xml (API 23–30)', () => {
  const xml = plugin.buildFullBackupContentXml();

  it('uses full-backup-content as the top-level tag', () => {
    expect(xml).toContain('<full-backup-content>');
    expect(xml.trimEnd().endsWith('</full-backup-content>')).toBe(true);
    expect(xml).not.toContain('<data-extraction-rules>');
  });

  it('excludes exactly the five domains and nothing else', () => {
    expect(excludesIn(sectionOf(xml, 'full-backup-content'))).toEqual(DOMAINS);
    expect(countOf(xml, '<exclude ')).toBe(5);
    expect(xml).not.toContain('<include');
  });
});

describe('manifest merge (text)', () => {
  it('adds both extraction attributes and keeps allowBackup="false"', () => {
    const merged = plugin.mergeApplicationAttributes(BASE_MANIFEST);

    expect(merged.changed).toBe(true);
    expect(merged.added).toContain('android:dataExtractionRules');
    expect(merged.added).toContain('android:fullBackupContent');
    expect(merged.contents).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(merged.contents).toContain('android:fullBackupContent="@xml/full_backup_content"');
    expect(merged.contents).toContain('android:allowBackup="false"');
    expect(merged.contents).not.toContain('android:allowBackup="true"');
  });

  it('adds zero permissions and touches nothing else in the manifest', () => {
    const merged = plugin.mergeApplicationAttributes(BASE_MANIFEST);

    expect(countOf(merged.contents, '<uses-permission')).toBe(1);
    expect(countOf(merged.contents, 'android.permission.INTERNET')).toBe(1);
    expect(merged.contents).toContain('<activity android:name=".MainActivity" android:exported="true" />');
    expect(merged.contents).toContain('package="com.mahfazati.app"');
    // السمتان موجودتان داخل وسم <application> فقط
    const tag = plugin.findApplicationTag(merged.contents);
    expect(tag).not.toBeNull();
    const tagText = merged.contents.slice(tag!.start, tag!.end + 1);
    expect(tagText).toContain('android:dataExtractionRules');
    expect(merged.contents.indexOf('android:dataExtractionRules')).toBeGreaterThan(tag!.start);
    expect(merged.contents.indexOf('android:dataExtractionRules')).toBeLessThan(tag!.end);
  });

  it('is idempotent — applying the merge twice does not duplicate attributes', () => {
    const once = plugin.mergeApplicationAttributes(BASE_MANIFEST);
    const twice = plugin.mergeApplicationAttributes(once.contents);

    expect(twice.changed).toBe(false);
    expect(twice.contents).toBe(once.contents);
    expect(countOf(twice.contents, 'android:dataExtractionRules=')).toBe(1);
    expect(countOf(twice.contents, 'android:fullBackupContent=')).toBe(1);
    expect(countOf(twice.contents, 'android:allowBackup=')).toBe(1);
  });

  it('corrects a stale attribute value instead of adding a second one', () => {
    const stale = BASE_MANIFEST.replace(
      'android:allowBackup="false"',
      'android:allowBackup="true"\n        android:dataExtractionRules="@xml/old"'
    );
    const merged = plugin.mergeApplicationAttributes(stale);

    expect(merged.updated).toContain('android:allowBackup');
    expect(merged.updated).toContain('android:dataExtractionRules');
    expect(merged.contents).toContain('android:allowBackup="false"');
    expect(merged.contents).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(countOf(merged.contents, 'android:dataExtractionRules=')).toBe(1);
    expect(merged.contents).not.toContain('@xml/old');
  });

  it('adds allowBackup="false" when the generated manifest omits it', () => {
    const withoutFlag = BASE_MANIFEST.replace('        android:allowBackup="false"\n', '');
    const merged = plugin.mergeApplicationAttributes(withoutFlag);

    expect(merged.contents).toContain('android:allowBackup="false"');
    expect(merged.added).toContain('android:allowBackup');
  });

  it('skips safely on empty or application-less input', () => {
    expect(plugin.mergeApplicationAttributes('').skipped).toBe(true);
    expect(plugin.mergeApplicationAttributes('<manifest></manifest>').skipped).toBe(true);
  });
});

describe('manifest merge (structured xml2js tree)', () => {
  it('sets both attributes on the application node and keeps allowBackup=false', () => {
    const tree = {
      manifest: { application: [{ $: { 'android:allowBackup': 'false' } }] },
    };
    const result = plugin.applyExtractionAttributes(tree);

    expect(result.changed).toBe(true);
    const app = tree.manifest.application[0].$ as Record<string, string>;
    expect(app['android:dataExtractionRules']).toBe('@xml/data_extraction_rules');
    expect(app['android:fullBackupContent']).toBe('@xml/full_backup_content');
    expect(app['android:allowBackup']).toBe('false');
  });

  it('is idempotent on the structured tree', () => {
    const tree = { manifest: { application: [{ $: {} }] } };
    const first = plugin.applyExtractionAttributes(tree);
    const second = plugin.applyExtractionAttributes(tree);

    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    expect(Object.keys(tree.manifest.application[0].$)).toHaveLength(3);
  });

  it('never creates permission entries', () => {
    const tree = { manifest: { application: [{ $: {} }] } };
    plugin.applyExtractionAttributes(tree);
    expect(JSON.stringify(tree)).not.toContain('uses-permission');
  });

  it('reports skipped for a missing application node', () => {
    expect(plugin.applyExtractionAttributes({}).skipped).toBe(true);
    expect(plugin.applyExtractionAttributes(null).skipped).toBe(true);
  });
});

describe('resource files on disk', () => {
  let dir = '';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mahfazati-wsb-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('writes both xml files under app/src/main/res/xml', () => {
    const result = plugin.writeExtractionResources(dir);

    expect(result.written.sort()).toEqual(['data_extraction_rules.xml', 'full_backup_content.xml']);
    const extractionPath = path.join(dir, 'app', 'src', 'main', 'res', 'xml', 'data_extraction_rules.xml');
    const backupPath = path.join(dir, 'app', 'src', 'main', 'res', 'xml', 'full_backup_content.xml');
    expect(fs.readFileSync(extractionPath, 'utf8')).toBe(plugin.buildDataExtractionRulesXml());
    expect(fs.readFileSync(backupPath, 'utf8')).toBe(plugin.buildFullBackupContentXml());
  });

  it('is idempotent — the second write changes nothing', () => {
    plugin.writeExtractionResources(dir);
    const second = plugin.writeExtractionResources(dir);

    expect(second.written).toEqual([]);
    expect(second.unchanged.sort()).toEqual(['data_extraction_rules.xml', 'full_backup_content.xml']);
  });

  it('skips when there is no project root', () => {
    expect(plugin.writeExtractionResources('').skipped).toBe(true);
  });
});

describe('registration in app.json', () => {
  it('lists ./plugins/withDataExtractionRules in expo.plugins', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    const plugins: unknown[] = appJson.expo.plugins;

    expect(Array.isArray(plugins)).toBe(true);
    expect(plugins).toContain('./plugins/withDataExtractionRules');
    // تسجيل واحد فقط
    expect(plugins.filter((entry) => entry === './plugins/withDataExtractionRules')).toHaveLength(1);
  });

  it('keeps allowBackup=false for the prepared local version', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));

    expect(appJson.expo.android.allowBackup).toBe(false);
    // Current release identity; check:docs verifies numbering across surfaces.
    expect(appJson.expo.version).toBe('4.6.10');
    expect(appJson.expo.android.versionCode).toBe(43);
    expect(appJson.expo.plugins).toContainEqual(['expo-build-properties',
      expect.objectContaining({ android: expect.objectContaining({ targetSdkVersion: 36 }) })]);
  });
});

describe('plugin module shape', () => {
  it('exports the config plugin plus the pure helpers used above', () => {
    expect(typeof plugin).toBe('function');
    for (const name of [
      'buildDataExtractionRulesXml',
      'buildFullBackupContentXml',
      'mergeApplicationAttributes',
      'applyExtractionAttributes',
      'writeExtractionResources',
    ]) {
      expect(typeof (plugin as Record<string, unknown>)[name]).toBe('function');
    }
    expect(plugin.EXTRACTION_DOMAINS).toEqual(DOMAINS);
    expect(plugin.DATA_EXTRACTION_RULES_RESOURCE).toBe('@xml/data_extraction_rules');
    expect(plugin.FULL_BACKUP_CONTENT_RESOURCE).toBe('@xml/full_backup_content');
  });

  it('registers the config plugins it needs from @expo/config-plugins', () => {
    const configPlugins = require('@expo/config-plugins');
    expect(typeof configPlugins.withAndroidManifest).toBe('function');
    expect(typeof configPlugins.withDangerousMod).toBe('function');
  });
});
