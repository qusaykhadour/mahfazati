/**
 * اختبار تذكيرات الديون المحلية (١٠٠٪ على الجهاز):
 * - حالة الاستحقاق وموعد ٩:٠٠ صباحاً (منطق نقي).
 * - الإلغاء الآمن ومزامنة النظام مع الإذن المرفوض.
 * - «لا ترمي أبداً» عند فشل واجهة الإشعارات كلها.
 *
 * وحدة expo-notifications مُستعارة هنا محلياً (jest.mock) — لا تلمس الاختبارات الأخرى.
 */
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: {
    CALENDAR: 'calendar',
    DAILY: 'daily',
    WEEKLY: 'weekly',
    MONTHLY: 'monthly',
    YEARLY: 'yearly',
    DATE: 'date',
    TIME_INTERVAL: 'timeInterval',
  },
  AndroidImportance: { UNKNOWN: 0, UNSPECIFIED: 1, NONE: 2, MIN: 3, LOW: 4, DEFAULT: 5, HIGH: 6, MAX: 7 },
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationChannelAsync: jest.fn(async () => null),
  scheduleNotificationAsync: jest.fn(async (request: { identifier?: string }) => request.identifier ?? 'auto-id'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
}));

import * as Notifications from 'expo-notifications';
import type { Debt } from '../types';
import { setTranslateLocale } from '../i18n/translate';
import * as notificationPlan from '../notifications';
import { notificationSignature, planNotifications, refreshNotifications, syncPlannedNotifications } from '../notifications';
import { defaultDB } from '../storage';
import {
  REMINDER_CHANNEL,
  REMINDER_PREFIX,
  cancelDebtReminder,
  debtDueStatus,
  reminderDateFor,
  reminderIdOf,
  scheduleDebtReminder,
  syncDebtReminders,
} from '../debt-reminders';

/** الآن الثابت لاختبارات الحالة: ٨ كانون الأول ٢٠٢٦ الساعة ١٢:٠٠ بالتوقيت المحلي */
const NOW = new Date(2026, 11, 8, 12, 0, 0, 0);

/** تاريخ استحقاق قادم دائماً (بعد ١٠ أيام من اليوم) — يمنع اختباراً يعتمد على تاريخ التشغيل */
function isoDaysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}
const FUTURE = isoDaysFromNow(10);

const getPermissions = jest.mocked(Notifications.getPermissionsAsync);
const requestPermissions = jest.mocked(Notifications.requestPermissionsAsync);
const schedule = jest.mocked(Notifications.scheduleNotificationAsync);
const cancelScheduled = jest.mocked(Notifications.cancelScheduledNotificationAsync);
const listScheduled = jest.mocked(Notifications.getAllScheduledNotificationsAsync);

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

/** دين بمعرّف تذكير مخزّن (الحقل اختياري في `Debt`) */
function debtWithReminder(partial: Partial<Debt>, reminderId: string | null): Debt {
  return { ...debt(partial), reminderId: reminderId ?? undefined };
}

beforeEach(() => {
  jest.clearAllMocks();
  getPermissions.mockResolvedValue({ granted: true } as never);
  requestPermissions.mockResolvedValue({ granted: true } as never);
  listScheduled.mockResolvedValue([]);
  schedule.mockImplementation(async (request: { identifier?: string }) => request.identifier ?? 'auto-id');
  cancelScheduled.mockResolvedValue(undefined);
});

