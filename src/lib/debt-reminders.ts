import { Platform } from 'react-native';
import type { Debt } from './types';
import { HIDDEN_AMOUNT } from './privacy';
import { t } from './i18n/translate';
import {
  localDayOf, REMINDER_CHANNEL, REMINDER_PREFIX, reminderText, scheduledTimeOf, serializeNotificationSync,
} from './notifications';

/**
 * تذكيرات الديون المحلية — ١٠٠٪ على الجهاز (expo-notifications بلا FCM ولا خادم ولا توكن دفع).
 *
 * المبدأ: كل دالة هنا «فاشلة بأمان» (fail-safe) — أي استثناء من واجهة الإشعارات يعيد
 * null/false ولا يرمي، لأن شاشة الديون لا يجوز أن تنهار بسبب صلاحية أو منصة لا تدعم التنبيه.
 *
 * اصطلاح المعرّفات والقناة يتّبع `src/lib/notifications.ts`: معرّف مستقر ومشتق
 * (`debt-reminder:<id>`) فلا تتكرر التذكيرات عند كل فتح، وقناة أندرويد مستقلة للديون.
 */

/** يعيد استخدام سياسة الإذن نفسها في `notifications.ts` (قناة افتراضية + طلب عند الحاجة فقط) */
export { ensureNotificationPermission, REMINDER_CHANNEL, REMINDER_PREFIX } from './notifications';

/** حالة استحقاق الدين كما تُعرض في الشاشة */
export type DebtDueStatus = 'none' | 'upcoming' | 'today' | 'late';

/** Only an explicit reminder request may start a new grace minute. */
const PAST_DELAY_MS = 60 * 1000;
/** هامش التسامح بين موعد مخزّن في النظام وموعد محسوب قبل اعتباره «تغيّر» */
const MATCH_TOLERANCE_MS = 60 * 1000;

/**
 * `Debt.reminderId` رسمي في الأنواع (يضيفه وكيل split-templates). تُطبَّع القيمة هنا
 * (trim / null) كي تتعامل المزامنة مع دين قديم أو قيمة فارغة بلا مفاجآت.
 */
export function reminderIdOf(debt: Debt): string | null {
  const raw = debt?.reminderId;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

/** وحدة الإشعارات تُحمَّل داخل الدالة كي تبقى الوحدة قابلة للتحميل في الاختبار */
function notificationsModule(): typeof import('expo-notifications') {
  return require('expo-notifications') as typeof import('expo-notifications');
}

/** بداية اليوم المحلي (منتصف الليل) — مقارنات الأيام لا تُخلط مع التوقيت العالمي */
function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** يوم الاستحقاق المحلي (منتصف الليل) أو null إذا لم يوجد تاريخ صالح */
function dueDayOf(debt: Debt): Date | null {
  const at = reminderDateFor(debt);
  return at ? startOfLocalDay(at) : null;
}

/**
 * موعد تذكير الدين: يوم الاستحقاق الساعة ٩:٠٠ صباحاً بالتوقيت المحلي.
 * يعيد null لغياب التاريخ أو لكونه غير صالح (٣٠ شباط مثلاً).
 */
export function reminderDateFor(debt: Debt): Date | null {
  const dueDate = (debt as Debt | null)?.dueDate;
  if (typeof dueDate !== 'string' || !dueDate.trim()) return null;
  return localDayOf(dueDate.trim());
}

/**
 * حالة الاستحقاق: none بلا تاريخ، late إذا كان يوم الاستحقاق قبل اليوم،
 * today إذا كان اليوم، upcoming فيما عدا ذلك.
 */
export function debtDueStatus(debt: Debt, now: Date = new Date()): DebtDueStatus {
  const dueDay = dueDayOf(debt);
  if (!dueDay) return 'none';
  const today = startOfLocalDay(now);
  const diff = dueDay.getTime() - today.getTime();
  if (diff < 0) return 'late';
  if (diff === 0) return 'today';
  return 'upcoming';
}

/** هل الدين نشط ويستحق التذكير؟ (غير مؤرشف وغير مسدَّد بالكامل) */
function isActiveDebt(debt: Debt): boolean {
  if (!debt || typeof debt !== 'object') return false;
  if (debt.archived === true) return false;
  return !(Number(debt.paid) >= Number(debt.amount));
}

/** يقرأ صلاحية الإشعارات الحالية بلا طلبها — يُستعمل في المزامنة (لا نُفزع المستخدم عند كل فتح) */
async function permissionGrantedQuietly(): Promise<boolean> {
  try {
    const current = await notificationsModule().getPermissionsAsync();
    return current?.granted === true;
  } catch {
    return false;
  }
}

/** يعرّف قناة أندرويد إن لم تكن موجودة — بلا قناة لا يظهر تنبيه على أندرويد ٨+ */
async function ensureDebtChannel(
  Notifications: typeof import('expo-notifications')
): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: 'Debts · تذكيرات الديون',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  } catch {
    // أفضل جهد: الجدولة نفسها قد تنجح على قناة النظام الافتراضية
  }
}

