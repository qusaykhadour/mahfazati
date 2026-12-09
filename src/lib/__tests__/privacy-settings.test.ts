import { preservePrivacySettings } from '../privacy-settings';
import type { Settings } from '../types';

/**
 * اختبارات حارس الخصوصية عند الاستيراد/الاسترجاع:
 * ملف `.json` مستورد لا يجوز أن يُطفئ قفل التطبيق أو يُظهر المبالغ المخفية،
 * بينما يُسمح له بتفعيلهما — أي أن الدمج لا يتراجع أبداً.
 */

function settings(patch: Partial<Settings> = {}): Settings {
  return {
    theme: 'dark',
    baseCurrency: 'SYP',
    preferredMarket: 'parallel',
    rates: {
      SYP: {
        parallel: { buy: 1, sell: 1 },
        official: { buy: 1, sell: 1 },
      },
    },
    ...patch,
  };
}

describe('preservePrivacySettings — القفل (lockEnabled)', () => {
  it('القفل المفعّل يبقى مفعّلاً إذا كان المستورد مفعّلاً كذلك', () => {
    const out = preservePrivacySettings(
      settings({ lockEnabled: true }),
      settings({ lockEnabled: true })
    );
    expect(out.lockEnabled).toBe(true);
  });

  it('ملف مستورد فيه false لا يستطيع إطفاء قفل مفعّل على الجهاز', () => {
    const out = preservePrivacySettings(
      settings({ lockEnabled: true }),
      settings({ lockEnabled: false })
    );
    expect(out.lockEnabled).toBe(true);
  });

  it('ملف مستورد فيه false لا يستطيع إطفاء القفل حتى لو حُذف الحقل من المستورد', () => {
    const out = preservePrivacySettings(settings({ lockEnabled: true }), settings());
    expect(out.lockEnabled).toBe(true);
  });

  it('ملف مستورد فيه true يُسمح له بتفعيل القفل', () => {
    const out = preservePrivacySettings(
      settings({ lockEnabled: false }),
      settings({ lockEnabled: true })
    );
    expect(out.lockEnabled).toBe(true);
  });

  it('لا قفل على الطرفين ⇒ يبقى مطفأً', () => {
    const out = preservePrivacySettings(
      settings({ lockEnabled: false }),
      settings({ lockEnabled: false })
    );
    expect(out.lockEnabled).toBe(false);
  });
});

describe('preservePrivacySettings — إخفاء المبالغ (hideAmounts)', () => {
  it('الإخفاء المفعّل يبقى مفعّلاً إذا كان المستورد مفعّلاً كذلك', () => {
    const out = preservePrivacySettings(
      settings({ hideAmounts: true }),
      settings({ hideAmounts: true })
    );
    expect(out.hideAmounts).toBe(true);
  });

  it('ملف مستورد فيه false لا يستطيع إظهار مبالغ مخفية على الجهاز', () => {
    const out = preservePrivacySettings(
      settings({ hideAmounts: true }),
      settings({ hideAmounts: false })
    );
    expect(out.hideAmounts).toBe(true);
  });

  it('ملف مستورد فيه true يُسمح له بإخفاء المبالغ', () => {
    const out = preservePrivacySettings(
      settings({ hideAmounts: false }),
      settings({ hideAmounts: true })
    );
    expect(out.hideAmounts).toBe(true);
  });

  it('لا إخفاء على الطرفين ⇒ يبقى ظاهراً', () => {
    const out = preservePrivacySettings(
      settings({ hideAmounts: false }),
      settings({ hideAmounts: false })
    );
    expect(out.hideAmounts).toBe(false);
  });
});

describe('preservePrivacySettings — بقية الإعدادات من المستورد', () => {
  it('الثيم والعملة الأساس والسوق والأسعار تُؤخذ كلها من الملف المستورد', () => {
    const current = settings({ theme: 'dark', baseCurrency: 'SYP', preferredMarket: 'parallel' });
    const incoming = settings({
      theme: 'light',
      baseCurrency: 'USD',
      preferredMarket: 'official',
      rates: { USD: { parallel: { buy: 16000, sell: 16100 }, official: { buy: 15000, sell: 15100 } } },
      userName: 'Ali',
    });
    const out = preservePrivacySettings(current, incoming);
    expect(out.theme).toBe('light');
    expect(out.baseCurrency).toBe('USD');
    expect(out.preferredMarket).toBe('official');
    expect(out.rates.USD?.parallel.buy).toBe(16000);
    expect(out.rates.SYP).toBeUndefined();
    expect(out.userName).toBe('Ali');
  });

  it('الحقول المشتركة الأخرى لا تُلمس من الوضع الحالي', () => {
    const current = settings({ welcomed: true, userName: 'Qusay' });
    const incoming = settings({ userName: 'Omar' });
    const out = preservePrivacySettings(current, incoming);
    // welcomed ليس إعداداً خصوصية — يأتي من المستورد (وهو غائب هنا)
    expect(out.welcomed).toBeUndefined();
    expect(out.userName).toBe('Omar');
  });

  it('نقية: لا تُعدّل الكائنين المُدخلين', () => {
    const current = settings({ lockEnabled: true, hideAmounts: true });
    const incoming = settings({ lockEnabled: false, hideAmounts: false, theme: 'light' });
    const currentCopy = JSON.parse(JSON.stringify(current)) as Settings;
    const incomingCopy = JSON.parse(JSON.stringify(incoming)) as Settings;
    preservePrivacySettings(current, incoming);
    expect(current).toEqual(currentCopy);
    expect(incoming).toEqual(incomingCopy);
  });

  it('حارسان معاً في نداء واحد (قفل + إخفاء من طرفين مختلفين)', () => {
    const out = preservePrivacySettings(
      settings({ lockEnabled: true, hideAmounts: false }),
      settings({ lockEnabled: false, hideAmounts: true })
    );
    expect(out.lockEnabled).toBe(true);
    expect(out.hideAmounts).toBe(true);
  });
});

/**
 * نافذة اختيار اللغة تظهر مرة واحدة في عمر التثبيت (v3.7.1).
 * القاعدة: لا تراجع — استرجاع ملف قديم بلا الحقل لا يُعيد النافذة.
 */
describe('preservePrivacySettings — اختيار اللغة (hasChosenLanguage)', () => {
  it('اختيار الجهاز يبقى محفوظاً حتى لو جاء الملف المستورد بلا الحقل', () => {
    const out = preservePrivacySettings(
      settings({ hasChosenLanguage: true }),
      settings({ theme: 'light' })
    );
    expect(out.hasChosenLanguage).toBe(true);
  });

  it('ملف فيه الاختيار مفعّل يُقبل على تثبيت لم يختر بعد', () => {
    const out = preservePrivacySettings(
      settings({ hasChosenLanguage: false }),
      settings({ hasChosenLanguage: true })
    );
    expect(out.hasChosenLanguage).toBe(true);
  });

  it('لا يُخترع اختيار من العدم: طرفان بلا الحقل يبقيان بلا اختيار', () => {
    const out = preservePrivacySettings(settings(), settings());
    expect(out.hasChosenLanguage).toBe(false);
  });

  it('قيمة false صريحة في الملف لا تلغي اختيار الجهاز', () => {
    const out = preservePrivacySettings(
      settings({ hasChosenLanguage: true }),
      settings({ hasChosenLanguage: false })
    );
    expect(out.hasChosenLanguage).toBe(true);
  });
});
