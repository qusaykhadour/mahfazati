import { isUntouchedDefault, localizeDefaultName } from '../default-names';

/**
 * v3.7.2 — عقد «ترجمة البيانات الافتراضية وقت العرض».
 *
 * المشكلة: الأسماء الافتراضية (الحسابات والتصنيفات) كانت تُحفظ نصاً عربياً في
 * المخزون، فتبقى عربية بعد التبديل إلى الإنجليزية. الحل: الأسماء تُترجم **وقت
 * العرض** بالاعتماد على معرّف ثابت (`acc-cash`, `cat-food`, …) لا على النصّ،
 * فلا تُكتب نسخة إنجليزية في القاعدة ولا يُفقد الاسم العربي الأصلي.
 *
 * شرط الأمان الحاسم: أي اسم عدّله المستخدم (`محفظتي الجيب`) لا يُترجم أبداً —
 * حتى لو حمل نفس معرّف الافتراضي. ولهذا يفحص `isUntouchedDefault` أن النصّ ما
 * زال مطابقاً لأحد الافتراضيَّين (العربي أو الإنجليزي) قبل الترجمة.
 */

describe('localizeDefaultName — الترجمة بالمعرّف لا بالنصّ', () => {
  it('يحوّل الافتراضي إلى الإنجليزية عند اختيار en', () => {
    expect(localizeDefaultName('acc-cash', 'نقداً', 'en')).toBe('Cash');
    expect(localizeDefaultName('acc-cash-usd', 'نقداً دولار', 'en')).toBe('Cash USD');
    expect(localizeDefaultName('cat-food', 'طعام', 'en')).toBe('Food');
  });

  it('العربية تُعيد الاسم العربي كما هو', () => {
    expect(localizeDefaultName('acc-cash', 'نقداً', 'ar')).toBe('نقداً');
    expect(localizeDefaultName('cat-food', 'طعام', 'ar')).toBe('طعام');
  });

  it('اسم عدّله المستخدم لا يُترجم إطلاقاً', () => {
    expect(localizeDefaultName('acc-cash', 'محفظتي الجيب', 'en')).toBe('محفظتي الجيب');
    expect(localizeDefaultName('cat-food', 'مطاعم', 'en')).toBe('مطاعم');
  });

  it('معرّف غير معروف أو غائب: يُعاد الاسم كما هو (لا ترجمة عشوائية)', () => {
    expect(localizeDefaultName('acc-unknown', 'نقداً', 'en')).toBe('نقداً');
    expect(localizeDefaultName('', 'محفظتي الجيب', 'en')).toBe('محفظتي الجيب');
  });
});

describe('isUntouchedDefault — قرار «هل ما زال افتراضياً؟»', () => {
  it('النصّ العربي الافتراضي أو الإنجليزي المقابل = افتراضي لم يُلمس', () => {
    expect(isUntouchedDefault('cat-food', 'طعام')).toBe(true);
    expect(isUntouchedDefault('cat-food', 'Food')).toBe(true);
    expect(isUntouchedDefault('acc-cash', 'نقداً')).toBe(true);
    expect(isUntouchedDefault('acc-cash', 'Cash')).toBe(true);
  });

  it('اسم مختلف = عدّله المستخدم', () => {
    expect(isUntouchedDefault('cat-food', 'مطاعم')).toBe(false);
    expect(isUntouchedDefault('acc-cash', 'محفظتي الجيب')).toBe(false);
  });

  it('معرّف غير معروف أو اسم فارغ لا يُعدّ افتراضياً', () => {
    expect(isUntouchedDefault('cat-unknown', 'طعام')).toBe(false);
    expect(isUntouchedDefault('cat-food', '')).toBe(false);
  });
});
