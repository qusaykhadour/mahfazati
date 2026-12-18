// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.3 — إصلاحات تقرير فحص v3.9.2 (٥ شخصيات، ٢٩ ملاحظة).
 *
 * كل عطل هنا له دليل ميداني: لقطات محدّدة ورقم شخصية، ومثبَّت باختبار كي لا يعود.
 *
 *  ١) القفل التلقائي «الفوري» كان لا يُقفل عند العودة لأن الخروج الواقع داخل فترة
 *     السماح (٤ ثوانٍ بعد الفتح) كان يُهمَل كلياً فلا يُسجَّل غياب إطلاقاً.
 *  ٢) مفتاح استرداد الطوارئ كان يفشل على تثبيت جديد: مفاتيح المساحة لم تكن قد
 *     وُلِّدت بعد، فقراءتها الصارمة ترمي خطأً قبل بوابة PIN.
 *  ٣) زر حفظ التحويل كان آخر عنصر داخل منطقة التمرير فيقع تحت حدّ الشاشة.
 *  ٤) مدخل الموازنات كان مخفياً حتى توجد موازنة — أي مستحيل على مستخدم جديد.
 *  ٥) الأرقام المنسّقة (فواصل، أرقام عربية، محارف اتجاه صفرية العرض) كانت تُرفض.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AUTH_GRACE_MS,
  DEFAULT_AUTO_LOCK_MODE,
  decideAppStateEvent,
} from '../lock-guard';
import { numberToMinor, parseAmount } from '../money';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

const T0 = 1_700_000_000_000;
const base = {
  enabled: true,
  autoLockMs: 0,
  immediateRelock: true,
  authenticating: false,
  authEndedAt: 0,
  backgroundedAt: null as number | null,
};

describe('١) القفل التلقائي الفوري: الخروج داخل فترة السماح لا يضيع', () => {
  it('الخروج بعد الفتح بأقل من ٤ ثوانٍ يُسجَّل كخروج حقيقي بلا قفل فوري', () => {
    const decision = decideAppStateEvent({
      ...base,
      state: 'background',
      now: T0 + 500,
      authEndedAt: T0,
      backgroundedAt: null,
    });
    // يُهمل عن القفل الآن (كي لا يُقفل على زوج MIUI المتأخر) لكنه يُسجَّل
    expect(decision.ignored).toBe(true);
    expect(decision.transient).toBe(true);
    expect(decision.backgroundedAt).toBe(T0 + 500);
    expect(decision.relock).toBe(false);
  });

  it('العودة بعد انتهاء فترة السماح تُقفل رغم أن الخروج وقع داخلها (عطل v3.9.2)', () => {
    const exitAt = T0 + 500;
    const decision = decideAppStateEvent({
      ...base,
      state: 'active',
      now: T0 + AUTH_GRACE_MS + 7_000,
      authEndedAt: T0,
      backgroundedAt: exitAt,
    });
    expect(decision.ignored).toBe(false);
    expect(decision.relock).toBe(true);
    expect(decision.backgroundedAt).toBeNull();
  });

  it('زوج MIUI المتأخر (خروج ثم عودة داخل فترة السماح) لا يُقفل شيئاً', () => {
    const decision = decideAppStateEvent({
      ...base,
      state: 'active',
      now: T0 + 2_000,
      authEndedAt: T0 + 1_000,
      backgroundedAt: T0 + 1_900,
    });
    expect(decision.ignored).toBe(true);
    expect(decision.transient).toBe(true);
    expect(decision.relock).toBe(false);
    // تُصفَّر الحالة كي لا يُقفل حدثٌ لاحق بلا غياب فعلي
    expect(decision.backgroundedAt).toBeNull();
  });

  it('أثناء نافذة البصمة نفسها لا يُسجَّل أي خروج', () => {
    const decision = decideAppStateEvent({
      ...base,
      state: 'background',
      now: T0 + 500,
      authEndedAt: 0,
      backgroundedAt: null,
      authenticating: true,
    });
    expect(decision.ignored).toBe(true);
    expect(decision.transient).toBe(false);
    expect(decision.backgroundedAt).toBeNull();
  });

  it('الوضع الافتراضي هو «فوري عند الخلفية»', () => {
    expect(DEFAULT_AUTO_LOCK_MODE).toBe('immediate');
  });
});

