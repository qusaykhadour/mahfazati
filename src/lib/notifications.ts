import type { DB } from './types';
import { Platform } from 'react-native';
import { debtsDueSoon } from './netting';
import { recurringDue } from './recurring';
import { t } from './i18n/translate';
import { formatMoney } from './money';

/**
 * تنبيهات محلية مجدولة بالكامل على الجهاز (expo-notifications) — بلا إنترنت وبلا خوادم.
 * تُبنى الخطة كدوال نقية قابلة للاختبار (planNotifications)، ثم تُزامن مع نظام التشغيل
 * في طبقة رقيقة تعتمد require داخل الدالة حتى تبقى الوحدة محمّلة في بيئة الاختبار.
 */

/** ساعة الإطلاق المحلية للتنبيه (٩ صباحاً) */
export const NOTIFY_HOUR = 9;
/** إذا فات موعد الاستحقاق نُطلق التنبيه بعد دقيقة من الآن بدل تجاهله */
const PAST_DELAY_MS = 60 * 1000;

export type PlannedKind = 'debt' | 'recurring';

export interface PlannedNotification {
  /** معرّف مستقر للتزامن: kind:refId */
  key: string;
  kind: PlannedKind;
  refId: string;
  title: string;
  body: string;
  /** موعد الإطلاق ISO */
  at: string;
}

function notificationsModule(): typeof import('expo-notifications') {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-notifications') as typeof import('expo-notifications');
}

/** تاريخ يوم + ساعة محلية محددة */
function dayAtHour(year: number, monthIndex: number, day: number, hour: number): Date {
  const d = new Date(year, monthIndex, day, hour, 0, 0, 0);
  return d;
}

/** يقرأ YYYY-MM-DD كيوم محلي (لا UTC) ويعيد null لغير الصالح */
export function localDayOf(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(year, month - 1, day, NOTIFY_HOUR, 0, 0, 0);
  if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) return null;
  return probe;
}

/**
 * خطة التنبيهات المطلوبة الآن: ديون قريبة الاستحقاق + معاملات متكررة حان يومها.
 * نقية تماماً: `now` يُمرّر صراحة في الاختبارات.
 */
export function planNotifications(db: DB, now: Date = new Date(), windowDays = 7): PlannedNotification[] {
  const planned: PlannedNotification[] = [];
  const hide = db.settings.hideAmounts === true;

  for (const { debt, daysLeft } of debtsDueSoon(db, now, windowDays)) {
    const due = debt.dueDate ? localDayOf(debt.dueDate) : null;
    if (!due) continue;
    const at = due.getTime() > now.getTime() ? due : new Date(now.getTime() + PAST_DELAY_MS);
    const amount = formatMoney(debt.amount - debt.paid, debt.currency, { hidden: hide });
    planned.push({
      key: `debt:${debt.id}`,
      kind: 'debt',
      refId: debt.id,
      title: t('notify.debtTitle', { person: debt.person }),
      body:
        daysLeft < 0
          ? t('notify.debtOverdue', { amount })
          : t('notify.debtBody', { amount, n: daysLeft }),
      at: at.toISOString(),
    });
  }

  for (const rule of recurringDue(db, now)) {
    const dayOfMonth = rule.dayOfMonth ?? 1;
    const candidate = dayAtHour(now.getFullYear(), now.getMonth(), dayOfMonth, NOTIFY_HOUR);
    // قاعدة لم تُنفَّذ هذا الشهر: إن فات يومها نُذكّر الآن، وإن كان قادماً نجدوله
    const at = candidate.getTime() > now.getTime() ? candidate : new Date(now.getTime() + PAST_DELAY_MS);
    planned.push({
      key: `recurring:${rule.id}`,
      kind: 'recurring',
      refId: rule.id,
      title: t('notify.recurringTitle', { name: rule.name }),
      body: t('notify.recurringBody'),
      at: at.toISOString(),
    });
  }

  return planned.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * بصمة الحالة المؤثرة على التنبيهات: الديون النشطة + قواعد التكرار فقط.
 * تُستعمل لمنع إعادة الجدولة بلا داعٍ: نفس البصمة = نفس الخطة = لا عمل.
 * (أي تغيير في مبالغ/تواريخ الديون أو أيام التكرار يغيّر البصمة).
 */
export function notificationSignature(db: DB): string {
  const debts = (Array.isArray(db?.debts) ? db.debts : [])
    .filter((debt) => !debt.archived)
    .map((debt) =>
      [debt.id, debt.dueDate ?? '', debt.amount - debt.paid, debt.currency].join('~')
    )
    .sort();
  const recurring = (Array.isArray(db?.recurring) ? db.recurring : [])
    .map((rule) => [rule.id, rule.dayOfMonth ?? 0, rule.lastRun ?? '', rule.amount, rule.currency].join('~'))
    .sort();
  return `d:${debts.join('|')}#r:${recurring.join('|')}`;
}

/** يطلب صلاحية الإشعارات ويعرّف قناة أندرويد الافتراضية — يعيد false بهدوء عند الرفض */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    const Notifications = notificationsModule();
    if (Platform.OS === 'android') {
      // أندرويد ٨+ لا يعرض تنبيهاً بلا قناة معرّفة
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Mahfazati',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted === true;
  } catch {
    return false;
  }
}

export interface SyncResult {
  ok: boolean;
  scheduled: number;
  reason?: string;
}

/**
 * يزامن الخطة مع نظام التشغيل: يلغي كل ما جدولناه سابقاً ثم يجدول الخطة الجديدة.
 * المعرّفات مستقرة (kind:refId) فلا تتكرر التنبيهات عند كل فتح.
 */
export async function syncPlannedNotifications(planned: PlannedNotification[]): Promise<SyncResult> {
  try {
    const Notifications = notificationsModule();
    await Notifications.cancelAllScheduledNotificationsAsync();
    let scheduled = 0;
    for (const item of planned) {
      const when = new Date(item.at);
      if (Number.isNaN(when.getTime())) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: item.key,
        content: {
          title: item.title,
          body: item.body,
          sound: false,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
        },
      });
      scheduled += 1;
    }
    return { ok: true, scheduled };
  } catch (error) {
    return {
      ok: false,
      scheduled: 0,
      reason: error instanceof Error ? error.message : 'notification-error',
    };
  }
}

/** يلغي كل التنبيهات المجدولة */
export async function cancelPlannedNotifications(): Promise<void> {
  try {
    await notificationsModule().cancelAllScheduledNotificationsAsync();
  } catch {
    // تجاهل — لا يعطل التطبيق
  }
}

/** يبني الخطة ويزامنها دفعة واحدة — ما تناديه واجهات الإعدادات بعد أي تغيير */
export async function refreshNotifications(db: DB, now: Date = new Date()): Promise<SyncResult> {
  const planned = planNotifications(db, now);
  if (planned.length === 0) {
    await cancelPlannedNotifications();
    return { ok: true, scheduled: 0 };
  }
  const granted = await ensureNotificationPermission();
  if (!granted) return { ok: false, scheduled: 0, reason: 'permission-denied' };
  return syncPlannedNotifications(planned);
}