/**
 * يجدول تذكيراً محلياً لدين واحد ويعيد معرّفه (يُخزَّن في `Debt.reminderId`).
 * أي فشل (لا تاريخ استحقاق، دين مسدَّد، منصة بلا دعم، استثناء نظام) يعيد null بهدوء.
 * لا يطلب الإذن بنفسه — الشاشة تستدعي ensureNotificationPermission قبل النداء.
 */
export async function scheduleDebtReminder(
  debt: Debt,
  personAmountLabel?: string,
  hideAmounts = false
): Promise<string | null> {
  return serializeNotificationSync(async () => {
    const id = await scheduleOne(debt, hideAmounts, personAmountLabel);
    if (id) await cancelDebtReminder(`debt:${debt.id}`);
    return id;
  });
}

async function scheduleOne(debt: Debt, hideAmounts: boolean, label?: string, syncAt?: Date): Promise<string | null> {
  try {
    if (!debt || typeof debt.id !== 'string' || !debt.id) return null;
    if (!isActiveDebt(debt)) return null;

    const at = reminderDateFor(debt);
    if (!at) return null;

    const Notifications = notificationsModule();
    await ensureDebtChannel(Notifications);

    const now = new Date();
    const fireAt = syncAt ?? (at > now ? at : new Date(now.getTime() + PAST_DELAY_MS));

    const identifier = `${REMINDER_PREFIX}${debt.id}`;
    const request: import('expo-notifications').NotificationRequestInput = {
      identifier,
      content: {
        ...reminderText(debt, at, hideAmounts, label),
        sound: false,
        data: { debtId: debt.id, kind: 'debt-reminder' },
      },
      // SDK 58: مفتاح التاريخ هو `date` داخل كائن من نوع date (لا كائن Date مجرد)
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        channelId: REMINDER_CHANNEL,
      },
    };
    // Channel setup and even formatting the replacement can cross its deadline.
    if (syncAt && syncAt.getTime() <= Date.now()) return null;
    await Notifications.scheduleNotificationAsync(request);
    return identifier;
  } catch {
    return null;
  }
}

/** يلغي تذكيراً مجدولاً — no-op بلا استثناء إذا كان المعرّف فارغاً أو غير موجود */
export async function cancelDebtReminder(reminderId?: string | null): Promise<void> {
  const id = typeof reminderId === 'string' ? reminderId.trim() : '';
  if (!id) return;
  try {
    await notificationsModule().cancelScheduledNotificationAsync(id);
  } catch {
    // التذكير غير موجود أو المنصة لا تدعم الإلغاء — لا شيء يستحق كسر الشاشة
  }
}

async function scheduledNotifications() {
  try {
    const list = await notificationsModule().getAllScheduledNotificationsAsync();
    if (!Array.isArray(list)) return null;
    return new Map(list.map(item => [item.identifier, item]));
  } catch {
    return null;
  }
}

/**
 * يزامن تذكيرات الديون مع نظام التشغيل:
 * ١) يلغي تذكيرات الديون المسدَّدة/المؤرشفة (ويترك `reminderId` للمتجر كي يمسحه).
 * ٢) يكنس تذكيرات يتيمة بقيت لدين محذوف من القاعدة (بادئة المعرّف).
 * ٣) يجدول الناقص فقط للديون النشطة التي موعد استحقاقها حاضر أو قادم.
 * لا يطلب إذناً هنا: إن كان مرفوضاً يتوقف عن الجدولة ويعيد الأعداد المنجزة (بلا استثناء).
 */