describe('٢) مفتاح استرداد الطوارئ: التهيئة قبل القراءة الصارمة', () => {
  const host = readSource('src/security/recovery/recovery-host.ts');
  const settings = readSource('src/app/settings.tsx');
  const index = readSource('src/security/recovery/index.ts');

  it('ensureSpaceKeyRing موجودة وتستهلك الواجهة العامة لملف التشفير المجمّد', () => {
    expect(host).toContain('export async function ensureSpaceKeyRing');
    expect(host).toContain('ensureSpaceCryptoKeys');
    // القراءة الصارمة تبقى للمسارات التي يجب ألا تولّد شيئاً
    expect(host).toContain('export async function loadSpaceKeyRing');
    expect(index).toContain('ensureSpaceKeyRing');
  });

  it('مسار الإعدادات يهيّئ المفتاح بدل قراءته فقط', () => {
    const block = settings.slice(
      settings.indexOf('const openRecoverySetup'),
      settings.indexOf('const openRecoverySetup') + 2_600
    );
    expect(block).toContain('ensureSpaceKeyRing');
    expect(block).not.toContain('loadSpaceKeyRing(recoverySpaceId);');
    expect(block).toContain("t('recovery.keysUnavailable')");
  });

  it('رسالة الفشل لها مفتاح ترجمة في اللغتين', () => {
    const ar = readSource('src/lib/i18n/ar.json');
    const en = readSource('src/lib/i18n/en.json');
    expect(ar).toContain('"recovery.keysUnavailable"');
    expect(en).toContain('"recovery.keysUnavailable"');
  });
});

describe('٣) نموذج التحويل: زر الحفظ في شريط ثابت خارج التمرير', () => {
  const ui = readSource('src/components/ui.tsx');
  const form = readSource('src/components/TxForm.tsx');

  it('Screen تقبل شريطاً ثابتاً وتحترم المنطقة الآمنة', () => {
    expect(ui).toContain('footer?: React.ReactNode');
    expect(ui).toContain('paddingBottom: Math.max(insets.bottom, 12)');
    expect(ui).toContain('borderTopColor: theme.border');
  });

  it('TxForm تمرّر زر الحفظ في الـfooter لا في المحتوى', () => {
    expect(form).toContain('footer={');
    expect(form).toContain("label={initial ? t('tx.saveEdit') : t('tx.save')}");
    // الزر لم يبق مكرّراً داخل منطقة التمرير
    const footerAt = form.indexOf('footer={');
    const saveAt = form.indexOf("label={initial ? t('tx.saveEdit') : t('tx.save')}");
    expect(footerAt).toBeGreaterThan(0);
    expect(saveAt).toBeGreaterThan(footerAt);
  });

  it('زر «+ جزء» صار هدف لمس كبيراً لا قرصاً صغيراً', () => {
    expect(form).toContain("label={t('split.add')}");
    expect(form).toContain('minHeight: 48');
    expect(form).not.toContain("<Btn small variant=\"soft\" icon=\"➕\" label={t('split.add')}");
  });
});

describe('٤) الموازنات: مدخل دائم لمستخدم جديد', () => {
  const index = readSource('src/app/index.tsx');

  it('لا شرط يخفي بطاقة الموازنات في الرئيسية', () => {
    expect(index).not.toContain('{budgetRows(db).length > 0 ? (');
    expect(index).toContain("router.push('/budgets')");
    expect(index).toContain("t('budgets.createEmpty')");
  });

  it('نص حالة «لا موازنات» مترجم في اللغتين', () => {
    expect(readSource('src/lib/i18n/ar.json')).toContain('"budgets.createEmpty"');
    expect(readSource('src/lib/i18n/en.json')).toContain('"budgets.createEmpty"');
  });
});

describe('٥) الأرقام المنسّقة: فواصل، أرقام عربية، ومحارف اتجاه مخفية', () => {
  it('يقبل 50,000 كما تُعرض في الحقل', () => {
    expect(parseAmount('50,000', 'SYP')).toBe(numberToMinor(50_000, 'SYP'));
  });

  it('يقبل الأرقام العربية والفاصلة العربية', () => {
    expect(parseAmount('٥٠٬٠٠٠', 'SYP')).toBe(numberToMinor(50_000, 'SYP'));
    expect(parseAmount('٥٠٠٠٠', 'SYP')).toBe(numberToMinor(50_000, 'SYP'));
  });

  it('يتجاهل علامات الاتجاه صفرية العرض التي تكسر Number', () => {
    // علامة RTL تُدرجها لوحات المفاتيح العربية: بلا التقشير يُرجع parseAmount صفراً
    expect(parseAmount('50\u200f000', 'SYP')).toBe(numberToMinor(50_000, 'SYP'));
    expect(parseAmount('\u200e50,000\u200f', 'SYP')).toBe(numberToMinor(50_000, 'SYP'));
  });

  it('المبلغ الفارغ يبقى صفراً (الرسالة تبقى رسالة «أدخل المبلغ»)', () => {
    expect(parseAmount('', 'SYP')).toBe(0);
    expect(parseAmount('   ', 'SYP')).toBe(0);
    expect(parseAmount('\u200f', 'SYP')).toBe(0);
  });
});

describe('٦) تقرير الشهر: إشارة الصافي الصريحة', () => {
  const exportSource = readSource('src/lib/export.ts');

  it('الصافي في HTML وPDF يمرّان بإشارة', () => {
    expect(exportSource).toContain('moneySigned(db, r.netSypMinor');
    expect(exportSource).toContain("pdfAmount(report.netSypMinor, 'SYP', hidden, true)");
    expect(exportSource).toContain('function moneySigned');
  });
});

