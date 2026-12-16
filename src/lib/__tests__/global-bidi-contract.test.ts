import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (relative: string): string => fs.readFileSync(path.join(ROOT, relative), 'utf8');

describe('global bidi and money presentation contract', () => {
  it('keeps month arrows pointed by app locale in both directions', () => {
    const reports = read('src/app/reports.tsx');
    const onboarding = read('src/app/onboarding.tsx');
    expect(reports).toContain("const prevArrow = isRTL ? 'chevron-right' : 'chevron-left'");
    expect(reports).toContain("const nextArrow = isRTL ? 'chevron-left' : 'chevron-right'");
    expect(onboarding).toContain("const nextLabel = t('onboarding.next');");
    expect(onboarding).toContain('layout.rowStyle');
  });

  it('isolates the exposure currency and signed ten-percent movement', () => {
    const home = read('src/app/index.tsx');
    const ar = JSON.parse(read('src/lib/i18n/ar.json')) as Record<string, string>;
    const en = JSON.parse(read('src/lib/i18n/en.json')) as Record<string, string>;
    expect(ar['exposure.impactLead']).toContain('{change}');
    expect(en['exposure.impactLead']).toContain('{change}');
    expect(home).toContain("cur: isolateBidi(r.currency)");
    expect(home).toContain("change: isolateBidi('±10%')");
  });

  it('isolates the report month and renders the filter count as an LTR token', () => {
    const reports = read('src/app/reports.tsx');
    const transactions = read('src/app/transactions.tsx');
    expect(reports).toContain('isolateBidi(monthLabel(month, locale))');
    expect(transactions).toContain("n: isolateBidi(String(active))");
  });

  it('renders signed report money with MoneyText so the sign stays with the number', () => {
    const reports = read('src/app/reports.tsx');
    expect(reports).toContain('<MoneyText');
    expect(reports).toContain('amount={compare.netChangeMinor}');
    expect(reports).toContain('sign');
    expect(reports).toContain('color={compare.netChangeMinor >= 0 ? theme.income : theme.expense}');
  });

  it('disables the future-month arrow and keeps it visible at opacity 0.35', () => {
    const reports = read('src/app/reports.tsx');
    expect(reports).toContain('disabled={atCurrentMonth}');
    expect(reports).toContain('accessibilityState={{ disabled: atCurrentMonth }}');
    expect(reports).toContain('opacity: atCurrentMonth ? 0.35 : 1');
  });
});
