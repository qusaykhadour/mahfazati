import { __reset } from '../../__mocks__/async-storage';
import { defaultDB } from '../storage';
import { planNotifications, localDayOf, NOTIFY_HOUR } from '../notifications';
import type { Debt, RecurringRule } from '../types';

/** الآن الثابت: ٦ كانون الأول ٢٠٢٦ الساعة ١٠:٠٠ بالتوقيت المحلي */
const NOW = new Date(2026, 11, 6, 10, 0, 0, 0);

function debt(partial: Partial<Debt>): Debt {
  return {
    id: 'd1',
    direction: 'owing',
    person: 'أبو أحمد',
    amount: 500000,
    paid: 0,
    currency: 'SYP',
    date: '2026-12-01',
    ...partial,
  };
}

function rule(partial: Partial<RecurringRule>): RecurringRule {
  return {
    id: 'r1',
    kind: 'expense',
    name: 'إيجار البيت',
    amount: 300000,
    currency: 'SYP',
    accountId: 'acc-cash',
    dayOfMonth: 1,
    lastRun: null,
    ...partial,
  };
}

beforeEach(() => __reset());

describe('planNotifications — تنبيهات محلية بلا إنترنت', () => {
  it('قاعدة فارغة تعني خطة فارغة', () => {
    expect(planNotifications(defaultDB(), NOW)).toEqual([]);
  });

  it('دين مستحق بعد يومين يُجدول في يومه ٩ صباحاً', () => {
    const db = defaultDB();
    db.debts = [debt({ dueDate: '2026-12-08' })];
    const planned = planNotifications(db, NOW);
    expect(planned).toHaveLength(1);
    expect(planned[0].key).toBe('debt:d1');
    expect(planned[0].kind).toBe('debt');
    expect(planned[0].title).toContain('أبو أحمد');
    expect(planned[0].body).toContain('2');
    const at = new Date(planned[0].at);
    expect(at.getFullYear()).toBe(2026);
    expect(at.getMonth()).toBe(11);
    expect(at.getDate()).toBe(8);
    expect(at.getHours()).toBe(NOTIFY_HOUR);
  });

  it('دين متأخر يُذكّر بعد دقيقة بدل تجاهله', () => {
    const db = defaultDB();
    db.debts = [debt({ dueDate: '2026-12-01' })];
    const planned = planNotifications(db, NOW);
    expect(planned).toHaveLength(1);
    const delta = new Date(planned[0].at).getTime() - NOW.getTime();
    expect(delta).toBeGreaterThan(0);
    expect(delta).toBeLessThanOrEqual(5 * 60 * 1000);
  });

  it('دين بلا تاريخ استحقاق أو مسدَّد بالكامل لا يُنبَّه عليه', () => {
    const db = defaultDB();
    db.debts = [debt({ id: 'no-date' }), debt({ id: 'paid', dueDate: '2026-12-08', amount: 100, paid: 100 })];
    expect(planNotifications(db, NOW)).toEqual([]);
  });

  it('دين خارج نافذة الأيام لا يُنبَّه عليه', () => {
    const db = defaultDB();
    db.debts = [debt({ dueDate: '2027-03-01' })];
    expect(planNotifications(db, NOW, 7)).toEqual([]);
  });

  it('قاعدة متكررة حان يومها ولم تُنفَّذ تدخل الخطة', () => {
    const db = defaultDB();
    db.recurring = [rule({})];
    const planned = planNotifications(db, NOW);
    expect(planned).toHaveLength(1);
    expect(planned[0].key).toBe('recurring:r1');
    expect(planned[0].title).toContain('إيجار البيت');
  });

  it('قاعدة نُفّذت هذا الشهر لا تدخل الخطة', () => {
    const db = defaultDB();
    db.recurring = [rule({ lastRun: '2026-12-02' })];
    expect(planNotifications(db, NOW)).toEqual([]);
  });

  it('الخطة مرتّبة تصاعدياً بموعد الإطلاق', () => {
    const db = defaultDB();
    db.debts = [debt({ id: 'late', dueDate: '2026-12-12' }), debt({ id: 'soon', dueDate: '2026-12-07' })];
    db.recurring = [rule({})];
    const planned = planNotifications(db, NOW);
    expect(planned.map((item) => item.at)).toEqual([...planned.map((item) => item.at)].sort());
    expect(planned.at(-1)?.key).toBe('debt:late');
  });

  it('وضع إخفاء المبالغ يخفي الأرقام في نص التنبيه', () => {
    const db = defaultDB();
    db.settings.hideAmounts = true;
    db.debts = [debt({ dueDate: '2026-12-08' })];
    const planned = planNotifications(db, NOW);
    expect(planned[0].body).toContain('••••');
  });

  it('localDayOf يرفض التواريخ المستحيلة ويقبل الصحيحة', () => {
    expect(localDayOf('2026-02-30')).toBeNull();
    expect(localDayOf('nonsense')).toBeNull();
    expect(localDayOf('2026-12-08')?.getDate()).toBe(8);
  });
});
