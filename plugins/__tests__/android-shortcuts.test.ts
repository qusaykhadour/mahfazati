/**
 * اختبارات إضافة اختصارات أندرويد (v3.6.0) — دوال نقية فقط، بيئة node، حتمية.
 *
 * يغطّي:
 *  ١) الجدول نفسه: أربعة اختصارات بالمعرّفات والروابط والنصوص المتوقّعة.
 *  ٢) `shortcuts.xml`: targetPackage + VIEW لكل اختصار، وبلا conversation
 *     وبلا amount= وبلا save=.
 *  ٣) الأيقونات: أربعة ملفات Vector بلا تعبئة وبلا صورة نقطية.
 *  ٤) النصوص: لغتان بنفس المفاتيح، قصيرة، بلا كيانات HTML غير مهروبة، وتكرار آمن.
 *  ٥) حارس السياسة: allowBackup=true، صلاحية تخزين واسع، رابط amount=، رابط save=.
 *  ٦) `pending-route`: القائمة البيضاء للروابط، وحجب الجهاز المقفل، وحاجز الإقلاع،
 *     والاستئناف مرة واحدة فقط.
 */

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

import type { DB } from '../../src/lib/types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const plugin = require('../withAndroidShortcuts');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pendingRoute = require('../../src/lib/pending-route');

const expoRouter = require('expo-router') as { router: { push: jest.Mock } };
const pushSpy = expoRouter.router.push;

const PACKAGE = 'com.mahfazati.app';
const CONFIG = { android: { package: PACKAGE, allowBackup: false } };

/** مانيفست نظيف (بنية xml2js) — المرجع الذي يجب أن يُقبل دائماً */
const cleanManifest = {
  manifest: {
    application: [{ $: { 'android:allowBackup': 'false' } }],
  },
};

/** فكّ تهريب السمات للتحقق من الرابط الحقيقي داخل الملف المولّد */
const decode = (text: string): string => plugin.decodeXmlAttribute(text);

/** قاعدة بيانات مصغّرة تكفي قرار `bootTarget` */
const bootDb = (welcomed: boolean): DB => ({ settings: { welcomed } }) as unknown as DB;

describe('shortcuts table', () => {
  it('declares exactly four shortcuts with the exact ids, links and labels', () => {
    expect(plugin.SHORTCUTS).toHaveLength(4);

    expect(plugin.SHORTCUTS.map((s: { id: string }) => s.id)).toEqual([
      'shortcut_expense',
      'shortcut_income',
      'shortcut_transfer',
      'shortcut_search',
    ]);

    expect(plugin.SHORTCUTS.map((s: { action: string }) => s.action)).toEqual([
      'mahfazati://tx-new?kind=expense&source=shortcut',
      'mahfazati://tx-new?kind=income&source=shortcut',
      'mahfazati://tx-new?kind=transfer&source=shortcut',
      'mahfazati://transactions?focus=search&source=shortcut',
    ]);

    expect(plugin.SHORTCUTS.map((s: { shortLabelKey: string }) => s.shortLabelKey)).toEqual([
      'shortcut_expense_short',
      'shortcut_income_short',
      'shortcut_transfer_short',
      'shortcut_search_short',
    ]);

    expect(plugin.SHORTCUTS.map((s: { longLabelKey: string }) => s.longLabelKey)).toEqual([
      'shortcut_expense_long',
      'shortcut_income_long',
      'shortcut_transfer_long',
      'shortcut_search_long',
    ]);

    // الأيقونة لكل اختصار = drawable خاص به (لا أيقونة مشتركة)
    for (const shortcut of plugin.SHORTCUTS) {
      expect(shortcut.icon).toBe(`@drawable/${shortcut.drawable}`);
    }
  });
});

