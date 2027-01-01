import type { DB, Debt } from './types';
import { Platform } from 'react-native';
import { debtsDueSoon } from './netting';
import { recurringDue } from './recurring';
import { t } from './i18n/translate';
import { formatMoney } from './money';
import { HIDDEN_AMOUNT } from './privacy';

/**
 * تنبيهات محلية مجدولة بالكامل على الجهاز (expo-notifications) — بلا إنترنت وبلا خوادم.
 * تُبنى الخطة كدوال نقية قابلة للاختبار (planNotifications)، ثم تُزامن مع نظام التشغيل
 * في طبقة رقيقة تعتمد require داخل الدالة حتى تبقى الوحدة محمّلة في بيئة الاختبار.
 */

/** ساعة الإطلاق المحلية للتنبيه (٩ صباحاً) */
export const NOTIFY_HOUR = 9;
/** إذا فات موعد الاستحقاق نُطلق التنبيه بعد دقيقة من الآن بدل تجاهله */
const PAST_DELAY_MS = 60 * 1000;
export const REMINDER_PREFIX = 'debt-reminder:';
export const REMINDER_CHANNEL = 'debts';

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
  return require('expo-notifications') as typeof import('expo-notifications');
}

// The screen and the app-wide planner share the same native queue. Never let
// an older, unmasked sync finish after a newer privacy change.
let pendingSync = Promise.resolve();
export function serializeNotificationSync<T>(work: () => Promise<T>): Promise<T> {
  const result = pendingSync.then(work);
  pendingSync = result.then(() => undefined, () => undefined);
  return result;
}

export function scheduledTimeOf(trigger: unknown): number | null {
  const raw = (trigger ?? {}) as { date?: unknown; timestamp?: unknown };
  const value = raw.date ?? raw.timestamp;
  const time = value instanceof Date ? value.getTime() : value;
  return typeof time === 'number' && Number.isFinite(time) ? time : null;
}

export function reminderText(debt: Debt | undefined, at: Date, hideAmounts: boolean, label?: string) {
  const title = t('debts.reminderTitle');
  // Free-form names and preformatted labels can themselves contain an amount.
  if (hideAmounts || !debt) return { title, body: HIDDEN_AMOUNT };
  const date = `${at.getDate()}/${at.getMonth() + 1}/${at.getFullYear()}`;
  const body = label?.trim() ? `${label.trim()} — ${date}` : t('debts.reminderBody', {
    person: debt.person, amount: formatMoney(Math.max(0, debt.amount - debt.paid), debt.currency), date,
  });
  return { title, body };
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
    const amount = hide ? HIDDEN_AMOUNT : formatMoney(debt.amount - debt.paid, debt.currency);
    planned.push({
      key: `debt:${debt.id}`,
      kind: 'debt',
      refId: debt.id,
      title: hide ? t('debts.reminderTitle') : t('notify.debtTitle', { person: debt.person }),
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
      title: t('notify.recurringTitle', { name: hide ? HIDDEN_AMOUNT : rule.name }),
      body: t('notify.recurringBody'),
      at: at.toISOString(),
    });
  }

  return planned.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * بصمة الحالة المؤثرة على التنبيهات: الإخفاء والديون النشطة وقواعد التكرار.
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
  const privacy = db?.settings?.hideAmounts === true ? 'hidden#' : '';
  return `${privacy}d:${debts.join('|')}#r:${recurring.join('|')}`;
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

type RefreshMode = 'startup' | 'privacy' | 'full';

interface RefreshContext {
  db: DB;
  now: Date;
  mode: RefreshMode;
}

async function readPending(db?: DB) {
  const Notifications = notificationsModule();
  try {
    return await Notifications.getAllScheduledNotificationsAsync();
  } catch (error) {
    // Revoke known IDs even if the native queue cannot be enumerated.
    if (db?.settings.hideAmounts) {
      const keys = db.debts.flatMap(({ id }) => [`debt:${id}`, `${REMINDER_PREFIX}${id}`]);
      for (const rule of db.recurring) keys.push(`recurring:${rule.id}`);
      await Promise.all(keys.map(key => Notifications.cancelScheduledNotificationAsync(key)));
    }
    throw error;
  }
}