describe('debtDueStatus — حدود الأيام', () => {
  it('بلا تاريخ استحقاق (أو تاريخ غير صالح) الحالة none', () => {
    expect(debtDueStatus(debt({}), NOW)).toBe('none');
    expect(debtDueStatus(debt({ dueDate: null }), NOW)).toBe('none');
    expect(debtDueStatus(debt({ dueDate: '2026-02-30' }), NOW)).toBe('none');
  });

  it('أمس متأخر، اليوم هو اليوم، غداً قادم', () => {
    expect(debtDueStatus(debt({ dueDate: '2026-12-07' }), NOW)).toBe('late');
    expect(debtDueStatus(debt({ dueDate: '2026-12-08' }), NOW)).toBe('today');
    expect(debtDueStatus(debt({ dueDate: '2026-12-09' }), NOW)).toBe('upcoming');
  });

  it('الوقت داخل اليوم لا يغيّر الحالة (منتصف الليل، الظهر، آخر دقيقة)', () => {
    const dueToday = debt({ dueDate: '2026-12-08' });
    expect(debtDueStatus(dueToday, new Date(2026, 11, 8, 0, 0, 0))).toBe('today');
    expect(debtDueStatus(dueToday, new Date(2026, 11, 8, 12, 0, 0))).toBe('today');
    expect(debtDueStatus(dueToday, new Date(2026, 11, 8, 23, 59, 59))).toBe('today');

    const dueTomorrow = debt({ dueDate: '2026-12-09' });
    expect(debtDueStatus(dueTomorrow, new Date(2026, 11, 8, 23, 59, 59))).toBe('upcoming');
    expect(debtDueStatus(dueTomorrow, new Date(2026, 11, 9, 0, 0, 0))).toBe('today');
  });
});

describe('reminderDateFor — ٩:٠٠ صباحاً محلياً', () => {
  it('يعيد يوم الاستحقاق نفسه الساعة ٩ صباحاً', () => {
    const at = reminderDateFor(debt({ dueDate: '2026-12-15' }));
    expect(at).not.toBeNull();
    expect(at?.getFullYear()).toBe(2026);
    expect(at?.getMonth()).toBe(11);
    expect(at?.getDate()).toBe(15);
    expect(at?.getHours()).toBe(9);
    expect(at?.getMinutes()).toBe(0);
    expect(at?.getSeconds()).toBe(0);
  });

  it('يعيد null بلا تاريخ أو بتاريخ مستحيل', () => {
    expect(reminderDateFor(debt({}))).toBeNull();
    expect(reminderDateFor(debt({ dueDate: null }))).toBeNull();
    expect(reminderDateFor(debt({ dueDate: 'غير تاريخ' }))).toBeNull();
    expect(reminderDateFor(debt({ dueDate: '2026-02-30' }))).toBeNull();
  });
});

describe('cancelDebtReminder — لا يرمي', () => {
  it('معرّف فارغ أو غائب = لا استدعاء للنظام', async () => {
    await expect(cancelDebtReminder()).resolves.toBeUndefined();
    await expect(cancelDebtReminder(null)).resolves.toBeUndefined();
    await expect(cancelDebtReminder('   ')).resolves.toBeUndefined();
    expect(cancelScheduled).not.toHaveBeenCalled();
  });

  it('معرّف صالح يُلغي مرة واحدة', async () => {
    await cancelDebtReminder('debt-reminder:d1');
    expect(cancelScheduled).toHaveBeenCalledTimes(1);
    expect(cancelScheduled).toHaveBeenCalledWith('debt-reminder:d1');
  });

  it('رفض واجهة الإلغاء يُبتلع بهدوء', async () => {
    cancelScheduled.mockRejectedValueOnce(new Error('native-cancel-failed'));
    await expect(cancelDebtReminder('debt-reminder:d1')).resolves.toBeUndefined();
  });
});

