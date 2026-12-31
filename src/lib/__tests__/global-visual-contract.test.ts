jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (options: Record<string, unknown>) => options.android ?? options.default },
  PixelRatio: { get: () => 1 },
}));

import fs from 'fs';
import path from 'path';
import { colors, lightColors } from '../../theme/design-tokens';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (relative: string): string => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const tabBar = read('src/components/TabBar.tsx');
const navigation = read('src/components/ResponsiveNavigation.tsx');
const ui = read('src/components/ui.tsx');
const balance = read('src/components/RoyalBalanceCard.tsx');
const home = read('src/app/index.tsx');
const budgets = read('src/app/budgets.tsx');
const settings = read('src/app/settings.tsx');
const layout = read('src/app/_layout.tsx');

describe('global visual contract — Deep Teal (light) & Royal Sapphire (dark)', () => {
  it('uses the approved active and inactive navigation colors in both schemes', () => {
    expect(lightColors.activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(colors.activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(lightColors.onActiveSurface).toBe('#065F46');
    expect(colors.onActiveSurface).toBe('#6EE7B7');
    expect(lightColors.onActiveSurfaceLabel).toBe('#065F46');
    expect(colors.onActiveSurfaceLabel).toBe('#6EE7B7');
    expect(tabBar).toContain('const activeInk = theme.onActiveSurface ?? theme.primary;');
    expect(tabBar).toContain('color={activeInk}');
    expect(tabBar).toContain("fontWeight: active ? '700' : '500'");
    expect(tabBar).toContain('capsuleBaseStyle(theme.activeSurface ?? theme.addSurface ?? theme.primary');
    expect(tabBar).toContain('interpolateColor(progress.value, [0, 1], [theme.muted, activeInk])');
    expect(tabBar).not.toContain("'#059669'");
    expect(navigation).toContain('const activeSurface = theme.activeSurface ?? theme.addSurface ?? theme.primary;');
    expect(navigation).not.toContain("'#047857'");
  });

  it('renders each main royal panel on the neutral card surface with its border', () => {
    expect(ui).toContain('const gradient = jadeSurfaces[theme.name].card');
    expect(ui).toContain('const edge = theme.cardBorder ?? theme.border;');
    expect(ui).toContain('borderWidth: 1');
    expect(ui).toContain('borderColor: edge');
    expect(read('src/app/accounts.tsx')).toContain('<JadeCard');
    expect(read('src/app/debts.tsx')).toContain('<JadeCard hero');
    expect(read('src/app/reports.tsx')).toContain('<RoyalPanel');
    for (const screen of ['src/app/accounts.tsx', 'src/components/SavingsSection.tsx']) {
      expect(read(screen)).toContain('<BalanceSummaryCard');
    }
  });

  it('draws the balance card from the approved per-scheme tokens (no hard-coded hex)', () => {
    expect(balance).toContain('backgroundColor: inkHero.surface');
    expect(balance).toContain('color={inkHero.ink}');
    expect(balance).toContain('inkHero.divider');
    expect(balance).not.toContain('LinearGradient');
    expect(balance).not.toMatch(/#[a-f0-9]{6}/i);
    expect(balance.match(/M-?\d+ 210 C/g)).toHaveLength(22);
    expect(balance).not.toContain("'#072920'");
    expect(balance).not.toContain("'rgba(16, 185, 129, 0.30)'");
  });

  it('uses jade glass and accessible text for primary CTA buttons', () => {
    const button = ui.slice(ui.indexOf('export function Btn('), ui.indexOf('export function Chip('));
    expect(button).toContain('primary ? theme.addSurface : palette.tint');
    expect(button).toContain('? (theme.onAddSurface ?? theme.onPrimary)');
    expect(budgets).toContain("<Btn label={t('budgets.save')}");
    expect(settings).not.toMatch(/label=.*(?:pdf\.monthly|monthlyReport)[\s\S]{0,180}variant="(?:gold|warning)"/);
  });

  it('wraps the latest-today-transactions section in one themed card', () => {
    expect(home).toContain("}>{t('home.todayTxs')}</SectionTitle>");
    expect(home).toMatch(/<Card style=\{\{ paddingVertical: 0, paddingHorizontal: 14 \}\}>[\s\S]*?todayTxs\.map/);
  });

  it('injects a 5px theme-colored scrollbar only for web', () => {
    expect(layout).toContain("Platform.OS === 'web'");
    expect(layout).toContain('::-webkit-scrollbar');
    expect(layout).toContain('width: 5px');
    // اللون من الثيم لا رقم سداسي ثابت
    expect(layout).toContain('background: ${theme.border}');
  });
});
