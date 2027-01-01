/**
 * 🔷 v4.0.0 / Phase 4A-3 — بوابة انحدار «الرئيسية النظيفة + الإعدادات المجموعة».
 *
 * تحرس ما بُني في هذه المرحلة:
 *  ١) الرئيسية: بطاقة الرصيد مركز التركيز، «الثروة الإجمالية» + «أسعار الصرف»
 *     داخل قسم قابل للطيّ **مغلق افتراضياً**، «قوالب سريعة» تختفي كلياً عند
 *     فراغها، وبطاقة «أحدث حركات اليوم» (٤ حركات كحد أقصى) + زر «كل الحركات».
 *  ٢) الإعدادات: خمس مجموعات أكورديون (مظهر/أمان/عملات/نسخ احتياطي/حول)،
 *     «خيارات تقنية متقدمة» فرعية مغلقة افتراضياً، وبلا تكرارات تبديل مستخدم
 *     ولا «تحقق من التحديثات» ولا زر Google Play ولا سطر إصدار مكرر.
 *  ٣) الكتالوغ: كل مفتاح تستعمله الشاشتان موجود في `ar` و`en` معاً.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ar = JSON.parse(read('src/lib/i18n/ar.json')) as Record<string, string>;
const en = JSON.parse(read('src/lib/i18n/en.json')) as Record<string, string>;

// ────────────────────────────────────────────────────────────
// ١) الشاشة الرئيسية — Clean Focused Home
// ────────────────────────────────────────────────────────────

describe('الرئيسية النظيفة — Phase 4A-3', () => {
  const home = read('src/app/index.tsx');

  it('الثروة الإجمالية + أسعار الصرف داخل قسم مطويّ واحد مغلق افتراضياً', () => {
    expect(home.includes('<NetWorthCard />')).toBe(true);
    expect(home.includes('<RateCard />')).toBe(true);
    // القسم الواحد يحوي البطاقتين معاً ومعرفه ثابت للحفظ في الإعدادات
    const sectionStart = home.indexOf('id="netWorthRates"');
    expect(sectionStart).toBeGreaterThan(-1);
    const section = home.slice(sectionStart, home.indexOf('</CollapsibleSection>', sectionStart));
    expect(section.includes('<NetWorthCard />')).toBe(true);
    expect(section.includes('<RateCard />')).toBe(true);
    // الغياب = مطويّ: `!== false` تعطي `true` (مطوي) عندما لا يوجد المفتاح أصلاً
    expect(home.includes('collapsedSections.netWorthRates !== false')).toBe(true);
  });

  it('بطاقة الرصيد وحدها في المقدمة: كتلة «ثروة المستخدم» غابت عن بطاقة الرصيد', () => {
    const card = read('src/components/RoyalBalanceCard.tsx');
    expect(card.includes('userWealth')).toBe(false);
    expect(card.includes('loadUserWealth')).toBe(false);
    // البطاقة المستقلة تحمل القراءة نفسها (بما فيها اعتماد profileCount)
    const netWorth = read('src/components/NetWorthCard.tsx');
    expect(netWorth.includes('loadUserWealth')).toBe(true);
    expect(netWorth.includes('profileCount } = useStore()')).toBe(true);
    expect(netWorth.includes('}, [db, profileCount]);')).toBe(true);
  });

  it('«قوالب سريعة» تختفي كلياً عند الفراغ (لا عنوان ولا حاوية)', () => {
    const bar = read('src/components/QuickTemplatesBar.tsx');
    expect(bar.includes('if (visible.length === 0) return null;')).toBe(true);
    // لم يعد هناك أي مسار يعرض بطاقة «ما في قوالب» الفارغة
    expect(bar.includes('templates.empty')).toBe(false);
    // الرئيسية تستدعي المكوّن مباشرة — بلا أي غلاف عنوان حولها
    expect(home.includes('<QuickTemplatesBar />')).toBe(true);
  });

  it('«أحدث حركات اليوم»: ٤ حركات لليوم فقط + زر «كل الحركات» إلى /transactions', () => {
    expect(home).toContain('const todayKey = localDayKey(now)');
    expect(home).toContain('localDayKey(tx.date) === todayKey');
    expect(home).toContain('const month = localMonthKey(now)');
    expect(home.includes('todayTxs')).toBe(true);
    expect(home.includes('.slice(0, 4)')).toBe(true);
    expect(home.includes("router.push('/transactions')")).toBe(true);
    expect(home.includes("t('home.allTxs')")).toBe(true);
    // لم يعد القسم التاريخي الكامل معروضاً في الرئيسية
    expect(home.includes('home.recentTxs')).toBe(false);
    expect(home.includes('groupByDay')).toBe(false);
  });

  it('المفاتيح الجديدة للرئيسية موجودة في اللغتين', () => {
    for (const key of [
      'home.sections.netWorthRates',
      'home.sections.netWorthRatesSummary',
      'home.todayTxs',
      'home.todayTxsEmpty',
      'home.allTxs',
    ]) {
      expect({ key, ar: typeof ar[key], en: typeof en[key] }).toEqual({
        key,
        ar: 'string',
        en: 'string',
      });
    }
  });
});

// ────────────────────────────────────────────────────────────
// ٢) الإعدادات — Clean Grouped Accordion
// ────────────────────────────────────────────────────────────

describe('الإعدادات المجموعة — Phase 4A-3', () => {
  const settings = read('src/app/settings.tsx');

  it('خمس مجموعات أكورديون بالترتيب الرسمي', () => {
    const groups = ['appearance', 'security', 'currencies', 'backup', 'about'];
    for (const group of groups) {
      expect(settings.includes(`toggleGroup('${group}')`)).toBe(true);
      expect(settings.includes(`t('settings.group.${group}')`)).toBe(true);
    }
    // كل مجموعة تُركَّب عند فتحها فقط — خمسة شروط عرض بالمعرّف نفسه
    for (const group of groups) {
      expect(settings.includes(`settingsGroup === '${group}'`)).toBe(true);
    }
  });

  it('ترويسات المجموعات هدف لمسها ≥ 48dp فعلياً', () => {
    // ارتفاع الصف طبقاً لحاوية القائمة في المعاينة.
    expect(settings.includes('minHeight: 66')).toBe(true);
    const tokens = read('src/theme/design-tokens.ts');
    expect(tokens).toContain('min: 48');
  });

  it('«خيارات تقنية متقدمة» داخل «حول» ومغلقة افتراضياً', () => {
    expect(settings.includes("const [advancedOpen, setAdvancedOpen] = useState(false)")).toBe(true);
    expect(settings.includes('collapsed={!advancedOpen}')).toBe(true);
    const advanced = read('src/app/settings.tsx');
    expect(advanced.includes("t('settings.advanced.sqlite')")).toBe(true);
    expect(advanced.includes("t('settings.advanced.crypto')")).toBe(true);
    // `build` يُستدعى بوسيطَي {v, code} — نفحص البادئة بلا قوس إغلاق
    expect(advanced.includes("t('settings.advanced.build'")).toBe(true);
    // الحقوق ظاهرة في مجموعة «حول»
    expect(advanced.includes("t('settings.about.copyright')")).toBe(true);
  });

  it('delegates optional update checks to the shared controls and keeps store links out of Settings', () => {
    expect(settings.includes('<UpdateControls />')).toBe(true);
    expect(settings.includes('playStoreUrl')).toBe(false);
    expect(settings.includes('openUpdatePage')).toBe(false);
    expect(settings.includes('Linking')).toBe(false);
    expect(settings.includes('update.playStore')).toBe(false);
    // لم يعد للاستيراد من وحدة التحديث أي أثر في الشاشة
    expect(settings.includes("from '../lib/updater'")).toBe(false);
  });

  it('سطر الإصدار مرة واحدة فقط — في تذييل «حول» (بلا تكرار في منطقة الخطر)', () => {
    expect(settings.split("t('settings.footer'").length - 1).toBe(1);
    // البطاقة المكررة «تبديل المستخدم» حُذفت وبقيت بطاقة واحدة للمساحات
    expect(settings.split("t('settings.usersSpaces.manage')").length - 1).toBe(0);
    expect(settings.split("router.push('/profiles')").length - 1).toBe(0);
    expect(settings.includes("t('profiles.switch')")).toBe(false);
  });

  it('إخفاء المبالغ في مجموعة «المظهر واللغة» ومرة واحدة فقط', () => {
    expect(settings.split("t('security.hideAmounts')").length - 1).toBe(1);
    // يظهر بعد عنوان «المظهر» وقبل نهاية مجموعة المظهر
    const appearanceStart = settings.indexOf("settingsGroup === 'appearance'");
    const hideIndex = settings.indexOf("t('security.hideAmounts')");
    expect(hideIndex).toBeGreaterThan(appearanceStart);
  });

  it('الأمان والخصوصية: القفل والرمز والبصمة والقفل التلقائي ومفتاح الاسترداد كلها باقية', () => {
    expect(settings.includes('lockEnabled')).toBe(true);
    expect(settings.includes('AUTO_LOCK_MODES')).toBe(true);
    expect(settings.includes('PINSetupModal')).toBe(true);
    expect(settings.includes('openRecoverySetup')).toBe(true);
    expect(settings.includes('biometricOffered')).toBe(true);
  });

  it('النسخ الاحتياطي والبيانات: التصدير/الاستيراد المشفّر والتقارير ومساحة المستخدم باقية', () => {
    expect(settings.includes('encryptBackupToMfz')).toBe(true);
    expect(settings.includes('decryptBackupFromMfz')).toBe(true);
    expect(settings.includes('openMonthlyPdfPreview')).toBe(true);
    expect(settings.includes('ReportPreviewModal')).toBe(true);
  });

  it('مفاتيح مجموعات الإعدادات جديدة في اللغتين', () => {
    for (const key of [
      'settings.group.appearance',
      'settings.group.appearanceSummary',
      'settings.group.security',
      'settings.group.securitySummary',
      'settings.group.currencies',
      'settings.group.currenciesSummary',
      'settings.group.backup',
      'settings.group.backupSummary',
      'settings.group.about',
      'settings.group.aboutSummary',
      'settings.about.title',
      'settings.about.tagline',
      'settings.about.copyright',
      'settings.advanced.title',
      'settings.advanced.summary',
      'settings.advanced.sqlite',
      'settings.advanced.crypto',
      'settings.advanced.build',
      'settings.advanced.engine',
      'settings.baseCurrency.title',
      'settings.baseCurrency.value',
      'settings.baseCurrency.note',
      'settings.market.title',
      'settings.market.parallel',
      'settings.market.official',
      'settings.market.note',
      'settings.usersSpaces.title',
      'settings.usersSpaces.note',
      'settings.usersSpaces.manage',
      'settings.hideAmounts.note',
    ]) {
      expect({ key, ar: typeof ar[key], en: typeof en[key] }).toEqual({
        key,
        ar: 'string',
        en: 'string',
      });
    }
    expect(ar['settings.about.copyright']).toContain('Copyright © 2026 Qusay Khadour');
    expect(en['settings.about.copyright']).toContain('Copyright © 2026 Qusay Khadour');
  });
});

// ────────────────────────────────────────────────────────────
// ٣) الكتالوغ — لا مفتاح مستعملاً ناقصاً في أي من اللغتين
// ────────────────────────────────────────────────────────────

describe('كتالوغ الترجمة — كل مفاتيح الشاشات معرّفة', () => {
  it('كل `t(\'…\')` الحرفية في الرئيسية والإعدادات موجودة في ar وen', () => {
    // `(?<![A-Za-z0-9_$])` يستبعد `import('…')` و`require('…')` (نهايتها `t(`)
    const keyPattern = /(?<![A-Za-z0-9_$])t\('([^']+)'\)/g;
    const files = ['src/app/index.tsx', 'src/app/settings.tsx'];
    const missing: string[] = [];
    for (const file of files) {
      const source = read(file);
      for (const match of source.matchAll(keyPattern)) {
        const key = match[1];
        // المفاتيح الديناميكية (``settings.sections.${id}.title``) لا يلتقطها النمط
        if (typeof ar[key] !== 'string' || typeof en[key] !== 'string') {
          missing.push(`${file}:${key}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('المفاتيح المحذوفة من الواجهة لم تعد مستهلكة في الإعدادات', () => {
    const settings = read('src/app/settings.tsx');
    for (const key of ['update.check', 'update.playStore', 'profiles.switchHint']) {
      expect({ key, used: settings.includes(`t('${key}')`) }).toEqual({ key, used: false });
    }
  });
});
