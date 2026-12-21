// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.2 — هوية نوافذ التأكيد (`ThemedConfirmDialog`) ولوحة `confirmDialog`.
 *
 * القرار: النافذة لا تكتب أي لون داخل المكوّن؛ تقرأ لوحة معتمدة من
 * `src/theme/design-tokens.ts`:
 *  - الداكن `Royal Sapphire` (v3.9.3): سطح `#111827` وثانوي `#172033` وحدود
 *    `#1F2937` ونصّ `#F1F5F9`.
 *  - الفاتح `Deep Teal` (v3.9.3): سطح `#FFFFFF` وثانوي `#F6F8F7` وحدود
 *    `#DBE4E2` ونصّ `#111827`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  confirmDialog,
  contrastRatio,
  lightColors,
  colors,
  palette,
} from '../../theme/design-tokens';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

describe('لوحة نافذة التأكيد المعتمدة', () => {
  it('الوضع الداكن: سطوح Sapphire وحدود واضحة', () => {
    expect(confirmDialog.dark.surface).toBe('#0D1F1A');
    expect(confirmDialog.dark.surfaceAlt).toBe('#122923');
    expect(confirmDialog.dark.border).toBe('rgba(52, 211, 153, 0.16)');
    expect(confirmDialog.dark.text).toBe('#F0F5F9');
  });

  it('الوضع الفاتح: سطح أبيض وحدود فيروزية رمادية ونص داكن', () => {
    expect(confirmDialog.light.surface).toBe('#FFFFFF');
    expect(confirmDialog.light.surfaceAlt).toBe('#F7FBF9');
    expect(confirmDialog.light.text).toBe('#122235');
    expect(confirmDialog.light.border).toBe('rgba(16, 185, 129, 0.22)');
  });

  it('تباين النص الأساسي واللون الثانوي يوافقان القيم المحددة لكل وضع', () => {
    expect(contrastRatio(confirmDialog.dark.text, confirmDialog.dark.surface)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(confirmDialog.light.text, confirmDialog.light.surface)).toBeGreaterThanOrEqual(7);
    // النص الثانوي لا يقلّ عن AA
    expect(contrastRatio(confirmDialog.dark.muted, confirmDialog.dark.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(confirmDialog.light.muted, confirmDialog.light.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('أزرار النافذة متناغمة مع الهوية: أساسي فيروزي/ياقوتي وخطر أحمر', () => {
    expect(confirmDialog.dark.primary).toBe(colors.primary);
    expect(confirmDialog.light.primary).toBe(lightColors.primary);
    expect(confirmDialog.dark.danger).toBe(colors.expense);
    expect(confirmDialog.light.danger).toBe(lightColors.expense);
    expect(contrastRatio(confirmDialog.dark.onPrimary, confirmDialog.dark.primary)).toBeGreaterThanOrEqual(3);
    expect(Number(contrastRatio(confirmDialog.dark.onPrimary, confirmDialog.dark.primary).toFixed(2))).toBe(9.22);
    // أزرار النافذة نصّها كبير/عريض ⇒ حدّ 3:1 لعنصر التحكّم (الهوية المعتمدة)
    expect(contrastRatio(confirmDialog.light.onPrimary, confirmDialog.light.primary)).toBeGreaterThanOrEqual(3);
    expect(Number(contrastRatio(confirmDialog.light.onPrimary, confirmDialog.light.primary).toFixed(2))).toBe(6.75);
  });
});

describe('المكوّن يقرأ اللوحة ولا يكتب ألواناً', () => {
  const host = readSource('src/components/ThemedConfirmDialog.tsx');

  it('يستورد اللوحة ويختار حسب الثيم النشط', () => {
    expect(host).toContain('confirmDialog');
    expect(host).toContain("theme.name === 'light' ? confirmDialog.light : confirmDialog.dark");
    expect(host).toContain('scheme.surface');
    expect(host).toContain('scheme.border');
    expect(host).toContain('scheme.danger');
    expect(host).toContain("variant={danger ? 'danger' : cancel ? 'soft' : 'primary'}");
    expect(readSource('src/components/ui.tsx')).toContain('theme.onAddSurface ?? theme.onPrimary');
  });

  it('لا لون سداسي مكتوباً يدوياً داخل المكوّن', () => {
    // التعليقات التوثيقية تذكر القيم المقاسة — الحكم على الكود وحده
    const code = host
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(?<!:)\/\/[^\n]*/g, '');
    expect(code).not.toMatch(/#[0-9A-Fa-f]{6}\b/);
    expect(code).not.toMatch(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+/);
  });

  it('المضيف يُركَّب مرة واحدة في الجذر وتحت ستارة الخصوصية', () => {
    const layout = readSource('src/app/_layout.tsx');
    expect(layout.split('<ThemedConfirmDialogHost />').length - 1).toBe(1);
    expect(host).toContain('zIndex: 8500');
  });
});
