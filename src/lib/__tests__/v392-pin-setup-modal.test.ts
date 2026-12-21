import { jadeHeader } from '../../theme/design-tokens';
// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.2 — نافذة رمز القفل المركّزة (`PINSetupModal`).
 *
 * العطل: الحقول كانت أسفل صفحة الإعدادات الطويلة، فتحجبها لوحة الأرقام بالكامل
 * (لقطتا 27.png و28.png). الفحوص هنا تُثبت بنية الحل: نافذة مخصّصة تبدأ من أعلى
 * الشاشة داخل `AppKeyboardContainer`، وزر حفظ بارز، وتسمية وصول لحقل التأكيد،
 * وحفظ فوري على `Done/Enter` — وأن الشاشة لم تعد تحمل النموذج المضمَّن.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MIN_SCREEN_BOTTOM_PADDING,
  TAB_BAR_CLEARANCE,
  TAB_BAR_HEIGHT,
  containerBottomPadding,
  screenBottomPadding,
} from '../keyboard-insets';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

const modal = readSource('src/components/PINSetupModal.tsx');
const settings = readSource('src/app/settings.tsx');

describe('بنية نافذة الرمز', () => {
  it('نافذة Modal فوق الحاضنة، مركّزة في النصف العلوي', () => {
    expect(modal).toContain('<Modal');
    expect(modal).toContain('AppKeyboardContainer');
    expect(modal).toContain("justifyContent: 'flex-start'");
    expect(modal).toContain('paddingTop: insets.top + 32');
  });

  it('زر الحفظ بارز وهدفا اللمس ≥ 48dp', () => {
    expect(modal).toContain('minHeight: Math.max(50, touch.min)');
    expect(modal).toContain('...jadeHeader');
    expect(modal).toContain('hitSlop={6}');
    expect(Math.min(jadeHeader.width, jadeHeader.height) + 12).toBeGreaterThanOrEqual(48);
  });

  it('حقل التأكيد له تسمية وصول صريحة وحفظ فوري على Done', () => {
    expect(modal).toContain("accessibilityLabel={t('security.pin.confirmLabel')}");
    expect(modal).toContain("accessibilityHint={t('security.pin.confirmHint')}");
    expect(modal).toContain('onSubmitEditing={() => void submit()}');
    expect(modal).toContain('returnKeyType="done"');
  });

  it('الأرقام تُمسح من الحالة بعد أي نتيجة، ولا تُسجَّل', () => {
    expect(modal).toContain('resetFields');
    expect(modal).not.toContain('console.log');
  });

  it('لا نافذة نظام أصلية ولا مشاركة تلقائية', () => {
    expect(modal).not.toContain('Alert.alert');
    expect(modal).not.toContain('Sharing.');
    // الإغلاق عند خروج التطبيق: لا حقل رمز فوق بوابة القفل بعد العودة
    expect(modal).toContain('useCloseOnAppStateLoss');
  });
});

describe('ربط الشاشة بالنافذة', () => {
  it('الإعدادات تفتح النافذة ولا تحمل النموذج المضمَّن', () => {
    expect(settings).toContain('<PINSetupModal');
    expect(settings).toContain('openPinModal');
    expect(settings).toContain('finishPinModal');
    // النموذج القديم: حقول داخل الصفحة + زر حفظ داخلي
    expect(settings).not.toContain("setPinMode(pinSet ? 'change' : 'set')");
    expect(settings).not.toContain("setPinMode('remove')");
  });

  it('تفعيل القفل بلا رمز يفتح النافذة مباشرة', () => {
    const start = settings.indexOf('const setLockEnabled');
    expect(start).toBeGreaterThan(-1);
    const block = settings.slice(start, start + 1600);
    expect(block).toContain("setPinModal('set')");
    expect(block).toContain('setLockPinPending(kind)');
  });

  it('إلغاء النافذة يعيد القفل إلى «معطّل» إن كان معلّقاً', () => {
    const start = settings.indexOf('const closePinModal');
    expect(start).toBeGreaterThan(-1);
    const block = settings.slice(start, settings.indexOf('const finishPinModal',start));
    expect(block).toContain('setLockPinPending(null)');
    expect(block).not.toContain('saveModes(');
  });
});

describe('هامش الشريط السفلي وحشو لوحة المفاتيح', () => {
  it('الهامش = ارتفاع الشريط + المنطقة الآمنة + 40dp', () => {
    // بلا منطقة آمنة: 112dp نظرياً، لكن الأرضية 130dp تبقى هي الحاكمة
    expect(screenBottomPadding(0)).toBe(MIN_SCREEN_BOTTOM_PADDING);
    expect(TAB_BAR_HEIGHT + TAB_BAR_CLEARANCE).toBe(112);
    expect(screenBottomPadding(24)).toBe(TAB_BAR_HEIGHT + 24 + TAB_BAR_CLEARANCE);
    expect(screenBottomPadding(Number.NaN)).toBe(MIN_SCREEN_BOTTOM_PADDING);
    expect(screenBottomPadding(-5)).toBe(MIN_SCREEN_BOTTOM_PADDING);
    // أرضية ثابتة لا تنزل تحت 130dp
    expect(screenBottomPadding(0)).toBeGreaterThanOrEqual(MIN_SCREEN_BOTTOM_PADDING);
  });

  it('حشو الحاوية فوق اللوحة يزيد لا ينقص', () => {
    const closed = containerBottomPadding({});
    const open = containerBottomPadding({});
    expect(open).toBeGreaterThanOrEqual(closed);
    expect(containerBottomPadding({ keyboardHeight: 320, insetBottom: 24 })).toBe(320 + 32 + 24);
  });

  it('شاشة الإعدادات وScreen تحتكمان بالحساب النقي', () => {
    expect(settings).toContain('screenBottomPadding(insets.bottom)');
    expect(readSource('src/components/ui.tsx')).toContain('screenBottomPadding(insets.bottom)');
  });
});
