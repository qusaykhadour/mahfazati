import { breakpoints, getTypeScale, inkHero, jadePill, motion } from '../theme/design-tokens';
import { JadeCard, ScreenTransition, StaggerItem } from '../components/JadeMotion';
import { KeyboardActions } from '../components/KeyboardScrollView';
import { subscribeAppLocked } from '../lib/lock-signal';
import { AppIcon } from '../components/AppIcon';
import React, { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { KeyboardAwareModal } from '../components/KeyboardAwareModal';
import { Text } from '../components/AppText';
import { useFocusEffect, useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import {
  AddButton,
  Btn,
  SoftButton,
  Card,
  CountText,
  Empty,
  Field,
  Header,
  MoneyText,
  ProgressBar,

  IconTile,
  SectionTitle,
  Segmented,
  useAppLayout,

  useTheme,
} from '../components/ui';
import {
  MasterDetailPlaceholder,
  MasterDetailView,
  PaneScroll,
  ResponsiveNavigation,
  useResponsiveLayout,
} from '../components/ResponsiveNavigation';
import { addPricedMinor, moneyText, fromSypMinor, parseAmount, percent, toSypMinor } from '../lib/money';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { dayLabel, debtRemaining, todayISO } from '../lib/selectors';
import {
  cancelDebtReminder,
  debtDueStatus,
  ensureNotificationPermission,
  reminderDateFor,
  reminderIdOf,
  scheduleDebtReminder,
  syncDebtReminders,
} from '../lib/debt-reminders';
import { debtPersonHtml } from '../lib/export';
import { sharePdf } from '../lib/share';
import { ReportPreviewModal } from '../components/ReportPreviewModal';
import { reportPreviewTitle } from '../lib/report-preview';
import { guardPlaintextExport } from '../lib/pdf-guard';
import { requestExportProof } from '../components/ExportProof';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import {
  accountsForDebt,
  collectUserDebts,
  loadUserSpaces,
  recordDebtPayment,
  touchesActiveSpace,
  updateDebtInSpace,
  type UserAccountRef,
  type UserDebtRef,
  type UserSpaceSnapshot,
} from '../lib/user-wealth';
import { getProfileScope } from '../lib/storage';
import type { Debt, DebtDirection } from '../lib/types';
import { newId, useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

/**
 * قرص إجراء صغير (تذكير/تصدير/أرشفة/إرجاع):
 * إطار 1dp + خلفية من الثيم + نصف قطر كامل + هدف لمس ≥ 40dp + دور «زر».
 * يحلّ محلّ الرابط النصّي العاري الذي كان يختفي في الوضع الفاتح.
 * النصّ والوظيفة كما هما — الشكل وحده تغيّر.
 */
function ActionPill({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return <SoftButton label={label} icon={icon} onPress={onPress} disabled={disabled} small />;
}

/** v4.6.0 — أقواس الحبر الزخرفية بنفس هندسة بطاقة الرئيسية (`RoyalBalanceCard`). */
const SUMMARY_WAVES = Array.from({ length: 22 }, (_, i) =>
  `M${-110 + 6 * i} 210 C ${60 + 6 * i} ${180 - 5 * i},${-35 + 6 * i} ${30 - 4 * i},${245 + 6 * i} ${-25 - 4 * i}`);

const SummaryWaves = React.memo(function SummaryWaves() {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
      <Svg width="100%" height="100%" viewBox="0 0 360 200" preserveAspectRatio="none"
        accessible={Platform.OS === 'web' ? undefined : false} aria-hidden>
        {SUMMARY_WAVES.map(d => <Path key={d} d={d} stroke={inkHero.wave} strokeWidth={0.75} opacity={0.14} fill="none" />)}
      </Svg>
    </View>
  );
});

/** شارة العدد الزمردية الخفيفة: توازن عنوان الملخص على الطرف المقابل مثل زر العين في الرئيسية. */
const SUMMARY_BADGE = {
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 30,
  paddingHorizontal: 10,
  borderRadius: 999,
  borderWidth: 1,
  borderColor: `${motion.emeraldGlow}47`,
  backgroundColor: `${motion.emeraldGlow}1A`,
} as const;

/**
 * شاشة الديون.
 *
 * `v3.6.0`: على اللوحي (>= 768dp) تصبح Master-Detail — قائمة الأشخاص 42% في جهة
 * البداية، وتفاصيل الدين المختار 58% بعدها (المبلغ/المسدَّد/الاستحقاق/الملاحظة
 * مع إجراءات التذكير والأرشفة والكشف). تحت 768dp تبقى الشاشة كما هي حرفياً:
 * نفس البطاقات ونفس الإجراءات ونفس الانتقال إلى `debt-form`.
 */
export default function DebtsScreen() {
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { db, theme, setDebtArchived, updateDebt, switchProfile, reloadActiveProfile } = useStore();
  const { t, locale } = useI18n();
  const router = useRouter();
  const { isMasterDetail, width } = useResponsiveLayout();
  const wideSummary = width >= breakpoints.mediumMin;
  const summaryType = getTypeScale(width);
  const [direction, setDirection] = useState<DebtDirection>('owed');
  /** الدين المعروض في عمود التفاصيل (وضع اللوحي فقط) */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const hide = db.settings.hideAmounts === true;
  /** ألوان النصّ فوق السطح الملكي الموحّد (بطاقة ملخّص الديون) */

  /** معرّف الدين الذي يجري جدولة/إلغاء تذكيره الآن — يمنع النقر المزدوج */
  const [reminderBusyId, setReminderBusyId] = useState<string | null>(null);

  /* ==================== 🏦 الديون على مستوى المستخدم (v3.9.1) ==================== */
  /**
   * لقطات مساحات المستخدم كلها. المساحة النشطة تُقرأ **من المخزن الحيّ** (لا من
   * القرص) كي يظهر تعديل الدين فوراً، والبقية تُقرأ عبر `readSpaceDBSnapshot`
   * بلا تبديل النطاق العام. النتيجة: الشاشة تعرض ديون المستخدم مهما كانت مساحته.
   */
  const [userSpaces, setUserSpaces] = useState<UserSpaceSnapshot[]>([]);
  const [actionMsg, setActionMsg] = useState('');

  const refreshUserSpaces = useCallback(async () => {
    try {
      setUserSpaces(await loadUserSpaces());
    } catch {
      // قراءة فاشلة لا تُسقط الشاشة: يبقى ما هو معروض
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshUserSpaces();
      return () => undefined;
    }, [refreshUserSpaces])
  );

  const activeSpaceId = getProfileScope();
  const spaces = useMemo<UserSpaceSnapshot[]>(() => {
    if (!activeSpaceId) return userSpaces;
    const others = userSpaces.filter((space) => space.id !== activeSpaceId && !db.ledgerSources?.includes(space.id));
    const known = userSpaces.find((space) => space.id === activeSpaceId);
    return [...others, { id: activeSpaceId, name: known?.name ?? '', db }];
  }, [userSpaces, db, activeSpaceId]);

  /** كل ديون المستخدم من كل مساحاته — مصدر العرض الوحيد */
  const allDebts = useMemo(() => collectUserDebts(spaces), [spaces]);

  /**
   * تعديل دين في مساحته: النشطة عبر المخزن، وغيرها كتابة مباشرة على مفتاحها.
   * أي فشل يُعرض نصاً بدل ادّعاء النجاح.
   */
  const patchDebt = useCallback(
    async (entry: UserDebtRef, patch: Partial<Debt>): Promise<boolean> => {
      if (entry.spaceId === getProfileScope()) {
        updateDebt(entry.debt.id, patch);
        return true;
      }
      const ok = await updateDebtInSpace(entry.spaceId, entry.debt.id, patch);
      if (ok) await refreshUserSpaces();
      else setActionMsg(t('debts.paymentFailed'));
      return ok;
    },
    [refreshUserSpaces, t, updateDebt]
  );


  /**
   * مزامنة التذكيرات المحلية مع النظام عند كل تركيز للشاشة:
   * تلغي تذكيرات الديون المسدَّدة/المؤرشفة/المحذوفة، وتجدول الناقص للديون النشطة.
   * لا تطلب أي إذن هنا (الطلب لحظة الضغط على زر التذكير فقط).
   */
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        try {
          await syncDebtReminders(allDebts.map((entry) => entry.debt), hide);
          if (!alive) return;
          // دين سُدّد أو أُرشف: يُمسح معرّف تذكيره المخزّن حتى لا يبقى زر بلا تذكير
          for (const entry of allDebts) {
            const debt = entry.debt;
            if (!reminderIdOf(debt)) continue;
            if (!debt.archived && !(debt.paid >= debt.amount)) continue;
            await patchDebt(entry, { reminderId: undefined });
          }
        } catch {
          // المزامنة أفضل جهد — لا تعطّل الشاشة أبداً
        }
      })();
      return () => {
        alive = false;
      };
      // البصمة تغطي كل حقول الديون المستخدمة داخل الأثر
    }, [allDebts, hide, patchDebt])
  );

  /** لون شارة الاستحقاق: متأخر أحمر، اليوم لون التطبيق، القادم باهت */
  const statusColor = (status: ReturnType<typeof debtDueStatus>) =>
    status === 'late' ? theme.expense : status === 'today' ? theme.primary : theme.muted;

  /**
   * تذكير محلي واحد لهذا الدين (١٠٠٪ على الجهاز):
   * - يوجد تذكير مخزّن ← يُلغى ويُمسح معرّفه.
   * - لا يوجد ← نطلب الإذن الآن فقط، ثم نجدول ونخزّن المعرّف على الدين.
   * بلا تاريخ استحقاق نعتمد اليوم كي يصبح التذكير ممكناً (تظهر شارة «اليوم» مباشرة).
   */
  const setDebtReminder = (entry: UserDebtRef) => {
    const debt = entry.debt;
    if (reminderBusyId) return;
    setReminderBusyId(debt.id);
    setActionMsg('');
    void (async () => {
      try {
        const stored = reminderIdOf(debt);
        if (stored) {
          await cancelDebtReminder(stored);
          await patchDebt(entry, { reminderId: undefined });
          return;
        }
        const dueDate = reminderDateFor(debt) ? (debt.dueDate as string) : todayISO();
        const granted = await ensureNotificationPermission();
        if (!granted) {
          setActionMsg(t('debts.reminderDenied'));
          return;
        }
        const identifier = await scheduleDebtReminder({ ...debt, dueDate }, undefined, hide);
        if (!identifier) {
          setActionMsg(t('debts.reminderDenied'));
          return;
        }
        await patchDebt(entry, { reminderId: identifier, dueDate });
      } catch {
        setActionMsg(t('debts.reminderDenied'));
      } finally {
        setReminderBusyId(null);
      }
    })();
  };

  /** أرشفة دين منتهٍ: تذكيره يُلغى أولاً فلا يصل تنبيه عن دين مؤرشف */
  const archiveDebt = (entry: UserDebtRef) => {
    const debt = entry.debt;
    void (async () => {
      const stored = reminderIdOf(debt);
      if (stored) {
        await cancelDebtReminder(stored);
        await patchDebt(entry, { reminderId: undefined });
      }
      const ok = await patchDebt(entry, { archived: true });
      if (!ok && entry.spaceId === getProfileScope()) setDebtArchived(debt.id, true);
    })();
  };

  /**
   * اتجاه الكتابة الصريح للنصوص يأتي من `textStyle` في الأعلى (لغة التطبيق):
   * يمنع bidi من إعادة ترتيب المبالغ والأرقام والتواريخ داخل الجملة العربية.
   */

  /**
   * 👁️ v3.9.2 — كشف ديون شخص واحد: **معاينة أولاً** ثم مشاركة صريحة.
   * قبل هذا الإصدار كان الزر يفتح نافذة المشاركة النظامية مباشرةً قبل أن يرى
   * المستخدم ما يخرج من جهازه. المعاينة هي البوابة الوحيدة الآن.
   */
  const [debtPreview, setDebtPreview] = useState<{
    html: string;
    title: string;
    fileName: string;
  } | null>(null);

  /** يبني كشف الشخص من بيانات **مساحة الدين نفسها** بسعر اليوم ويعرضه للمعاينة */
  const exportPersonPdf = (entry: UserDebtRef) => {
    void (async () => {
      try {
        const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
        const profileName = profiles.find((profile) => profile.id === activeId)?.name;
        const spaceDb = spaces.find((space) => space.id === entry.spaceId)?.db ?? db;
        const html = debtPersonHtml(spaceDb, entry.debt.person, {
          locale,
          profileName,
          reveal: true,
        });
        const slug =
          entry.debt.person.slice(0, 24).replace(/[\\/:*?"<>|]+/g, '_') || 'person';
        setDebtPreview({
          html,
          title: reportPreviewTitle('debts', locale, entry.debt.person),
          fileName: `mahfazati-debts-${slug}.pdf`,
        });
      } catch {
        setActionMsg(t('pdf.failed'));
      }
    })();
  };

  /** المشاركة بقرار المستخدم من داخل المعاينة: حارس التصدير أولاً ثم `sharePdf` */
  const shareDebtPreview = async (): Promise<boolean> => {
    if (!debtPreview) return false;
    const allowed = await guardPlaintextExport({
      kind: 'pdf',
      hideAmounts: hide,
      t,
      verify: () => requestExportProof('pdf'),
    });
    if (!allowed) return false;
    return sharePdf(debtPreview.html, debtPreview.fileName);
  };

  /**
   * قوائم العرض من **ديون المستخدم كلها** (v3.9.1) لا من `db.debts` وحدها:
   * كل دين يحمل مساحته لتحويله بسعر تلك المساحة الصحيح.
   */
  const list = allDebts.filter(
    (entry) => entry.debt.direction === direction && !entry.debt.archived
  );
  const archivedList = allDebts.filter(
    (entry) => entry.debt.direction === direction && entry.debt.archived === true
  );
  const totalSyp = list.reduce<number | null>(
    (sum, entry) => addPricedMinor(sum, toSypMinor(
      debtRemaining(entry.debt.paid, entry.debt.amount),
      entry.debt.currency,
      entry.settings
    )),
    0
  );
  const totalUsd = totalSyp === null ? null : fromSypMinor(totalSyp, 'USD', db.settings);

  const isOwed = direction === 'owed';
  // 🔷 v4.0.0 — ألوان دلالية محصورة بإشارات الحركات (＋دخل / －مصروف)؛
  // أرقام الديون والأرصدة والإجماليات محايدة (Ink Charcoal / Ivory White).

  /** الدين المختار في عمود التفاصيل — مشتقّ من القائمة المحمّلة (O(n) مرة واحدة) */
  const debtKey = (entry: UserDebtRef) => JSON.stringify([entry.spaceId,entry.debt.id]);
  const selectedDebt = selectedId
    ? list.find((entry) => debtKey(entry) === selectedId) ?? null
    : isMasterDetail ? list[0] ?? null : null;

  /**
   * فتح نموذج التعديل: الدين يعيش في مساحة واحدة، ونموذج الدين يقرأ المساحة النشطة
   * وحدها. إن كان الدين في مساحة أخرى نبدّل إليها أولاً (بانر يوضّح المساحة موجود
   * على البطاقة)، ثم نفتح النموذج — فلا تُكتب بيانات في المساحة الخطأ.
   */
  const openDebtForm = (entry: UserDebtRef) => {
    void (async () => {
      if (entry.spaceId !== getProfileScope()) {
        await switchProfile(entry.spaceId).catch(() => undefined);
      }
      router.push({ pathname: '/debt-form', params: { id: entry.debt.id } });
    })();
  };

  /** اختيار شخص: لوحي ← عمود التفاصيل، هاتف ← شاشة النموذج كما كان */
  const pressDebt = (entry: UserDebtRef) => {
    setSelectedId(debtKey(entry));
  };

  /* ==================== تسجيل دفعة دين على حساب مختار ==================== */

  /** الدين الذي تُسجَّل عليه دفعة الآن (null = النافذة مغلقة) */
  const [paymentFor, setPaymentFor] = useState<UserDebtRef | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payAccountKey, setPayAccountKey] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const paymentId = React.useRef('');
  const [payMsg, setPayMsg] = useState('');

  React.useEffect(() => subscribeAppLocked(() => {
    setSelectedId(null);
    setPaymentFor(null);
    setPayAmount('');
    setPayAccountKey('');
    setPayMsg('');
    setDebtPreview(null);
    setActionMsg('');
  }), []);

  const accountKey = (ref: UserAccountRef) => `${ref.spaceId}::${ref.account.id}`;
  /** الحسابات المتاحة لنفس عملة الدين فقط — لا تحويل صامت بين عملتين */
  const paymentAccounts = paymentFor ? accountsForDebt(spaces, paymentFor.debt) : [];

  const startPayment = (entry: UserDebtRef) => {
    paymentId.current = newId('debt');
    setPayMsg('');
    setPayAmount('');
    setPaymentFor(entry);
    const first = accountsForDebt(spaces, entry.debt)[0];
    setPayAccountKey(first ? accountKey(first) : '');
  };

  const submitPayment = () => {
    const entry = paymentFor;
    if (!entry || payBusy) return;
    const chosen = paymentAccounts.find((ref) => accountKey(ref) === payAccountKey);
    if (!chosen) {
      setPayMsg(t('debts.paymentNoAccount'));
      return;
    }
    const minor = parseAmount(payAmount, entry.debt.currency);
    const remaining = Math.max(0, entry.debt.amount - entry.debt.paid);
    if (minor <= 0) {
      setPayMsg(t('debts.form.errAmount'));
      return;
    }
    if (minor > remaining) {
      setPayMsg(t('debts.form.errOver'));
      return;
    }
    setPayBusy(true);
    setPayMsg('');
    void (async () => {
      const result = await recordDebtPayment({
        paymentId: paymentId.current,
        debt: entry.debt,
        debtSpaceId: entry.spaceId,
        account: chosen,
        amountMinor: minor,
      });
      setPayBusy(false);
      if (!result.ok) {
        setPayMsg(t(result.error === 'ledger-rollback-failed' || result.error === 'ledger-read-only'
          ? 'wallet.incomplete' : 'debts.paymentFailed'));
        return;
      }
      if (touchesActiveSpace(entry.spaceId, chosen.spaceId)) {
        await reloadActiveProfile().catch(() => undefined);
      }
      await refreshUserSpaces();
      setPaymentFor(null);
      setActionMsg(t('debts.paymentSaved'));
    })();
  };

  /** نافذة الدفعة — نفس هوية التطبيق، واختيار الحساب إلزامي قبل التأكيد */
  const paymentModal = paymentFor ? (
    <KeyboardAwareModal visible presentation="sheet" title={t('debts.paymentTitle')} onClose={() => setPaymentFor(null)}>
          <View style={{ ...rowStyle, flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>{paymentFor.debt.person}</Text>
            <MoneyText amount={paymentFor.debt.amount} currency={paymentFor.debt.currency} hidden={hide} />
          </View>
          <View style={{ ...rowStyle, flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Text style={[textStyle, { color: theme.muted, fontSize: 11.5 }]}>
              {t('debts.paymentRemaining', { amt: '' }).trim()}
            </Text>
            <MoneyText
              amount={Math.max(0, paymentFor.debt.amount - paymentFor.debt.paid)}
              currency={paymentFor.debt.currency}
              hidden={hide}
            />
          </View>

          <View style={{ gap: 10 }}>
            <Field
              label={t('debts.paymentAmount', { sym: paymentFor.debt.currency })}
              value={payAmount}
              onChangeText={setPayAmount}
              placeholder="0"
              keyboardType="decimal-pad"
            />

            <Text style={[textStyle, { color: theme.muted, fontSize: 12.5 }]}>
              {t('debts.paymentAccount')}
            </Text>
            {paymentAccounts.length === 0 ? (
              <Text style={[textStyle, { color: theme.expense, fontSize: 12 }]}>
                {t('debts.paymentNoAccount')}
              </Text>
            ) : (
              <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 8 }}>
                {paymentAccounts.map((ref) => {
                  const active = accountKey(ref) === payAccountKey;
                  return (
                    <Pressable
                      key={accountKey(ref)}
                      onPress={() => setPayAccountKey(accountKey(ref))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={ref.account.name}
                      style={{
                        minHeight: 48,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        justifyContent: 'center',
                    ...jadePill(theme.name, active),
                      }}
                    >
                  <Text style={[textStyle, { color: active ? theme.onActiveSurface : theme.text, fontSize: 12.5, fontWeight: '800' }]}>
                        {ref.account.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <Text style={[textStyle, { color: theme.muted, fontSize: 10.5, lineHeight: 16 }]}>
              {t('debts.paymentCurrencyNote', { cur: paymentFor.debt.currency })}
            </Text>
          </View>

          {payMsg ? (
            <Text style={[textStyle, { color: theme.expense, fontSize: 12, fontWeight: '800' }]}>
              {payMsg}
            </Text>
          ) : null}

          <KeyboardActions>
            <View style={{ ...rowStyle, gap: 8 }}>
              <Btn
                label={t('confirm.cancel')}
                variant="soft"
                style={{ flex: 1 }}
                onPress={() => setPaymentFor(null)}
              />
              <Btn
                label={t('debts.recordPayment')}
                style={{ flex: 1 }}
                disabled={payBusy || paymentAccounts.length === 0}
                onPress={submitPayment}
              />
            </View>
          </KeyboardActions>
    </KeyboardAwareModal>
  ) : null;

  /** بطاقة شخص — نفس بنية الهاتف بالضبط، مع منتقي العرض فقط */
  const debtCard = (entry: UserDebtRef) => {
    const debt = entry.debt;
    const remaining = debtRemaining(debt.paid, debt.amount);
    const settled = remaining === 0;
    const status = debtDueStatus(debt);
    const highlighted = isMasterDetail && selectedDebt === entry;
    return (
      <Card key={entry.spaceId + ':' + debt.id} style={{ gap: 8 }}>
        <Pressable onPress={() => pressDebt(entry)} accessibilityRole="button"
          style={[rowStyle, { gap: 10, paddingVertical: 9, minHeight: 66, alignItems: 'center',
            backgroundColor: highlighted ? theme.primarySoft : 'transparent' }]}>
          <IconTile name="user-round" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[textStyle,{color:theme.text, fontSize:15, fontWeight:'600', lineHeight:22}]}>{debt.person}</Text>
            {!hide && (settled || debt.dueDate) && (
              <Text style={[textStyle,{color:theme.muted,fontSize:13,lineHeight:20}]}>
                {settled ? t('debts.settled') : [
                  status !== 'none' ? t('debts.status.' + status) : '',
                  debt.dueDate ? dayLabel(debt.dueDate,locale) : '',
                ].filter(Boolean).join(' · ')}
              </Text>
            )}
          </View>
          <MoneyText amount={remaining} currency={debt.currency} hidden={hide} fitNumber align="end"
            style={{maxWidth:'49%'}} textStyle={{fontWeight:'600', fontSize:15}} />
        </Pressable>
        <ProgressBar value={percent(debt.paid, debt.amount) / 100} color={theme.primary} />
        <View style={[rowStyle,{alignItems:'center',gap:10}]}>
          <Text style={[textStyle,{color:theme.muted,fontSize:13,flex:1}]}>{t('wallet.name')}</Text>
          {!settled ? (
            <SoftButton label={t('debts.recordPayment')} small onPress={() => startPayment(entry)} />
          ) : !hide ? <Text style={[textStyle,{color:theme.primary}]}>{t('debts.settled')}</Text> : null}
        </View>
      </Card>
    );
  };

  const debtDetail = (entry: UserDebtRef) => {
    const debt = entry.debt;
    const remaining = debtRemaining(debt.paid, debt.amount);
    const settled = remaining === 0;
    const status = debtDueStatus(debt);
    const hasReminder = reminderIdOf(debt) !== null;
    const busy = reminderBusyId === debt.id;
    return (
      <Card style={{ gap: 10 }}>
        <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
          <AppIcon name={isOwed ? 'arrow-down-left' : 'arrow-up-right'} color={theme.primary} size={20} />
          <Text
            style={{
              color: theme.text,
              fontWeight: '900',
              fontSize: 17,
              flex: 1,
              textAlign: alignText,
              writingDirection: writingDir,
            }}
          >
            {debt.person}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
            {isOwed ? t('debts.owed') : t('debts.owing')}
          </Text>
        </View>

        {/* 🔷 4B-6: الرصيد البارز في عمود التفاصيل عبر `MoneyText` */}
        <MoneyText
          amount={remaining}
          currency={debt.currency}
          hidden={hide}
          color={settled ? theme.muted : theme.text}
          textStyle={{
            fontSize: 26,
            fontWeight: '900',
            textDecorationLine: settled ? 'line-through' : 'none',
          }}
        />

        <ProgressBar value={percent(debt.paid, debt.amount) / 100} color={theme.transfer} />
        <Text
          style={{
            color: theme.muted,
            fontSize: 12,
            textAlign: alignText,
            writingDirection: writingDir,
          }}
        >
          {t('debts.paidOf', { paid: moneyText(debt.paid, debt.currency, { hidden: hide }), total: moneyText(debt.amount, debt.currency, { hidden: hide }) })}
          {settled ? ` · ${t('debts.settled')}` : ''}
        </Text>

        {!hide && debt.dueDate && status !== 'none' ? (
          <View style={{ ...rowStyle, alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text
              style={{
                color: theme.muted,
                fontSize: 11.5,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {t('debts.dueTime')}: {dayLabel(debt.dueDate, locale)}
            </Text>
            <View
              style={{
                paddingVertical: 2,
                paddingHorizontal: 8,
                borderRadius: 999,
                backgroundColor: `${statusColor(status)}1F`,
              }}
            >
              <Text
                style={{
                  color: statusColor(status),
                  fontSize: 10.5,
                  fontWeight: '900',
                  textAlign: alignText,
                  writingDirection: writingDir,
                }}
              >
                {t(`debts.status.${status}`)}
              </Text>
            </View>
          </View>
        ) : null}

        {!hide && debt.note ? (
          <Text
            style={{
              color: theme.muted,
              fontSize: 12.5,
              lineHeight: 19,
              textAlign: alignText,
              writingDirection: writingDir,
            }}
          >
            {debt.note}
          </Text>
        ) : null}

        {!settled && <Btn label={t('debts.recordPayment')} icon="banknote" onPress={() => startPayment(entry)} />}
        <Btn variant="soft"
          label={t('common.edit')}
          icon="pencil"
          onPress={() => { setSelectedId(null); openDebtForm(entry); }}
        />

        <View style={{ ...rowStyle, alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          {!settled ? (
            <ActionPill
              icon={hasReminder ? 'bell-off' : 'bell'}
              label={hasReminder ? t('debts.reminderCancel') : t('debts.setReminder')}
              onPress={() => setDebtReminder(entry)}
              disabled={busy}
            />
          ) : (
            <ActionPill
              icon="archive"
              label={t('debts.archiveBtn')}
              onPress={() => archiveDebt(entry)}
            />
          )}
          <ActionPill
            icon="receipt-text"
            label={t('pdf.debts')}
            onPress={() => exportPersonPdf(entry)}
          />
        </View>
      </Card>
    );
  };

  const header = (
    <Header
      title={t('debts.title')}
      // 🔷 v4.0.0 Phase 4A-1: زر الإضافة الموحّد (زمردي ملكي + إطار ذهبي + علامة بيضاء)
      right={
        <AddButton
          onPress={() => router.push({ pathname: '/debt-form', params: { direction } })}
          label={t('common.add')}
        />
      }
    />
  );

  const segmented = (
    <Segmented
      value={direction}
      onChange={value => { setSelectedId(null); setDirection(value); }}
      options={[
        { value: 'owed', label: t('debts.owed') },
        { value: 'owing', label: t('debts.owing'), warm: true },
      ]}
    />
  );

  /**
   * 💠 v4.0.0 / Phase 4A-4 — بطاقة ملخّص الديون بنفس القالب الملكي الموحّد:
   * نفس السطح (`RoyalPanel`)، نفس الإطار الذهبي، عنوان صغير + الرقم البارز
   * بالليرة + المكافئ بالدولار + سطر ملاحظة، تماماً كبطاقة الحسابات والمدخرات.
   * الألوان من `useRoyalInk()` وحدها — لا لون يدوي هنا.
   */
  const secondaryInk = inkHero.secondary;
  const totalCard = (
    <JadeCard hero mode={theme.name} style={{
      overflow: 'hidden', backgroundColor: inkHero.surface, justifyContent: 'center', gap: 7,
      paddingHorizontal: wideSummary ? 24 : 20, paddingTop: wideSummary ? 20 : 13,
      paddingBottom: wideSummary ? 12 : 8,
    }}>
      <SummaryWaves />
      <View style={[rowStyle, { alignItems: 'center', justifyContent: 'space-between', gap: 8 }]}>
        <Text style={[textStyle, { color: secondaryInk, flex: 1, fontSize: 14, fontWeight: '500' }]}>
          {t('debts.totalRemaining', { who: isOwed ? t('debts.owed') : t('debts.owing') })}
        </Text>
        {/*
          🔷 4B-6: العدّاد الوحيد للشخص في الشاشة يبقى **داخل** بطاقة الملخّص
          (`0 شخص`)، في شارة زمردية تقابل العنوان مثل زر العين في الرئيسية؛
          عدد المؤرشف يظهر فقط إن وُجد.
        */}
        <View style={[rowStyle, SUMMARY_BADGE, { gap: 6 }]}>
          <CountText
            count={list.length}
            unit={t('units.person')}
            color={secondaryInk}
            textStyle={{ fontSize: 12, fontWeight: '600' }}
          />
          {archivedList.length > 0 ? (
            <>
              <Text style={[{ color: secondaryInk, fontSize: 12 }, textStyle]}>·</Text>
              <CountText
                count={archivedList.length}
                unit={t('units.archived')}
                color={secondaryInk}
                textStyle={{ fontSize: 12, fontWeight: '600' }}
              />
            </>
          ) : null}
        </View>
      </View>
      {/* 🔷 4B-6: الرصيد الرئيسي والمكافئ بالدولار عبر `MoneyText` — «0 ل.س» صحيحة */}
      <View style={{ minHeight: wideSummary ? 96 : 78, justifyContent: 'center' }}>
        {hide || totalSyp === null ? (
          <Text style={[textStyle, { color: inkHero.ink }]}>{hide ? HIDDEN_AMOUNT : t('rates.totalUnavailable')}</Text>
        ) : <MoneyText
          animate align="start"
          amount={totalSyp}
          currency="SYP"
          hidden={hide}
          color={inkHero.ink}
          fitNumber
          unitSize={18}
          style={{ width: '100%' }}
          textStyle={{ ...summaryType.balance, fontWeight: '600' }}
        />}
        {!hide && totalSyp !== null && (totalUsd === null ? (
          <Text style={[textStyle, { color: secondaryInk }]}>{t('rates.totalUnavailable')}{' · USD'}</Text>
        ) : <MoneyText
          align="start" prefix="≈ "
          amount={totalUsd}
          currency="USD"
          hidden={hide}
          color={secondaryInk}
          fitNumber
          style={{ width: '100%' }}
          textStyle={{ fontSize: 15, lineHeight: 21, fontWeight: '500' }}
        />)}
      </View>
    </JadeCard>
  );

  const reminderHint =
    list.length > 0 ? (
      <Text
        style={{
          color: theme.muted,
          fontSize: 11,
          marginBottom: 4,
          textAlign: alignText,
          writingDirection: writingDir,
        }}
      >
        {t('debts.reminderNote')}
      </Text>
    ) : null;

  const listBlock =
    list.length === 0 ? (
      <StaggerItem entryKey="debts:empty" index={2}>
        <Card>
          <Empty
            emoji="handshake"
            art="debts"
            text={isOwed ? t('debts.emptyOwed') : t('debts.emptyOwing')}
            hint={t('debts.emptyHint')}
          />
        </Card>
      </StaggerItem>
    ) : (
      <>{list.map((entry, i) => (
        <StaggerItem key={entry.spaceId + ':' + entry.debt.id}
          entryKey={`debt:${entry.spaceId}:${entry.debt.id}`} index={2 + i}>
          {debtCard(entry)}
        </StaggerItem>
      ))}</>
    );

  const addBtn = (
    <Btn
      label={isOwed ? t('debts.addOwed') : t('debts.addOwing')}
      icon="plus"
      variant={isOwed ? 'emerald' : 'warm'}
      onPress={() => router.push({ pathname: '/debt-form', params: { direction } })}
    />
  );

  const archivedBlock =
    archivedList.length > 0 ? (
      <>
        <SectionTitle>{t('debts.archivedTitle')}</SectionTitle>
        {archivedList.map((entry) => (
          <Card key={entry.debt.id}>
            <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 12.5,
                  flex: 1,
                  textAlign: alignText,
                  writingDirection: writingDir,
                }}
              >
                {entry.debt.person} ·{' '}
                {moneyText(
                  debtRemaining(entry.debt.paid, entry.debt.amount),
                  entry.debt.currency,
                  { hidden: hide }
                )}
              </Text>
              <ActionPill
                label={t('debts.restore')}
                onPress={() => void patchDebt(entry, { archived: false })}
              />
            </View>
          </Card>
        ))}
      </>
    ) : null;

  // Payment and report preview keep their position across rotation.
    return (
      <ResponsiveNavigation>
        <ScreenTransition style={{ flex: 1 }} variant="sharedAxisX" rtl={isRTL}>
        <MasterDetailView
          master={
            <PaneScroll>
              {header}
              <StaggerItem entryKey="debts:segmented" index={1}>{segmented}</StaggerItem>
              <StaggerItem entryKey="debts:total" index={0}>{totalCard}</StaggerItem>
              {actionMsg ? (
                <Text
                  style={{
                    color: theme.primary,
                    fontSize: 11.5,
                    fontWeight: '800',
                    textAlign: alignText,
                    writingDirection: writingDir,
                  }}
                >
                  {actionMsg}
                </Text>
              ) : null}
              {listBlock}
              {!list.length && addBtn}
              {archivedBlock}
              {reminderHint}
            </PaneScroll>
          }
          detail={
            <PaneScroll>
              {selectedDebt ? (
                debtDetail(selectedDebt)
              ) : (
                <MasterDetailPlaceholder
                  emoji="handshake"
                  text={t('masterDetail.debtEmpty')}
                  hint={t('masterDetail.emptyHint')}
                />
              )}
            </PaneScroll>
          }
        />
        </ScreenTransition>
        {!isMasterDetail && selectedDebt && !paymentFor && !debtPreview && (
          <KeyboardAwareModal visible presentation="sheet" title={selectedDebt.debt.person} onClose={() => setSelectedId(null)}>
            {debtDetail(selectedDebt)}
            {actionMsg ? <Text style={[textStyle,{color:theme.primary}]}>{actionMsg}</Text> : null}
          </KeyboardAwareModal>
        )}
        {paymentModal}
        {/* 👁️ v3.9.2: كشف ديون الشخص يُعرض للمعاينة قبل أي مشاركة */}
        <ReportPreviewModal
          visible={debtPreview !== null}
          title={debtPreview?.title ?? ''}
          html={debtPreview?.html ?? ''}
          hideAmounts={hide}
          onShare={shareDebtPreview}
          onClose={() => setDebtPreview(null)}
        />
        <TabBar />
    </ResponsiveNavigation>
  );
}
