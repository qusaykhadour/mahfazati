// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.2 — هوية نوافذ التأكيد (`ThemedConfirmDialog`) ولوحة `confirmDialog`.
 *
 * القرار: النافذة لا تكتب أي لون داخل المكوّن؛ تقرأ لوحة معتمدة من
 * `src/theme/design-tokens.ts`:
 *  - الداكن `Royal Emerald Banking`: سطح `#0E1F1A` وثانوي `#132A23` وحدود ذهبية
 *    خفيفة `rgba(212,175,55,0.25)` ونص عاجي عالي التباين.
 *  - الفاتح `Royal Ivory`: سطح `#FAF8F3` وثانوي `#FFFFFF` وحدود رمادية دافئة ونص داكن.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  confirmDialog,
  contrastRatio,
  lightColors,
  colors,
} from '../../theme/design-tokens';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

describe('لوحة نافذة التأكيد المعتمدة', () => {
  it('الوضع الداكن: السطحان والحدّ الذهبي الخفيف', () => {
    expect(confirmDialog.dark.surface).toBe('#0E1F1A');
    expect(confirmDialog.dark.surfaceAlt).toBe('#132A23');
    expect(confirmDialog.dark.border).toBe('rgba(212,175,55,0.25)');
    expect(confirmDialog.dark.text).toBe('#F5F7F6');
  });

  it('الوضع الفاتح: عاجي دافئ وحدود رمادية ونص داكن', () => {
    expect(confirmDialog.light.surface).toBe('#FAF8F3');
    expect(confirmDialog.light.surfaceAlt).toBe('#FFFFFF');
    expect(confirmDialog.light.text).toBe('#0B1914');
    expect(confirmDialog.light.border).toBe('#DED6C6');
  });

  it('التباين فوق AAA في الوضعين', () => {
    expect(contrastRatio(confirmDialog.dark.text, confirmDialog.dark.surface)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(confirmDialog.light.text, confirmDialog.light.surface)).toBeGreaterThanOrEqual(7);
    // النص الثانوي لا يقلّ عن AA
    expect(contrastRatio(confirmDialog.dark.muted, confirmDialog.dark.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(confirmDialog.light.muted, confirmDialog.light.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('أزرار النافذة متناغمة مع الهوية: أساسي زمردي وخطر ياقوتي', () => {
    // السطح الأساسي في الداكن أفتح قليلاً من البطاقة العادية ليُقرأ كزر
    expect(confirmDialog.dark.primary).toBe(colors.cardElevated);
    expect(confirmDialog.light.primary).toBe(lightColors.primary);
    expect(confirmDialog.dark.danger).toBe(colors.expense);
    expect(confirmDialog.light.danger).toBe(lightColors.expense);
    expect(contrastRatio(confirmDialog.light.onPrimary, confirmDialog.light.primary)).toBeGreaterThanOrEqual(4.5);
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
    expect(host).toContain('scheme.onPrimary');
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