describe('buildShortcutsXml', () => {
  const xml = plugin.buildShortcutsXml(CONFIG) as string;

  it('writes one targetPackage and one VIEW intent per shortcut', () => {
    expect((xml.match(/android:targetPackage="com\.mahfazati\.app"/g) || []).length).toBe(4);
    expect((xml.match(/android\.intent\.action\.VIEW/g) || []).length).toBe(4);
    expect((xml.match(/<shortcut\b/g) || []).length).toBe(4);
    expect((xml.match(/android:enabled="true"/g) || []).length).toBe(4);
  });

  it('keeps the four deep links exactly, XML-escaped', () => {
    const decoded = decode(xml);
    for (const shortcut of plugin.SHORTCUTS) {
      expect(decoded).toContain(shortcut.action);
    }
    expect(decoded).toContain('mahfazati://transactions?focus=search&source=shortcut');
    // `&` داخل السمة يجب أن يكون مهرّباً في الملف الخام
    expect(xml).toContain('android:data="mahfazati://tx-new?kind=expense&amp;source=shortcut"');
  });

  it('never declares a conversation category, an amount or a save parameter', () => {
    expect(xml).not.toContain('conversation');
    expect(xml).not.toContain('<categories');
    expect(xml).not.toContain('amount=');
    expect(xml).not.toContain('save=');
    expect(xml).not.toContain('MANAGE_EXTERNAL_STORAGE');
  });

  it('falls back to the known package when config carries none', () => {
    const fallback = plugin.buildShortcutsXml({}) as string;
    expect(fallback).toContain(`android:targetPackage="${PACKAGE}"`);
  });
});