// Keep individual reminders outside the seven-day window, including those
// created automatically without a persisted reminderId. Prefer one per debt.
function mergeDebtReminders(
  plan: Map<string, PlannedNotification>, pending: Map<string, import('expo-notifications').NotificationRequest>,
  { db, now, mode }: RefreshContext
): string[] {
  const debts = new Map(db.debts.map(debt => [debt.id, debt]));
  const hide = db.settings.hideAmounts === true;
  const cancel: string[] = [];
  // Delivered one-shots disappear from the queue. Even a full refresh after
  // adding another debt must not invent a new grace minute for an automatic ID.
  for (const debt of debts.values()) {
    const key = `debt:${debt.id}`;
    if (!plan.has(key) || pending.has(key)) continue;
    const due = debt.dueDate ? localDayOf(debt.dueDate) : null;
    if (due && due <= now) plan.delete(key);
  }
  for (const { identifier: key, trigger } of pending.values()) {
    const individual = key.startsWith(REMINDER_PREFIX);
    if (!individual && !key.startsWith('debt:')) continue;
    const refId = key.slice(individual ? REMINDER_PREFIX.length : 'debt:'.length);
    const debt = debts.get(refId);
    // Another space's individual reminder must never be unmasked from stale text.
    if (individual && !debt && !hide) continue;
    cancel.push(key);
    const due = debt?.dueDate ? localDayOf(debt.dueDate) : null;
    if (debt && (!due || debt.archived || debt.paid >= debt.amount)) continue;
    const time = scheduledTimeOf(trigger);
    const pendingAt = time !== null && time > now.getTime() ? new Date(time) : null;
    const at = due && due > now && !(mode === 'privacy' && pendingAt) ? due : pendingAt;
    if (!at) {
      if (!individual) plan.delete(key);
      continue;
    }
    if (individual) {
      plan.delete(`debt:${refId}`);
      plan.set(key, { key, kind: 'debt', refId, at: at.toISOString(), ...reminderText(debt, due ?? at, hide) });
    } else {
      const item = plan.get(key);
      if (item) item.at = at.toISOString();
    }
  }
  return cancel;
}

export async function syncPlannedNotifications(planned: PlannedNotification[], context?: RefreshContext): Promise<SyncResult> {
  try {
    const Notifications = notificationsModule();
    const pending = new Map((await readPending(context?.db)).map(item => [item.identifier, item]));
    const targets = context?.mode === 'privacy'
      ? planned.filter(item => pending.has(item.key)) : planned;
    const plan = new Map(targets.map(item => [item.key, { ...item }]));
    const cancel = context ? mergeDebtReminders(plan, pending, context)
      : [...pending.keys()].filter(key => key.startsWith('debt:'));
    // A pending grace minute can outlive the month in which a rule was due.
    // Revoke stale requests from this wallet, but leave other wallets alone.
    const ownedRules = context?.mode === 'privacy'
      ? new Set(context.db.recurring.map(rule => `recurring:${rule.id}`)) : null;
    for (const [key, request] of pending) {
      if (!key.startsWith('recurring:') || (ownedRules && !ownedRules.has(key))) continue;
      if (context?.mode === 'privacy') {
        const item = plan.get(key);
        const time = scheduledTimeOf(request.trigger);
        if (item && time !== null && time > context.now.getTime()) item.at = new Date(time).toISOString();
        else plan.delete(key);
      }
      cancel.push(key);
    }
    // Removing exposed content must not depend on permission to post its replacement.
    await Promise.all(cancel.map(key => Notifications.cancelScheduledNotificationAsync(key)));
    if (context && plan.size > 0) {
      const granted = context.mode === 'privacy' || planned.length === 0
        ? (await Notifications.getPermissionsAsync()).granted : await ensureNotificationPermission();
      if (!granted) return { ok: false, scheduled: 0, reason: 'permission-denied' };
    }
    let scheduled = 0;
    for (const item of plan.values()) {
      const when = new Date(item.at);
      if (Number.isNaN(when.getTime())) continue;
      const individual = item.key.startsWith(REMINDER_PREFIX);
      const request: import('expo-notifications').NotificationRequestInput = {
        identifier: item.key,
        content: {
          title: item.title,
          body: item.body,
          sound: false,
          ...(individual ? { data: { debtId: item.refId, kind: 'debt-reminder' } } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          ...(individual ? { channelId: REMINDER_CHANNEL } : Platform.OS === 'android' ? { channelId: 'default' } : {}),
        },
      };
      // The permission check or a previous request may have consumed the remaining time.
      if (item.kind === 'debt' && when.getTime() <= Date.now()) continue;
      await Notifications.scheduleNotificationAsync(request);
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
export async function refreshNotifications(db: DB, now = new Date(), mode: RefreshMode | boolean = 'full'): Promise<SyncResult> {
  // Preserve the existing privacy-only boolean for callers using the previous API.
  const scope = typeof mode === 'boolean' ? (mode ? 'privacy' : 'full') : mode;
  return serializeNotificationSync(() => syncPlannedNotifications(
    planNotifications(db, now), { db, now, mode: scope }
  ));
}
