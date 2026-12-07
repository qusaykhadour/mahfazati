import {
  __resetTraceForTests,
  formatTraceTime,
  getTrace,
  subscribeTrace,
  trace,
} from '../lock-trace';

/**
 * اختبارات سجل التشخيص المرئي (صندوق آخر ٦ أحداث في شاشة القفل):
 * لا يُكتب على القرص، لا يُرسل لأي جهة، ويُصفَّر مع إعادة تشغيل العملية.
 */
describe('lock-trace — سجل التشخيص', () => {
  beforeEach(() => {
    __resetTraceForTests();
  });

  it('يسجّل الأحداث ويُعيد آخر ستة فقط افتراضياً', () => {
    expect(getTrace()).toEqual([]);
    trace('BOOT', 1000);
    trace('AUTH_START', 1100);
    expect(getTrace()).toHaveLength(2);
    expect(getTrace()[0]).toEqual({ at: 1000, label: 'BOOT' });
    expect(getTrace()[1].label).toBe('AUTH_START');

    for (let i = 0; i < 10; i++) trace(`EVENT_${i}`, 2000 + i);
    expect(getTrace()).toHaveLength(6);
    const last = getTrace(6);
    expect(last[last.length - 1].label).toBe('EVENT_9');
    expect(getTrace(100)).toHaveLength(12); // سقف الحلقة الداخلية
  });

  it('يحدّث المشتركين، وإلغاء الاشتراك يوقف التحديث', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeTrace(listener);
    trace('BOOT', 1000);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    trace('AUTH_OK', 2000);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('formatTraceTime يعيد ساعة:دقيقة:ثانية.ملي', () => {
    const at = new Date(2026, 11, 7, 9, 5, 3, 42).getTime();
    expect(formatTraceTime(at)).toMatch(/^\d{2}:\d{2}:\d{2}\.\d{3}$/);
    expect(formatTraceTime(NaN)).toBe('--:--:--');
  });

  it('لا يرمي أبداً حتى مع مدخلات غريبة', () => {
    expect(() => trace('')).not.toThrow();
    expect(getTrace(0)).toEqual([]);
    expect(getTrace(-3)).toEqual([]);
  });
});