describe('scheduleDebtReminder — شكل التذكير المحلي', () => {
  it('يجدول تذكيراً واحداً بمعرّف مشتق وقناة الديون ونص عربي', async () => {
    const identifier = await scheduleDebtReminder(debt({ dueDate: FUTURE }), 'أبو أحمد: 500,000');
    expect(identifier).toBe(`${REMINDER_PREFIX}d1`);
    expect(schedule).toHaveBeenCalledTimes(1);

    const request = schedule.mock.calls[0][0] as {
      identifier?: string;
      content: { title?: string; body?: string };
      trigger: { type?: string; date?: Date; channelId?: string };
    };
    expect(request.identifier).toBe(`${REMINDER_PREFIX}d1`);
    expect(request.content.title).toBe('تذكير بدين');
    expect(request.content.body).toContain('أبو أحمد');
    expect(request.content.body).toContain('500,000');
    expect(request.trigger.type).toBe('date');
    expect(request.trigger.channelId).toBe(REMINDER_CHANNEL);
    expect(request.trigger.date).toBeInstanceOf(Date);
    expect((request.trigger.date as Date).getHours()).toBe(9);
  });

  it('نص افتراضي بلا وسيط: الشخص والمتبقي داخل الجسم', async () => {
    await scheduleDebtReminder(debt({ dueDate: FUTURE }));
    const request = schedule.mock.calls[0][0] as { content: { body?: string } };
    expect(request.content.body).toContain('أبو أحمد');
    expect(request.content.body).toContain('500,000');
  });

  it('لا يجدول لدين مسدَّد أو بلا تاريخ استحقاق', async () => {
    await expect(scheduleDebtReminder(debt({ dueDate: FUTURE, paid: 500000 }))).resolves.toBeNull();
    await expect(scheduleDebtReminder(debt({}))).resolves.toBeNull();
    expect(schedule).not.toHaveBeenCalled();
  });

  it('فشل الجدولة في النظام يعيد null بلا استثناء', async () => {
    schedule.mockRejectedValueOnce(new Error('scheduler-unavailable'));
    await expect(scheduleDebtReminder(debt({ dueDate: FUTURE }))).resolves.toBeNull();
  });
});

describe('syncDebtReminders — إلغاء المسدَّد وتخطي الجدولة بلا إذن', () => {
  it('يلغي تذكير الدين المسدَّد ولا يجدول شيئاً عند رفض الإذن', async () => {
    getPermissions.mockResolvedValue({ granted: false } as never);
    const settled = debtWithReminder({ id: 'settled', amount: 100000, paid: 100000 }, 'debt-reminder:settled');
    const open = debt({ id: 'open', dueDate: FUTURE });

    const result = await syncDebtReminders([settled, open]);

    expect(cancelScheduled).toHaveBeenCalledWith('debt-reminder:settled');
    expect(schedule).not.toHaveBeenCalled();
    expect(result).toEqual({ scheduled: 0, cancelled: 1 });
    // المزامنة لا تطلب الإذن أبداً — الطلب لحظة ضغط الزر فقط
    expect(requestPermissions).not.toHaveBeenCalled();
  });

  it('يكنس تذكيراً يتيماً بقيت له جدولة لدين محذوف', async () => {
    getPermissions.mockResolvedValue({ granted: false } as never);
    listScheduled.mockResolvedValue([
      { identifier: 'debt-reminder:ghost', content: {}, trigger: { type: 'date', date: new Date(2026, 11, 20, 9) } },
    ] as never);

    const result = await syncDebtReminders([debt({ id: 'alive', dueDate: FUTURE })]);

    expect(cancelScheduled).toHaveBeenCalledWith('debt-reminder:ghost');
    expect(result.cancelled).toBe(1);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('يجدول الناقص فقط عندما يكون الإذن ممنوحاً', async () => {
    const result = await syncDebtReminders([debt({ id: 'open', dueDate: FUTURE })]);

    expect(schedule).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ scheduled: 1, cancelled: 0 });
    expect(getPermissions).toHaveBeenCalled();
  });

  it('لا يعيد جدولة تذكير موجود بالفعل بنفس الموعد', async () => {
    const at = reminderDateFor(debt({ dueDate: FUTURE })) as Date;
    listScheduled.mockResolvedValue([
      { identifier: 'debt-reminder:open', content: {}, trigger: { type: 'date', date: at } },
    ] as never);

    const result = await syncDebtReminders([
      debtWithReminder({ id: 'open', dueDate: FUTURE }, 'debt-reminder:open'),
    ]);

    expect(schedule).not.toHaveBeenCalled();
    expect(result).toEqual({ scheduled: 0, cancelled: 0 });
  });

  it('يعيد الجدولة إذا تغيّر تاريخ الاستحقاق (موعد مخزّن قديم)', async () => {
    listScheduled.mockResolvedValue([
      { identifier: 'debt-reminder:open', content: {}, trigger: { type: 'date', date: new Date(2020, 0, 1, 9) } },
    ] as never);

    const result = await syncDebtReminders([
      debtWithReminder({ id: 'open', dueDate: FUTURE }, 'debt-reminder:open'),
    ]);

    expect(cancelScheduled).toHaveBeenCalledWith('debt-reminder:open');
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ scheduled: 1, cancelled: 1 });
  });
});