describe('buildShortcutDrawables', () => {
  const drawables = plugin.buildShortcutDrawables() as Array<{
    name: string;
    fileName: string;
    xml: string;
  }>;

  it('produces the four monochrome vector files', () => {
    expect(drawables).toHaveLength(4);
    expect(drawables.map((d) => d.fileName)).toEqual([
      'ic_shortcut_expense.xml',
      'ic_shortcut_income.xml',
      'ic_shortcut_transfer.xml',
      'ic_shortcut_search.xml',
    ]);
    for (const drawable of drawables) {
      expect(drawable.xml).toContain('<vector');
      expect(drawable.xml).toContain('android:viewportWidth="24"');
      expect(drawable.xml).toContain('android:viewportHeight="24"');
      expect(drawable.xml).toContain('android:strokeColor="#FFFFFFFF"');
      expect(drawable.xml).toContain('android:strokeWidth="1.8"');
      // بلا أي صورة نقطية أو طبقة تعبئة بيضاء
      expect(drawable.xml).not.toMatch(/<bitmap|<png|base64/i);
      expect(drawable.xml).not.toContain('fillColor="#FFFFFFFF"');
      expect((drawable.xml.match(/<path\b/g) || []).length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('buildShortcutStrings', () => {
  const en = plugin.buildShortcutStrings('en') as Array<{ name: string; value: string }>;
  const ar = plugin.buildShortcutStrings('ar') as Array<{ name: string; value: string }>;

  it('covers both locales with the same eight keys', () => {
    expect(en).toHaveLength(8);
    expect(ar).toHaveLength(8);
    expect(en.map((e) => e.name)).toEqual(ar.map((e) => e.name));
    expect(en.map((e) => e.name)).toEqual(plugin.SHORTCUT_STRING_NAMES);
  });

  it('never leaves an empty or unescaped value', () => {
    for (const entry of [...en, ...ar]) {
      expect(entry.value.trim().length).toBeGreaterThan(0);
      expect(entry.value).not.toMatch(/[<>&"']/);
    }
  });

  it('keeps short labels within ten characters', () => {
    for (const entry of [...en, ...ar]) {
      if (entry.name.endsWith('_short')) expect(entry.value.length).toBeLessThanOrEqual(10);
    }
  });

  it('returns nothing for an unknown locale instead of throwing', () => {
    expect(plugin.buildShortcutStrings('fr')).toEqual([]);
  });

  it('applies the strings idempotently into an existing resources object', () => {
    const xml: { resources: { string: Array<{ $: { name: string }; _: string }> } } = {
      resources: {
        string: [
          { $: { name: 'app_name' }, _: 'محفظتي' },
          { $: { name: 'shortcut_expense_short' }, _: 'قديم' },
        ],
      },
    };
    plugin.applyShortcutStringsXml(xml, 'en');
    plugin.applyShortcutStringsXml(xml, 'en');
    const names = xml.resources.string.map((item) => item.$.name);
    expect(names.filter((name) => name === 'shortcut_expense_short')).toHaveLength(1);
    expect(names).toContain('app_name');
    expect(new Set(names).size).toBe(names.length);
  });

  it('merges the Arabic file without duplicating its own keys', () => {
    const merged = plugin.mergeShortcutStringsIntoText('', 'ar') as string;
    const twice = plugin.mergeShortcutStringsIntoText(merged, 'ar') as string;
    expect(twice).toBe(merged);
    expect((merged.match(/name="shortcut_search_short"/g) || []).length).toBe(1);
    expect(merged).toContain('بحث');
  });
});

describe('assertShortcutPolicy', () => {
  it('accepts a clean manifest', () => {
    const result = plugin.assertShortcutPolicy({ manifest: cleanManifest, shortcuts: plugin.SHORTCUTS });
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it('rejects android:allowBackup="true"', () => {
    const result = plugin.assertShortcutPolicy({
      manifest: { manifest: { application: [{ $: { 'android:allowBackup': 'true' } }] } },
      shortcuts: plugin.SHORTCUTS,
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('allowBackup=true');
  });

  it('rejects a launcher-era all-files permission', () => {
    const result = plugin.assertShortcutPolicy({
      manifest: {
        manifest: {
          application: [{ $: { 'android:allowBackup': 'false' } }],
          'uses-permission': [{ $: { 'android:name': 'android.permission.MANAGE_EXTERNAL_STORAGE' } }],
        },
      },
      shortcuts: plugin.SHORTCUTS,
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('forbidden-permission');
    expect(result.problems.join(' ')).toContain('MANAGE_EXTERNAL_STORAGE');
  });

  it('ignores permissions marked for removal by the manifest merger', () => {
    const result = plugin.assertShortcutPolicy({
      manifest: {
        manifest: {
          application: [{ $: { 'android:allowBackup': 'false' } }],
          'uses-permission': [
            {
              $: {
                'android:name': 'android.permission.WRITE_EXTERNAL_STORAGE',
                'tools:node': 'remove',
              },
            },
          ],
        },
      },
      shortcuts: plugin.SHORTCUTS,
    });
    expect(result.ok).toBe(true);
  });

  it('rejects a shortcut link carrying amount=', () => {
    const result = plugin.assertShortcutPolicy({
      manifest: cleanManifest,
      shortcuts: [
        ...plugin.SHORTCUTS.slice(0, 3),
        {
          ...plugin.SHORTCUTS[3],
          action: 'mahfazati://transactions?focus=search&amount=100',
        },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('forbidden-query:amount');
  });

  it('rejects a shortcut link carrying save=1', () => {
    const result = plugin.assertShortcutPolicy({
      manifest: cleanManifest,
      shortcuts: [
        {
          ...plugin.SHORTCUTS[0],
          action: 'mahfazati://tx-new?kind=expense&save=1',
        },
        ...plugin.SHORTCUTS.slice(1),
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('forbidden-query:save');
  });
});

describe('pending-route capture', () => {
  beforeEach(() => {
    pendingRoute.__resetPendingShortcutForTests();
    pushSpy.mockClear();
  });

  it('accepts the four shortcut links', () => {
    const expected: Record<string, string> = {
      'mahfazati://tx-new?kind=expense&source=shortcut': '/tx-new?kind=expense&source=shortcut',
      'mahfazati://tx-new?kind=income&source=shortcut': '/tx-new?kind=income&source=shortcut',
      'mahfazati://tx-new?kind=transfer&source=shortcut': '/tx-new?kind=transfer&source=shortcut',
      'mahfazati://transactions?focus=search&source=shortcut':
        '/transactions?focus=search&source=shortcut',
    };
    for (const [url, href] of Object.entries(expected)) {
      pendingRoute.__resetPendingShortcutForTests();
      expect(pendingRoute.isShortcutUrl(url)).toBe(true);
      const captured = pendingRoute.captureShortcutUrl(url);
      expect(captured).not.toBeNull();
      expect(captured.href).toBe(href);
      expect(captured.source).toBe('shortcut');
      expect(typeof captured.capturedAt).toBe('number');
    }
  });

  it('marks the search shortcut as a search focus without a kind', () => {
    const captured = pendingRoute.captureShortcutUrl(
      'mahfazati://transactions?focus=search&source=shortcut'
    );
    expect(captured.focusSearch).toBe(true);
    expect(captured.kind).toBeUndefined();
  });

  it('rejects http links, unknown hosts and unknown kinds', () => {
    for (const url of [
      'https://example.com/tx-new?kind=expense',
      'http://mahfazati/tx-new?kind=expense',
      'mahfazati://evil.com/tx-new?kind=expense',
      'mahfazati://unknown?kind=expense',
      'mahfazati://tx-new?kind=delete',
      'mahfazati://tx-new',
      'mahfazati://transactions?focus=all',
    ]) {
      expect(pendingRoute.isShortcutUrl(url)).toBe(false);
      expect(pendingRoute.captureShortcutUrl(url)).toBeNull();
    }
  });

  it('rejects amount, save and note parameters, empty and null values', () => {
    for (const url of [
      'mahfazati://tx-new?kind=expense&amount=100',
      'mahfazati://tx-new?kind=expense&save=1',
      'mahfazati://tx-new?kind=expense&note=secret',
      '',
      null,
      undefined,
    ]) {
      expect(pendingRoute.isShortcutUrl(url)).toBe(false);
      expect(pendingRoute.captureShortcutUrl(url)).toBeNull();
    }
  });

  it('never stores a captured route twice without a new link', () => {
    pendingRoute.captureShortcutUrl('mahfazati://tx-new?kind=expense&source=shortcut');
    const first = pendingRoute.getPendingShortcutRoute();
    const second = pendingRoute.getPendingShortcutRoute();
    expect(first.href).toBe(second.href);
    expect(first.capturedAt).toBe(second.capturedAt);
  });
});

describe('pending-route resume', () => {
  const validUrl = 'mahfazati://tx-new?kind=expense&source=shortcut';

  beforeEach(() => {
    pendingRoute.__resetPendingShortcutForTests();
    pushSpy.mockClear();
    pendingRoute.registerShortcutBootContext(() => ({
      db: bootDb(true),
      profileCount: 1,
      ready: true,
    }));
  });

  it('returns false while the app is still locked and keeps the route pending', async () => {
    pendingRoute.captureShortcutUrl(validUrl);
    pendingRoute.markBootNavigationSettled();
    await expect(pendingRoute.resumePendingShortcutRoute()).resolves.toBe(false);
    expect(pushSpy).not.toHaveBeenCalled();
    expect(pendingRoute.getPendingShortcutRoute()).not.toBeNull();
  });

  it('returns false when nothing was captured', async () => {
    pendingRoute.markAppUnlocked();
    pendingRoute.markBootNavigationSettled();
    await expect(pendingRoute.resumePendingShortcutRoute()).resolves.toBe(false);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('waits for the boot navigation before navigating', async () => {
    pendingRoute.captureShortcutUrl(validUrl);
    pendingRoute.markAppUnlocked();
    await expect(pendingRoute.resumePendingShortcutRoute()).resolves.toBe(false);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('does not hijack the onboarding boot target', async () => {
    pendingRoute.registerShortcutBootContext(() => ({
      db: bootDb(false),
      profileCount: 1,
      ready: true,
    }));
    pendingRoute.captureShortcutUrl(validUrl);
    pendingRoute.markAppUnlocked();
    pendingRoute.markBootNavigationSettled();
    await expect(pendingRoute.resumePendingShortcutRoute()).resolves.toBe(false);
    expect(pushSpy).not.toHaveBeenCalled();
    expect(pendingRoute.getPendingShortcutRoute()).not.toBeNull();
  });

  it('leaves a warm link to expo-router when the app is already visible', () => {
    pendingRoute.markAppUnlocked();
    pendingRoute.markBootNavigationSettled();
    const captured = pendingRoute.captureShortcutUrl(validUrl);
    // الالتقاط يعيد الوجهة للفحص، لكن الراوتر هو من ينقّلها — فلا شيء معلّق
    expect(captured).not.toBeNull();
    expect(pendingRoute.getPendingShortcutRoute()).toBeNull();
  });

  it('still keeps the very first URL of a cold start', () => {
    pendingRoute.markAppUnlocked();
    pendingRoute.markBootNavigationSettled();
    const captured = pendingRoute.captureShortcutUrl(validUrl, { initial: true });
    expect(captured).not.toBeNull();
    // رابط الإقلاع يُحفظ دائماً: توجيه الإقلاع قد يدهس مسار الاختصار
    expect(pendingRoute.getPendingShortcutRoute()).not.toBeNull();
  });

  it('pushes once after unlock and clears the pending route', async () => {
    pendingRoute.captureShortcutUrl(validUrl);
    pendingRoute.markAppUnlocked();
    pendingRoute.markBootNavigationSettled();

    await expect(pendingRoute.resumePendingShortcutRoute()).resolves.toBe(true);
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(pushSpy).toHaveBeenCalledWith('/tx-new?kind=expense&source=shortcut');
    expect(pendingRoute.getPendingShortcutRoute()).toBeNull();

    // مرة واحدة فقط: الاستدعاء الثاني لا يكرّر التنقّل
    await expect(pendingRoute.resumePendingShortcutRoute()).resolves.toBe(false);
    expect(pushSpy).toHaveBeenCalledTimes(1);
  });

  it('drops the unlocked flag again when the app locks', async () => {
    pendingRoute.markAppUnlocked();
    expect(pendingRoute.isAppUnlocked()).toBe(true);
    pendingRoute.markAppLocked();
    expect(pendingRoute.isAppUnlocked()).toBe(false);
    pendingRoute.captureShortcutUrl(validUrl);
    pendingRoute.markBootNavigationSettled();
    await expect(pendingRoute.resumePendingShortcutRoute()).resolves.toBe(false);
  });
});

/**
 * حماية من الانحدار الذي أسقط بناء v3.6.0 الأول:
 * aapt2 يرفض أي سمة غير معروفة، و`android:shortcutRank` ليست سمة أندرويد إطلاقاً
 * (`declare-styleable name="Shortcut"` لا يعرفها). ترتيب الاختصارات يأتي من ترتيب
 * عناصر `<shortcut>` داخل الملف فقط — لذلك نمنع ظهور أي سمة rank في المولَّد.
 */
describe('shortcuts.xml attribute safety', () => {
  it('never emits android:rank or android:shortcutRank', () => {
    const xml = plugin.buildShortcutsXml(CONFIG);
    expect(xml).not.toMatch(/android:rank/);
    expect(xml).not.toMatch(/shortcutRank/);
  });

  it('keeps the four documented ids in document order (rank = file order)', () => {
    const xml = plugin.buildShortcutsXml(CONFIG);
    const ids = [...xml.matchAll(/android:shortcutId="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual([
      'shortcut_expense',
      'shortcut_income',
      'shortcut_transfer',
      'shortcut_search',
    ]);
  });
});
