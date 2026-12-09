import { resolveRow, resolveAlign } from '../direction';
import { TAB_ITEMS } from '../tabs';
import ar from '../i18n/ar.json';
import en from '../i18n/en.json';

/**
 * اختبارات اتجاه الواجهة — العقد النهائي في v3.7.2.
 *
 * تاريخ المشكلة: كان `resolveRow` يعوّض عن انعكاس Yoga حسب لغة *النظام*، وبعد أن
 * صار الجذر يفرض `direction: 'ltr'` دائماً لم يبقَ انعكاس من Yoga ليعوّضه، فصار
 * التعويض نفسه هو سبب **الانعكاس المزدوج**.
 *
 * العقد اليوم: `resolveRow` يتجاهل اتجاه النظام كلياً ويُعيد `row-reverse` للعربية
 * و`row` للإنجليزية — أي أن الصفّ المرئي يتبع لغة التطبيق وحدها، بلا أي اعتماد على
 * لغة الهاتف ولا على `I18nManager`.
 */

/** الصفّ المرئي: الجذر LTR دائماً، فـ`row-reverse` هي وحدها التي تعني «من اليمين» */
function visualIsRTL(value: 'row' | 'row-reverse'): boolean {
  return value === 'row-reverse';
}

describe('resolveRow — الاتجاه تابع للغة التطبيق ولا يتأثر بلغة النظام', () => {
  it('العربية ⇒ row-reverse في كل الحالات (نظام عربي أو إنجليزي)', () => {
    expect(resolveRow(true, true)).toBe('row-reverse');
    expect(resolveRow(true, false)).toBe('row-reverse');
  });

  it('الإنجليزية ⇒ row في كل الحالات (نظام عربي أو إنجليزي)', () => {
    expect(resolveRow(false, false)).toBe('row');
    expect(resolveRow(false, true)).toBe('row');
  });

  it('النتيجة المرئية في الحالات الأربع كلها مطابقة للغة المختارة (بلا انعكاس مزدوج)', () => {
    for (const isRTL of [true, false]) {
      for (const native of [true, false]) {
        expect(visualIsRTL(resolveRow(isRTL, native))).toBe(isRTL);
      }
    }
  });

  it('اتجاه النظام لا يغيّر النتيجة إطلاقاً (nativeRTL مُهمَل بقصد)', () => {
    expect(resolveRow(true, false)).toBe(resolveRow(true, true));
    expect(resolveRow(false, false)).toBe(resolveRow(false, true));
  });
});

describe('resolveAlign — محاذاة النص', () => {
  it('العربية تُحاذي لليمين والإنجليزية لليسار', () => {
    expect(resolveAlign(true)).toBe('right');
    expect(resolveAlign(false)).toBe('left');
  });
});

describe('شريط التبويبات السفلي', () => {
  it('خمس تبويبات فقط — «الإعدادات» ليست منها', () => {
    expect(TAB_ITEMS).toHaveLength(5);
    expect(TAB_ITEMS.some((item) => item.route === '/settings')).toBe(false);
  });

  it('«الرئيسية» أول تبويب — تظهر أقصى اليمين في العربية', () => {
    expect(TAB_ITEMS[0].route).toBe('/');
    expect(TAB_ITEMS[0].key).toBe('tab.home');
  });

  it('لا مسارات ولا مفاتيح مكرّرة', () => {
    const routes = TAB_ITEMS.map((item) => item.route);
    const keys = TAB_ITEMS.map((item) => item.key);
    expect(new Set(routes).size).toBe(routes.length);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('كل تبويب له ترجمة فعلية في اللغتين', () => {
    const arCatalog = ar as Record<string, string>;
    const enCatalog = en as Record<string, string>;
    for (const item of TAB_ITEMS) {
      expect(typeof arCatalog[item.key]).toBe('string');
      expect(typeof enCatalog[item.key]).toBe('string');
      expect(arCatalog[item.key].trim().length).toBeGreaterThan(0);
      expect(enCatalog[item.key].trim().length).toBeGreaterThan(0);
    }
  });
});