export async function syncDebtReminders(
  debts: Debt[],
  hideAmounts = false
): Promise<{ scheduled: number; cancelled: number }> {
  return serializeNotificationSync(() => syncReminders(debts, hideAmounts));
}

async function syncReminders(debts: Debt[], hideAmounts: boolean) {
  const result = { scheduled: 0, cancelled: 0 };
  try {
    const list = (Array.isArray(debts) ? debts : []).filter(
      (debt): debt is Debt => Boolean(debt) && typeof debt === 'object'
    );
    const now = new Date();
    const active = new Map<string, Debt>();
    for (const debt of list) {
      if (isActiveDebt(debt) && typeof debt.id === 'string') active.set(debt.id, debt);
    }

    const onDevice = await scheduledNotifications();
    const cancelledIds = new Set<string>();

    const cancelOnce = async (identifier: string): Promise<void> => {
      if (!identifier || cancelledIds.has(identifier)) return;
      cancelledIds.add(identifier);
      await cancelDebtReminder(identifier);
      result.cancelled += 1;
    };

    // ١) ديون مسدَّدة أو مؤرشفة: تذكيرها المخزّن يُلغى ولا يُجدول أبداً
    for (const debt of list) {
      if (active.has(debt.id)) continue;
      const stored = reminderIdOf(debt);
      if (stored) await cancelOnce(stored);
    }

    // ٢) كنّاس اليتامى: تذكير مجدول لدين لم يعد نشطاً/موجوداً (حذف أو دفع كامل)
    if (onDevice) {
      for (const identifier of onDevice.keys()) {
        if (!identifier.startsWith(REMINDER_PREFIX)) continue;
        const debtId = identifier.slice(REMINDER_PREFIX.length);
        if (!active.has(debtId)) await cancelOnce(identifier);
      }
    }

    // ٣) جدولة الناقص — بلا طلب إذن هنا (الطلب الحقيقي في زر الشاشة فقط)
    const needsWork: Array<{ debt: Debt; fireAt: Date }> = [];
    for (const debt of active.values()) {
      const at = reminderDateFor(debt);
      if (!at) continue;
      const stored = reminderIdOf(debt);
      const id = stored ?? `${REMINDER_PREFIX}${debt.id}`;
      const plannedId = `debt:${debt.id}`;
      const individual = onDevice?.get(id);
      const planned = onDevice?.get(plannedId);
      if (individual && planned && id !== plannedId) await cancelOnce(plannedId);
      const current = individual ?? planned;
      const time = scheduledTimeOf(current?.trigger);
      if (!onDevice && hideAmounts) {
        await cancelOnce(id);
        await cancelOnce(plannedId);
      }
      // Never re-arm delivered reminders; keep the original one-minute grace period.
      const pendingAt = time !== null && time > now.getTime() ? new Date(time) : undefined;
      const fireAt = at > now ? at : pendingAt;
      if (!fireAt) continue;
      if (!onDevice && stored && !hideAmounts) continue;
      if (current) {
        const { title, body } = current.content;
        const masked = individual ? body === HIDDEN_AMOUNT : body?.includes(HIDDEN_AMOUNT) === true;
        const samePrivacy = hideAmounts ? masked && title === t('debts.reminderTitle') : !masked;
        const sameTime = at <= now || time === null || Math.abs(time - at.getTime()) <= MATCH_TOLERANCE_MS;
        if (samePrivacy && sameTime) {
          if (fireAt.getTime() <= Date.now()) await cancelOnce(current.identifier);
          continue;
        }
        await cancelOnce(current.identifier);
      }
      needsWork.push({ debt, fireAt });
    }

    if (needsWork.length > 0 && (await permissionGrantedQuietly())) {
      for (const item of needsWork) {
        if (item.fireAt.getTime() <= Date.now()) continue;
        const identifier = await scheduleOne(item.debt, hideAmounts, undefined, item.fireAt);
        if (identifier) result.scheduled += 1;
      }
    }

    return result;
  } catch {
    // أي استثناء غير متوقع: نحتفظ بالأعداد المنجزة ولا نرمي
    return result;
  }
}