describe('فشل واجهة الإشعارات كاملاً — لا استثناء أبداً', () => {
  it('كل نداءات النظام مرفوضة: المزامنة تعيد أعداداً بلا رمي', async () => {
    const failure = new Error('notifications-unavailable');
    getPermissions.mockRejectedValue(failure);
    requestPermissions.mockRejectedValue(failure);
    schedule.mockRejectedValue(failure);
    cancelScheduled.mockRejectedValue(failure);
    listScheduled.mockRejectedValue(failure);

    const settled = debtWithReminder({ id: 'settled', amount: 100000, paid: 100000 }, 'debt-reminder:settled');
    const open = debt({ id: 'open', dueDate: FUTURE });

    await expect(syncDebtReminders([settled, open])).resolves.toEqual({ scheduled: 0, cancelled: 1 });
    await expect(scheduleDebtReminder(open)).resolves.toBeNull();
    await expect(cancelDebtReminder('debt-reminder:settled')).resolves.toBeUndefined();
  });

  it('مدخلات تالفة (غير مصفوفة أو بلا معرّف) لا تكسر المزامنة', async () => {
    await expect(syncDebtReminders(null as unknown as Debt[])).resolves.toEqual({ scheduled: 0, cancelled: 0 });
    await expect(syncDebtReminders([{ id: '' } as Debt])).resolves.toEqual({ scheduled: 0, cancelled: 0 });
  });
});

describe('reminderIdOf — قراءة آمنة لحقل reminderId', () => {
  it('يقرأ ويمسح معرّف التذكير بلا كسر الأنواع', () => {
    expect(reminderIdOf(debtWithReminder({}, 'debt-reminder:x'))).toBe('debt-reminder:x');
    expect(reminderIdOf(debtWithReminder({}, '   '))).toBeNull();
    expect(reminderIdOf(debt({}))).toBeNull();
  });
});

