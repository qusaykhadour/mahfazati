// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import fs from 'fs';
import path from 'path';
import {
  MONEY_NBSP,
  formatMoney,
  moneyDisplayParts,
  moneyText,
  moneyTextParts,
  setMoneyLocale,
} from '../money';
import { contrastRatio, inkHero, motion } from '../../theme/design-tokens';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const LRI = '\u2066';
const PDI = '\u2069';

describe('v4.6.0 M4 — بطاقات الرصيد وتنظيف الحركة وفصل الرقم عن العملة', () => {
  beforeEach(() => {
    setMoneyLocale('ar');
  });

  it('moneyText يفصل الرقم عن الرمز العربي بمسافة غير قابلة للكسر داخل عزل bidi', () => {
    expect(MONEY_NBSP).toBe('\u00A0');
    expect(moneyText(0, 'SYP')).toBe(`${LRI}0${MONEY_NBSP}ل.س${PDI}`);
    expect(moneyText(125000, 'SYP', { forceSign: '+' })).toBe(`${LRI}+125,000${MONEY_NBSP}ل.س${PDI}`);
    expect(moneyText(0, 'SYP').includes('0\u00A0ل.س')).toBe(true);
    expect(moneyText(0, 'SYP').includes('0 ل.س')).toBe(false);
    // رمز نقدي لاتيني لا يحتاج فاصلاً؛ النصّ الخام للتصدير لم يتغيّر.
    expect(moneyText(0, 'USD')).toBe(`${LRI}$0.00${PDI}`);
    expect(formatMoney(0, 'SYP')).toBe('0 ل.س');
  });

  it('moneyDisplayParts يعزل الرقم والرمز كلٌّ على حدة ويضع الفاصل للعربية فقط', () => {
    const syp = moneyDisplayParts(moneyTextParts(0, 'SYP'));
    expect(syp.number).toBe(`${LRI}0${PDI}`);
    expect(syp.separator).toBe(MONEY_NBSP);
    expect(syp.symbol).toBe(`${LRI}ل.س${PDI}`);
    expect(`${syp.number}${syp.separator}${syp.symbol}`).toBe(`${LRI}0${PDI}\u00A0${LRI}ل.س${PDI}`);

    const usd = moneyDisplayParts(moneyTextParts(0, 'USD'));
    expect(usd.number).toBe(`${LRI}0.00${PDI}`);
    expect(usd.symbol).toBe(`${LRI}$${PDI}`);
    expect(usd.separator).toBe('');
    expect(usd.symbolFirst).toBe(true);

    expect(moneyDisplayParts(moneyTextParts(125000, 'SYP', { hidden: true }))).toEqual({
      hidden: true, number: '', symbol: '', symbolFirst: false, separator: '',
    });
  });

  it('سطح البطاقة الحبرية موحّد في البطاقات الثلاث: لون صافٍ وهالة محيطية بلا مستطيلات داخلية', () => {
    const source = read('src/components/JadeMotion.tsx');
    expect(source).toContain('const heroSurface = warm ? warmDebt.hero[0] : inkHero.surface');
    expect(source).toContain('backgroundColor: hero ? heroSurface : palette.card[1]');
    expect(source).toContain('{!hero && <LinearGradient');
    expect(source).not.toContain('{hero && <LinearGradient');
    expect(source).not.toContain('palette.hero');
    expect(source).toContain('borderRadius: hero ? motion.radius.card : radius.cardLarge');
    expect(source).toContain('overflow: \'hidden\'');
    expect(source).toContain('shadowColor: heroShadow');
    expect(motion.radius.card).toBe(20);

    // النصوص البيضاء والثانوية على السطح الحبري تحقق WCAG AA.
    expect(contrastRatio(inkHero.ink, inkHero.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(inkHero.secondary, inkHero.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(inkHero.link, inkHero.surface)).toBeGreaterThanOrEqual(4.5);

    // بطاقتا الحسابات والديون تستخدمان نفس السطح ونفس الأقواس ونفس الهالة
    // ونفس حجم الرصيد الرئيسي ومحاذاته، مع شارة عدد زمردية تقابل العنوان.
    for (const screen of ['src/app/accounts.tsx', 'src/components/SavingsSection.tsx']) {
      expect(read(screen)).toContain('<BalanceSummaryCard');
    }
    for (const file of ['src/components/BalanceSummaryCard.tsx', 'src/app/debts.tsx']) {
      const card = read(file);
      const shared = file.endsWith('BalanceSummaryCard.tsx');
      const wide = shared ? 'wide' : 'wideSummary';
      expect(card).toContain("backgroundColor: inkHero.surface");
      expect(card).toContain('overflow: \'hidden\'');
      expect(card).toContain(shared ? '<CardIdentityLines surface="ink" />' : '<SummaryWaves />');
      expect(card).toContain('inkHero.wave');
      expect(card).toContain(`paddingHorizontal: ${wide} ? 24 : 20`);
      expect(card).toContain(`paddingTop: ${wide} ? 20 : 13`);
      expect(card).toContain(`paddingBottom: ${wide} ? 12 : 8`);
      expect(card).toContain(shared ? '...balance, fontWeight:' : 'summaryType.balance');
      expect(card).toContain('unitSize={18}');
      expect(card).toContain('align="start"');
      expect(card).toContain(shared ? 'rowStyle, badge' : 'SUMMARY_BADGE');
      expect(card).toContain('flex: 1, fontSize: 14, fontWeight: \'500\'');
      expect(card).toContain('width: \'100%\'');
    }
    expect(read('src/app/debts.tsx')).not.toContain('<JadeCard hero warm');
  });

  it('كبسولة التنقل لا تكتب على sharedValue أثناء التصيير (Strict Mode)', () => {
    const source = read('src/components/NavCapsule.tsx');
    const providerStart = source.indexOf('export function NavCapsuleProvider');
    const providerEnd = source.indexOf('/** يستعمل المزوّد الثابت');
    expect(providerStart).toBeGreaterThan(-1);
    expect(providerEnd).toBeGreaterThan(providerStart);
    const provider = source.slice(providerStart, providerEnd);
    expect(provider).not.toContain('.value');
    expect(provider).toContain('useCreateNavCapsuleStore(sessionKey)');
    const storeFactory = source.slice(source.indexOf('export function useCreateNavCapsuleStore'),
      source.indexOf('const NavCapsuleContext'));
    expect(storeFactory).not.toContain('.value');
    // الكتابة على القيم المشتركة تبقى محصورة في useEffect داخل useNavCapsuleTransition.
    const transitionStart = source.indexOf('export function useNavCapsuleTransition');
    const transitionEnd = source.indexOf('export function useNavCapsuleStyle');
    const transition = source.slice(transitionStart, transitionEnd);
    expect(transition.indexOf('useEffect(() => {')).toBeGreaterThan(-1);
    expect(transition.indexOf('.value =')).toBeGreaterThan(transition.indexOf('useEffect(() => {'));
  });
});