describe('٧) صفّ قفل التطبيق يعرض الحالة الفعلية', () => {
  const settings = readSource('src/app/settings.tsx');

  it('يقرأ lockEnabled ويعرض حالة صريحة', () => {
    expect(settings).toContain("'security.lockState.on'");
    expect(settings).toContain("'security.lockState.off'");
    expect(readSource('src/lib/i18n/ar.json')).toContain('"security.lockState.on"');
    expect(readSource('src/lib/i18n/en.json')).toContain('"security.lockState.on"');
  });

  it('حفظ رمز PIN يُفعّل القفل (رمز PIN هو قفل)', () => {
    const block = settings.slice(settings.indexOf('const finishPinModal'), settings.indexOf('const finishPinModal') + 1_600);
    expect(block).toContain("saveModes(pending !== 'bio' || pinOn, pending === 'bio' || bioOn)");
    expect(settings).toContain('await updateSettingsNow({lockEnabled:pin || bio,pinLockEnabled:pin,biometricEnabled:bio})');
    expect(readSource('src/lib/store.tsx')).toContain('next.lockEnabled === true && !(await hasPinSet())');
    expect(block).toContain('setLockPinPending(null)');
  });

  it('نص القفل يذكر المهل الفعلية بدل «ربع ساعة» القديمة', () => {
    const ar = readSource('src/lib/i18n/ar.json');
    const en = readSource('src/lib/i18n/en.json');
    expect(ar).not.toContain('قفل تلقائي بعد غياب ربع ساعة');
    expect(en).not.toContain('auto-lock after 15 minutes idle');
    expect(ar).toContain('فوري · ٣٠ ثانية · دقيقة · ٥ دقائق');
  });
});

describe('٨) اسم المستخدم: لا يُحذف بالكتابة فوقه بـundefined', () => {
  const onboarding = readSource('src/app/onboarding.tsx');

  it('لا تمرير userName: undefined إلى updateSettings', () => {
    expect(onboarding).not.toContain('userName: wantedUser || undefined');
    expect(onboarding).toContain('if (wantedUser) settingsPatch.userName = wantedUser');
  });
});

describe('٩) بطاقة «تفاصيل إضافية»: نقرة واحدة = تبديل واحد', () => {
  const section = readSource('src/components/CollapsibleSection.tsx');

  it('فيها حارس ضد النقر المزدوج وهدف لمس أوسع', () => {
    expect(section).toContain('lastToggleRef');
    expect(section).toContain('handleToggle');
    expect(section).toContain('hitSlop');
    expect(section).toContain("accessibilityState={{ expanded: !collapsed }}");
  });
});

describe('١٠) حارس الترميز في بوابة الوثائق', () => {
  const docs = readSource('scripts/verify-docs-sync.cjs');

  it('يمنع BOM في ملفات النص ويستثني ملفات ويندوز التي تحتاجه', () => {
    expect(docs.toLowerCase()).toContain('utf-8 bom');
    expect(docs).toContain('BOM_ALLOWED_EXT');
    expect(docs).toContain('0xef');
  });

  it('يمنع المحارف المشوّهة ومحارف الاستبدال', () => {
    expect(docs).toContain('MOJIBAKE');
    expect(docs).toContain('REPLACEMENT_CHAR');
    expect(docs).toContain('mojibake');
  });
});

describe('١١) حذف مساحة يُحدّث هيدر الرئيسية فوراً', () => {
  const profiles = readSource('src/app/profiles.tsx');
  // 🔷 v4.0.0 / Phase 4A-3: كتلة «ثروة المستخدم» انتقلت من بطاقة الرصيد إلى
  // بطاقة `NetWorthCard` المستقلة (داخل قسم مطويّ في الرئيسية) — نفس العقد.
  const card = readSource('src/components/NetWorthCard.tsx');

  it('الحذف يُحدّث عدّاد المساحات في المتجر بعد محو المساحة', () => {
    const block = profiles.slice(
      profiles.indexOf('const performDelete'),
      profiles.indexOf('const confirmDelete')
    );
    /**
     * 🔷 Phase 4B-8: الترتيب انتقل من الشاشة إلى المتجر — `deleteSpaceAtomic`
     * تحذف وتنشر `activeProfileId` و`profiles` و`welcomed` في انتقال واحد،
     * فلم يبقَ في الشاشة `deleteSpace` ثم `reloadActiveProfile` منفصلين.
     * العقد المُختبَر هو نفسه: بعد الحذف يُحدَّث العدّاد في المتجر.
     */
    expect(block.indexOf('planSpaceDelete(')).toBeGreaterThan(-1);
    expect(block.indexOf('await deleteSpaceAtomic(space.id);')).toBeGreaterThan(-1);
    expect(profiles).toContain('deleteSpaceAtomic } = useStore()');
  });

  it('بطاقة الثروة تُعيد قراءة المساحات عند تغيّر عددها', () => {
    expect(card).toContain('profileCount } = useStore()');
    expect(card).toContain('}, [db, profileCount]);');
  });
});