describe('debt notification privacy', () => {
  const queue = new Map<string, Parameters<typeof Notifications.scheduleNotificationAsync>[0]>();
  const near = debt({ dueDate: '2026-12-10', paid: 12345, person: 'Test 487,655' });
  const far = debt({ ...near, id: 'far', dueDate: '2027-01-20' });

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    queue.clear();
    schedule.mockImplementation(async request => {
      const key = request.identifier!;
      queue.set(key, request);
      return key;
    });
    cancelScheduled.mockImplementation(async key => { queue.delete(key); });
    jest.mocked(Notifications.cancelAllScheduledNotificationsAsync).mockImplementation(async () => { queue.clear(); });
    listScheduled.mockImplementation(async () => [...queue.values()] as never);
  });

  afterEach(() => {
    setTranslateLocale('ar');
    jest.useRealTimers();
  });

  function expectHidden(content: unknown, title: string) {
    expect(content).toMatchObject({ title, body: expect.stringContaining('•••••') });
    expect(JSON.stringify(content)).not.toMatch(/487,?655|500,?000|12,?345|Test/);
  }

  it.each(['ar', 'en'] as const)('masks upcoming and overdue content in %s', async locale => {
    setTranslateLocale(locale);
    const title = locale === 'ar' ? 'تذكير بدين' : 'Debt reminder';
    const db = defaultDB();
    db.settings.hideAmounts = true;
    db.debts = [near, debt({ ...near, id: 'late', dueDate: '2026-12-07' })];
    const planned = planNotifications(db, NOW);
    expect(planned).toHaveLength(2);
    for (const item of planned) expectHidden(item, title);
  });

  it.each(['ar', 'en'] as const)('does not expose a recurring rule name while amounts are hidden in %s', async locale => {
    setTranslateLocale(locale);
    const db = defaultDB();
    db.settings.hideAmounts = true;
    db.recurring = [{
      id: 'recurring-secret', kind: 'expense', name: 'إيجار 487,655', amount: 487655,
      currency: 'SYP', accountId: 'acc-cash', dayOfMonth: 1, lastRun: null,
    }];

    const [planned] = planNotifications(db, NOW);
    expect(planned).toBeDefined();
    expect(planned?.title).not.toContain('إيجار 487,655');
    expect(JSON.stringify(planned)).not.toMatch(/487,655|487655|إيجار/);
    expect(planned?.title).toContain('•••••');
    await refreshNotifications(db, NOW);
    expect(queue.get(planned.key)?.content).toMatchObject({ title: planned.title, body: planned.body });
  });

  it('masks an already pending recurring rule without moving its trigger or replaying a delivered rule', async () => {
    const db = defaultDB();
    db.settings.hideAmounts = false;
    db.recurring = [{
      id: 'rent', kind: 'expense', name: 'Rent 487,655', amount: 487655,
      currency: 'SYP', accountId: 'acc-cash', dayOfMonth: 1,
    }];
    await refreshNotifications(db, NOW);
    const original = queue.get('recurring:rent')!;
    expect(original.content.title).toContain('Rent 487,655');
    db.settings.hideAmounts = true;
    await refreshNotifications(db, new Date(NOW.getTime() + 30000), true);
    const masked = queue.get('recurring:rent')!;
    expect(masked.trigger).toEqual(original.trigger);
    expect(masked.content.title).toContain('•••••');
    expect(JSON.stringify(masked.content)).not.toMatch(/Rent|487,?655/);
    queue.clear();
    db.settings.hideAmounts = false;
    await refreshNotifications(db, new Date(NOW.getTime() + 90000), true);
    expect(queue.size).toBe(0);
  });

  it('revokes a known exposed rule if its grace minute crosses into a month when it is not due', async () => {
    const db = defaultDB();
    db.settings.hideAmounts = false;
    db.recurring = [{
      id: 'rent', kind: 'expense', name: 'Rent 487,655', amount: 487655,
      currency: 'SYP', accountId: 'acc-cash', dayOfMonth: 31,
    }];
    await refreshNotifications(db, new Date(2026, 11, 31, 23, 59, 30));
    expect(queue.get('recurring:rent')?.content.title).toContain('Rent 487,655');
    db.settings.hideAmounts = true;
    await refreshNotifications(db, new Date(2027, 0, 1), 'privacy');
    expect(queue.has('recurring:rent')).toBe(false);
  });

  it.each(['denied', 'unreadable'])('revokes exposed recurring content when the queue is %s', async failure => {
    const db = defaultDB();
    db.recurring = [{
      id: 'rent', kind: 'expense', name: 'Rent 487,655', amount: 487655,
      currency: 'SYP', accountId: 'acc-cash', dayOfMonth: 1,
    }];
    await refreshNotifications(db, NOW);
    expect(queue.has('recurring:rent')).toBe(true);
    db.settings.hideAmounts = true;
    if (failure === 'unreadable') listScheduled.mockRejectedValueOnce(new Error('unavailable'));
    else getPermissions.mockResolvedValue({ granted: false } as never);
    await refreshNotifications(db, NOW, true);
    expect(queue.size).toBe(0);
    expect(requestPermissions).not.toHaveBeenCalled();
  });

  it.each(['ar', 'en'] as const)('ignores a raw custom label and masks the automatic fallback in %s', async locale => {
    setTranslateLocale(locale);
    const title = locale === 'ar' ? 'تذكير بدين' : 'Debt reminder';
    await scheduleDebtReminder(near, 'Test: 487,655', true);
    expectHidden(queue.get('debt-reminder:d1')?.content, title);
    await syncDebtReminders([near, far], true);
    expect(queue.size).toBe(2);
    for (const request of queue.values()) expectHidden(request.content, title);
  });

  it('invalidates the signature on both privacy transitions, not on an unchanged setting', () => {
    const db = defaultDB();
    db.debts = [near];
    db.settings.hideAmounts = false;
    const visible = notificationSignature(db);
    db.settings.hideAmounts = true;
    const hidden = notificationSignature(db);
    expect(hidden).not.toBe(visible);
    expect(notificationSignature(db)).toBe(hidden);
    db.settings.hideAmounts = false;
    expect(notificationSignature(db)).toBe(visible);
  });

  it('replaces a legacy same-time reminder, even without a saved id, only when privacy changes', async () => {
    const key = `${REMINDER_PREFIX}${far.id}`;
    await scheduleDebtReminder(far, 'Test: 487,655');
    const original = queue.get(key)!.trigger;
    await syncDebtReminders([far], true);
    expectHidden(queue.get(key)?.content, 'تذكير بدين');
    expect(cancelScheduled).toHaveBeenCalledWith(key);
    await syncDebtReminders([far], true);
    expect(schedule).toHaveBeenCalledTimes(2);
    await syncDebtReminders([{ ...far, reminderId: key }], false);
    expect(queue.get(key)?.content.body).toContain('487,655');
    expect(queue.get(key)?.trigger).toEqual(original);
    expect(queue.size).toBe(1);
  });

  it('refreshes both schedulers without duplicating a debt or dropping a distant reminder', async () => {
    const db = defaultDB();
    db.debts = [near, far];
    db.settings.hideAmounts = false;
    await refreshNotifications(db, NOW);
    await syncDebtReminders(db.debts, false);
    expect(queue.size).toBe(2);
    const triggers = [...queue.values()].map(r => r.trigger);
    for (const hide of [true, false]) {
      db.settings.hideAmounts = hide;
      await refreshNotifications(db, NOW);
      expect(queue.size).toBe(2);
      expect([...queue.values()].map(r => r.trigger)).toEqual(expect.arrayContaining(triggers));
      for (const request of queue.values()) {
        if (hide) expectHidden(request.content, 'تذكير بدين');
        else expect(request.content.body).toContain('487,655');
      }
    }
  });

  it('does not postpone a pending overdue reminder when masking it', async () => {
    const db = defaultDB();
    db.debts = [debt({ ...near, dueDate: '2026-12-07' })];
    await syncPlannedNotifications(planNotifications(db, NOW));
    db.settings.hideAmounts = true;
    await refreshNotifications(db, new Date(NOW.getTime() + 30000), true);
    expect(queue.get('debt:d1')?.trigger).toMatchObject({ date: new Date(NOW.getTime() + 60000) });
    expectHidden(queue.get('debt:d1')?.content, 'تذكير بدين');
  });

  it('a privacy-only refresh leaves unrelated recurring notifications and delivered debts alone', async () => {
    const db = defaultDB();
    db.debts = [near, debt({ ...near, id: 'delivered', dueDate: '2026-12-07' })];
    await syncPlannedNotifications(planNotifications(db, NOW));
    expect(queue.delete('debt:delivered')).toBe(true);
    const recurring = { identifier: 'recurring:rent', content: { title: 'Rent' }, trigger: null };
    queue.set(recurring.identifier, recurring);
    db.settings.hideAmounts = true;
    await refreshNotifications(db, NOW, true);
    expectHidden(queue.get('debt:d1')?.content, 'تذكير بدين');
    expect(queue.get(recurring.identifier)).toBe(recurring);
    expect(queue.has('debt:delivered')).toBe(false);
    expect(requestPermissions).not.toHaveBeenCalled();
  });

  it('does not re-schedule an overdue debt whose reminder was already delivered before startup', async () => {
    const db = defaultDB();
    db.debts = [debt({ id: 'delivered', dueDate: '2026-12-07', reminderId: 'debt-reminder:delivered' })];

    await refreshNotifications(db, NOW);

    expect(schedule).not.toHaveBeenCalled();
    expect(queue.size).toBe(0);
  });

  it.each([false, true])('startup skips elapsed automatic debts without a stored id and keeps future debts (hide=%s)', async hide => {
    const db = defaultDB();
    db.settings.hideAmounts = hide;
    db.debts = [near, debt({ id: 'late', dueDate: '2026-12-07' }), debt({ id: 'today', dueDate: '2026-12-08' })];
    await refreshNotifications(db, NOW, 'startup');
    expect([...queue.keys()]).toEqual(['debt:d1']);
    expect(queue.get('debt:d1')?.trigger).toMatchObject({ date: reminderDateFor(near) });
    await syncDebtReminders(db.debts, hide);
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('adding a debt never re-arms a delivered automatic reminder without a stored id', async () => {
    const db = defaultDB();
    db.debts = [debt({ id: 'late', dueDate: '2026-12-07' })];
    jest.setSystemTime(new Date(2026, 11, 7, 8));
    await refreshNotifications(db, new Date(), 'startup');
    jest.setSystemTime(NOW);
    expect(queue.delete('debt:late')).toBe(true);

    db.debts.push(near);
    await syncDebtReminders(db.debts);
    expect([...queue.keys()]).toEqual(['debt-reminder:d1']);
    await refreshNotifications(db, NOW, 'full');
    expect([...queue.keys()]).toEqual(['debt-reminder:d1']);
    expect(queue.get('debt-reminder:d1')?.trigger).toMatchObject({ date: reminderDateFor(near) });
  });

  it('does not create a grace minute if the due time passes during screen sync', async () => {
    jest.setSystemTime(new Date(2026, 11, 8, 8, 59, 59));
    getPermissions.mockImplementationOnce(async () => {
      jest.setSystemTime(NOW);
      return { granted: true } as never;
    });
    await syncDebtReminders([debt({ dueDate: '2026-12-08' })]);
    expect(schedule).not.toHaveBeenCalled();
  });

  it.each([false, true])('syncDebtReminders drops a replacement 100 ms past its deadline (hide=%s)', async hide => {
    const deadline = reminderDateFor(near)!.getTime();
    jest.setSystemTime(deadline - 100);
    const key = await scheduleDebtReminder(near, undefined, !hide);
    schedule.mockClear();
    cancelScheduled.mockClear();

    // Cross the deadline after permission and channel setup, while preparing the replacement.
    const format = notificationPlan.reminderText;
    const formatter = jest.spyOn(notificationPlan, 'reminderText').mockImplementationOnce((...args) => {
      const text = format(...args);
      jest.setSystemTime(deadline + 100);
      return text;
    });
    try {
      const result = await syncDebtReminders([near], hide);
      expect(Date.now()).toBe(deadline + 100);
      expect(cancelScheduled).toHaveBeenCalledWith(key);
      expect(schedule).not.toHaveBeenCalled();
      expect(result).toEqual({ scheduled: 0, cancelled: 1 });
      expect(queue.size).toBe(0);
    } finally {
      formatter.mockRestore();
    }
  });

  it.each([false, true])('cancels an unchanged reminder that expires by 1 ms during queue lookup (hide=%s)', async hide => {
    const deadline = reminderDateFor(near)!.getTime();
    jest.setSystemTime(deadline - 1);
    const key = await scheduleDebtReminder(near, undefined, hide);
    schedule.mockClear();
    cancelScheduled.mockClear();
    listScheduled.mockImplementationOnce(async () => {
      jest.setSystemTime(deadline + 1);
      return [...queue.values()] as never;
    });

    const result = await syncDebtReminders([near], hide);
    expect(cancelScheduled).toHaveBeenCalledWith(key);
    expect(schedule).not.toHaveBeenCalled();
    expect(result).toEqual({ scheduled: 0, cancelled: 1 });
    expect(queue.size).toBe(0);
  });

  it.each([false, true])('app-wide sync skips a debt expiring 100 ms before permission returns (hide=%s)', async hide => {
    const deadline = reminderDateFor(near)!.getTime();
    jest.setSystemTime(deadline - 100);
    const db = defaultDB();
    db.debts = [near];
    db.settings.hideAmounts = !hide;
    await refreshNotifications(db);
    expect(queue.has('debt:d1')).toBe(true);
    schedule.mockClear();
    db.settings.hideAmounts = hide;
    getPermissions.mockImplementationOnce(async () => {
      jest.setSystemTime(deadline + 100);
      return { granted: true } as never;
    });

    const result = await refreshNotifications(db, new Date(), 'privacy');
    expect(Date.now()).toBe(deadline + 100);
    expect(cancelScheduled).toHaveBeenCalledWith('debt:d1');
    expect(schedule).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, scheduled: 0 });
    expect(queue.size).toBe(0);
  });

  it('keeps a pending grace minute at startup, then never re-arms it after delivery', async () => {
    const db = defaultDB();
    db.debts = [debt({ dueDate: '2026-12-07' })];
    await syncPlannedNotifications(planNotifications(db, NOW));
    const at = new Date(NOW.getTime() + 60000);
    await refreshNotifications(db, new Date(NOW.getTime() + 30000), 'startup');
    expect(queue.get('debt:d1')?.trigger).toMatchObject({ date: at });
    await refreshNotifications(db, at, 'startup');
    expect(queue.size).toBe(0);
    await refreshNotifications(db, new Date(at.getTime() + 1000), 'startup');
    expect(queue.size).toBe(0);
  });

  it('preserves a pending individual reminder at startup even after its original due time', async () => {
    const db = defaultDB();
    const late = debtWithReminder({ dueDate: '2026-12-07' }, 'debt-reminder:d1');
    db.debts = [late];
    await scheduleDebtReminder(late);
    db.settings.hideAmounts = true;
    await refreshNotifications(db, new Date(NOW.getTime() + 30000), 'startup');
    expect([...queue.keys()]).toEqual(['debt-reminder:d1']);
    expect(queue.get('debt-reminder:d1')?.trigger).toMatchObject({ date: new Date(NOW.getTime() + 60000) });
    expectHidden(queue.get('debt-reminder:d1')?.content, 'تذكير بدين');
  });

  it('removes exposed reminders even when permission to schedule replacements is denied', async () => {
    const db = defaultDB();
    db.debts = [near, far];
    await refreshNotifications(db, NOW);
    await scheduleDebtReminder(far);
    expect(queue.size).toBe(2);
    getPermissions.mockResolvedValue({ granted: false } as never);
    requestPermissions.mockResolvedValue({ granted: false } as never);
    db.settings.hideAmounts = true;
    await refreshNotifications(db, NOW);
    expect(queue.size).toBe(0);
  });

  it('clears both known identifiers if the native list cannot be read while hiding', async () => {
    const db = defaultDB();
    db.debts = [near, far];
    await refreshNotifications(db, NOW);
    await scheduleDebtReminder(far);
    listScheduled.mockRejectedValueOnce(new Error('unavailable'));
    db.settings.hideAmounts = true;
    const result = await refreshNotifications(db, NOW);
    expect(result.ok).toBe(false);
    expect(queue.size).toBe(0);
  });

  it('does not touch unrelated notifications when reconciling duplicate debt identifiers', async () => {
    const db = defaultDB();
    db.debts = [near];
    await refreshNotifications(db, NOW);
    const old = queue.get('debt:d1')!;
    queue.set('debt-reminder:d1', { ...old, identifier: 'debt-reminder:d1' });
    const other = { identifier: 'unrelated', content: { title: 'Other' }, trigger: null };
    queue.set(other.identifier, other);
    db.settings.hideAmounts = true;
    await refreshNotifications(db, NOW);
    expect(queue.size).toBe(2);
    expect(queue.get('unrelated')).toBe(other);
    expectHidden(queue.get('debt-reminder:d1')?.content, 'تذكير بدين');
  });
});
