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
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
}));

import * as Notifications from 'expo-notifications';
import type { Debt } from '../types';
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
