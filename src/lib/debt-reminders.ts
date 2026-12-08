import { Platform } from 'react-native';
import type { Debt } from './types';
import { formatMoney } from './money';
import { localDayOf } from './notifications';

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
export { ensureNotificationPermission } from './notifications';

/** حالة استحقاق الدين كما تُعرض في الشاشة */
export type DebtDueStatus = 'none' | 'upcoming' | 'today' | 'late';

/** بادئة معرّف التذكير — تسمح بكنس التذكيرات اليتيمة (دين محذوف) من نظام التشغيل */
export const REMINDER_PREFIX = 'debt-reminder:';
/** قناة أندرويد الخاصة بالديون (مستقلة عن قناة التنبيهات العامة) */
export const REMINDER_CHANNEL = 'debts';
/** عنوان التذكير — عربي دائماً لأن نص الإشعار خارج شجرة الترجمة */
const REMINDER_TITLE = 'تذكير بدين';
/** إذا فات موعد الاستحقاق نُطلق التذكير بعد دقيقة بدل تجاهله (نفس اصطلاح notifications.ts) */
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
  // eslint-disable-next-line @typescript-eslint/no-var-requires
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

/** نص الإشعار: الشخص + المتبقي + تاريخ الاستحقاق */
function buildReminderBody(debt: Debt, personAmountLabel: string | undefined, at: Date): string {
  const remaining = Math.max(0, Number(debt.amount) - Number(debt.paid));
  const fallback = `${debt.person}: ${formatMoney(remaining, debt.currency)}`;
  const label = typeof personAmountLabel === 'string' && personAmountLabel.trim()
    ? personAmountLabel.trim()
    : fallback;
  const day = at.getDate();
  const month = at.getMonth() + 1;
  return `${label} — الاستحقاق ${day}/${month}/${at.getFullYear()}`;
}

/**
 * يجدول تذكيراً محلياً لدين واحد ويعيد معرّفه (يُخزَّن في `Debt.reminderId`).
 * أي فشل (لا تاريخ استحقاق، دين مسدَّد، منصة بلا دعم، استثناء نظام) يعيد null بهدوء.
 * لا يطلب الإذن بنفسه — الشاشة تستدعي ensureNotificationPermission قبل النداء.
 */
export async function scheduleDebtReminder(
  debt: Debt,
  personAmountLabel?: string
): Promise<string | null> {
  try {
    if (!debt || typeof debt.id !== 'string' || !debt.id) return null;
    if (!isActiveDebt(debt)) return null;

    const at = reminderDateFor(debt);
    if (!at) return null;

    const Notifications = notificationsModule();
    await ensureDebtChannel(Notifications);

    // موعد فات (دين متأخر أو الساعة ٩ مضت اليوم): يُطلق بعد دقيقة بدل تجاهله بصمت
    const now = new Date();
    const fireAt = at.getTime() > now.getTime() ? at : new Date(now.getTime() + PAST_DELAY_MS);

    const identifier = `${REMINDER_PREFIX}${debt.id}`;
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: REMINDER_TITLE,
        body: buildReminderBody(debt, personAmountLabel, at),
        sound: false,
        data: { debtId: debt.id, kind: 'debt-reminder' },
      },
      // SDK 58: مفتاح التاريخ هو `date` داخل كائن من نوع date (لا كائن Date مجرد)
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        channelId: REMINDER_CHANNEL,
      },
    });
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

/** وقت إطلاق مأخوذ من وصف التنبيه المخزّن في النظام (null = غير معروف) */
function scheduledTimeOf(trigger: unknown): number | null {
  const raw = (trigger ?? {}) as { type?: unknown; date?: unknown; timestamp?: unknown };
  const candidate = raw.date ?? raw.timestamp;
  if (candidate instanceof Date) {
    return Number.isNaN(candidate.getTime()) ? null : candidate.getTime();
  }
  if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
  return null;
}

/**
 * لقطة من التنبيهات المجدولة حالياً في النظام: معرّف ← وقت الإطلاق.
 * null تعني «تعذّرت القراءة» — عندها نتّكل على المعرّفات المخزّنة فقط ولا نعيد الجدولة.
 */
async function scheduledNotifications(): Promise<Map<string, number | null> | null> {
  try {
    const list = await notificationsModule().getAllScheduledNotificationsAsync();
    if (!Array.isArray(list)) return null;
    const map = new Map<string, number | null>();
    for (const item of list) {
      const identifier = item?.identifier;
      if (typeof identifier !== 'string' || !identifier) continue;
      map.set(identifier, scheduledTimeOf(item.trigger));
    }
    return map;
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
  debts: Debt[]
): Promise<{ scheduled: number; cancelled: number }> {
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
    const needsWork: Array<{ debt: Debt; cancelFirst: string | null }> = [];
    for (const debt of active.values()) {
      const at = reminderDateFor(debt);
      // الماضي لا يُجدول تلقائياً: تذكير فات وقته يُطلق مرة واحدة عند الطلب اليدوي فقط
      if (!at || at.getTime() <= now.getTime()) continue;
      const stored = reminderIdOf(debt);
      if (!stored) {
        // لا معرّف مخزّن = تذكير ناقص
        needsWork.push({ debt, cancelFirst: null });
        continue;
      }
      // تعذّرت قراءة النظام (null) = نثق بالمعرّف المخزّن ولا نعيد الجدولة عبثاً
      const present = onDevice === null ? true : onDevice.has(stored);
      const scheduledTime = onDevice === null ? undefined : onDevice.get(stored);
      const stale =
        present && typeof scheduledTime === 'number'
          ? Math.abs(scheduledTime - at.getTime()) > MATCH_TOLERANCE_MS
          : false;
      if (!present || stale) {
        needsWork.push({ debt, cancelFirst: stale ? stored : null });
      }
    }

    if (needsWork.length > 0 && (await permissionGrantedQuietly())) {
      for (const item of needsWork) {
        if (item.cancelFirst) await cancelOnce(item.cancelFirst);
        const identifier = await scheduleDebtReminder(item.debt);
        if (identifier) result.scheduled += 1;
      }
    }

    return result;
  } catch {
    // أي استثناء غير متوقع: نحتفظ بالأعداد المنجزة ولا نرمي
    return result;
  }
}
