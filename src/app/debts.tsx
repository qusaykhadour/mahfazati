import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import {
  Btn,
  Card,
  Empty,
  Header,
  ProgressBar,
  Screen,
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
import { formatMoney, fromSypMinor, percent, toSypMinor } from '../lib/money';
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
import { guardPlaintextExport } from '../lib/pdf-guard';
import { requestExportProof } from '../components/ExportProof';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import type { Debt, DebtDirection } from '../lib/types';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

/**
 * شاشة الديون.
 *
 * `v3.6.0`: على اللوحي (>= 768dp) تصبح Master-Detail — قائمة الأشخاص 42% في جهة
 * البداية، وتفاصيل الدين المختار 58% بعدها (المبلغ/المسدَّد/الاستحقاق/الملاحظة
 * مع إجراءات التذكير والأرشفة والكشف). تحت 768dp تبقى الشاشة كما هي حرفياً:
 * نفس البطاقات ونفس الإجراءات ونفس الانتقال إلى `debt-form`.
 */
export default function DebtsScreen() {
  const { rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { db, theme, setDebtArchived, updateDebt } = useStore();
  const { t, locale } = useI18n();
  const router = useRouter();
  const { isMasterDetail } = useResponsiveLayout();
  const [direction, setDirection] = useState<DebtDirection>('owed');
  /** الدين المعروض في عمود التفاصيل (وضع اللوحي فقط) */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const hide = db.settings.hideAmounts === true;
  /** معرّف الدين الذي يجري جدولة/إلغاء تذكيره الآن — يمنع النقر المزدوج */
  const [reminderBusyId, setReminderBusyId] = useState<string | null>(null);

  /**
   * بصمة التذكيرات: كل ما يؤثر في الجدولة (النشاط/الاستحقاق/المعرّف المخزّن).
   * تُستخدم اعتماداً لـ useFocusEffect حتى لا نزامن نظام التشغيل عند كل تغيير غير متعلق.
   */
  const reminderSignature = db.debts
    .map((debt) =>
      [
        debt.id,
        debt.dueDate ?? '',
        debt.paid >= debt.amount ? 'paid' : 'open',
        debt.archived === true ? 'archived' : 'active',
        reminderIdOf(debt) ?? '',
      ].join('~')
    )
    .sort()
    .join('|');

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
          await syncDebtReminders(db.debts);
          if (!alive) return;
          // دين سُدّد أو أُرشف: يُمسح معرّف تذكيره المخزّن حتى لا يبقى زر بلا تذكير
          for (const debt of db.debts) {
            if (!reminderIdOf(debt)) continue;
            if (!debt.archived && !(debt.paid >= debt.amount)) continue;
            updateDebt(debt.id, { reminderId: undefined });
          }
        } catch {
          // المزامنة أفضل جهد — لا تعطّل الشاشة أبداً
        }
      })();
      return () => {
        alive = false;
      };
      // البصمة تغطي كل حقول الديون المستخدمة داخل الأثر
    }, [reminderSignature])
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
  const setDebtReminder = (debt: Debt) => {
    if (reminderBusyId) return;
    setReminderBusyId(debt.id);
    void (async () => {
      try {
        const stored = reminderIdOf(debt);
        if (stored) {
          await cancelDebtReminder(stored);
          updateDebt(debt.id, { reminderId: undefined });
          return;
        }
        const dueDate = reminderDateFor(debt) ? (debt.dueDate as string) : todayISO();
        const granted = await ensureNotificationPermission();
        if (!granted) {
          Alert.alert(t('debts.reminderDenied'));
          return;
        }
        const label = `${debt.person}: ${formatMoney(Math.max(0, debt.amount - debt.paid), debt.currency, { hidden: hide })}`;
        const identifier = await scheduleDebtReminder({ ...debt, dueDate }, label);
        if (!identifier) {
          Alert.alert(t('debts.reminderDenied'));
          return;
        }
        updateDebt(debt.id, { reminderId: identifier, dueDate });
      } catch {
        Alert.alert(t('debts.reminderDenied'));
      } finally {
        setReminderBusyId(null);
      }
    })();
  };

  /** أرشفة دين منتهٍ: تذكيره يُلغى أولاً فلا يصل تنبيه عن دين مؤرشف */
  const archiveDebt = (debt: Debt) => {
    void (async () => {
      try {
        const stored = reminderIdOf(debt);
        if (stored) {
          await cancelDebtReminder(stored);
          updateDebt(debt.id, { reminderId: undefined });
        }
      } finally {
        setDebtArchived(debt.id, true);
      }
    })();
  };

  /**
   * اتجاه الكتابة الصريح للنصوص يأتي من `textStyle` في الأعلى (لغة التطبيق):
   * يمنع bidi من إعادة ترتيب المبالغ والأرقام والتواريخ داخل الجملة العربية.
   */

  /** كشف ديون شخص واحد PDF — بسعر اليوم مع تاريخ ومصدر السعر في تذييل الكشف */
  const exportPersonPdf = (person: string) => {
    // حارس التصدير: كشف الديون ملف نصّي غير مشفّر — لا يُنتج بلا إثبات حضور عند الإخفاء
    void (async () => {
      const allowed = await guardPlaintextExport({
        kind: 'pdf',
        hideAmounts: hide,
        t,
        verify: () => requestExportProof('pdf'),
      });
      if (!allowed) return;
      try {
        const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
        const profileName = profiles.find((profile) => profile.id === activeId)?.name;
        const html = debtPersonHtml(db, person, { locale, profileName, reveal: true });
        const slug = person.slice(0, 24).replace(/[\\/:*?"<>|]+/g, '_') || 'person';
        await sharePdf(html, `mahfazati-debts-${slug}.pdf`);
      } catch {
        Alert.alert(t('pdf.failed'));
      }
    })();
  };

  const list = db.debts.filter((debt) => debt.direction === direction && !debt.archived);
  const archivedList = db.debts.filter((debt) => debt.direction === direction && debt.archived === true);
  const totalSyp = list.reduce(
    (sum, debt) =>
      sum + toSypMinor(debtRemaining(debt.paid, debt.amount), debt.currency, db.settings),
    0
  );
  const totalUsd = fromSypMinor(totalSyp, 'USD', db.settings);

  const isOwed = direction === 'owed';
  const accent = isOwed ? theme.income : theme.expense;

  /** الدين المختار في عمود التفاصيل — مشتقّ من القائمة المحمّلة (O(n) مرة واحدة) */
  const selectedDebt = selectedId ? list.find((debt) => debt.id === selectedId) ?? null : null;

  /** اختيار شخص: لوحي ← عمود التفاصيل، هاتف ← شاشة النموذج كما كان */
  const pressDebt = (debt: Debt) => {
    if (isMasterDetail) {
      setSelectedId(debt.id);
      return;
    }
    router.push({ pathname: '/debt-form', params: { id: debt.id } });
  };

  /** بطاقة شخص — نفس بنية الهاتف بالضبط، مع منتقي العرض فقط */
  const debtCard = (debt: Debt) => {
    const remaining = debtRemaining(debt.paid, debt.amount);
    const settled = remaining === 0;
    const status = debtDueStatus(debt);
    const hasReminder = reminderIdOf(debt) !== null;
    const highlighted = isMasterDetail && selectedId === debt.id;
    return (
      <Pressable key={debt.id} onPress={() => pressDebt(debt)}>
        <Card style={{ gap: 8, borderColor: highlighted ? theme.primary : theme.border }}>
          <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 18 }}>{isOwed ? '📥' : '📤'}</Text>
            <Text
              style={{
                color: theme.text,
                fontWeight: '800',
                fontSize: 15.5,
                flex: 1,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {debt.person}
            </Text>
            <Text
              style={{
                color: settled ? theme.muted : accent,
                fontWeight: '800',
                fontSize: 15,
                textDecorationLine: settled ? 'line-through' : 'none',
                writingDirection: writingDir,
              }}
            >
              {formatMoney(remaining, debt.currency, { hidden: hide })}
            </Text>
          </View>
          {debt.dueDate && status !== 'none' ? (
            <View style={{ ...rowStyle, alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 11.5,
                  textAlign: alignText,
                  writingDirection: writingDir,
                }}
              >
                🗓️ {t('debts.dueTime')}: {dayLabel(debt.dueDate, locale)}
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
                    writingDirection: writingDir,
                  }}
                >
                  {t(`debts.status.${status}`)}
                </Text>
              </View>
            </View>
          ) : null}
          {debt.note ? (
            <Text
              style={{
                color: theme.muted,
                fontSize: 12,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {debt.note}
            </Text>
          ) : null}
          <ProgressBar value={percent(debt.paid, debt.amount) / 100} color={accent} />
          <Text
            style={{
              color: theme.muted,
              fontSize: 11.5,
              textAlign: alignText,
              writingDirection: writingDir,
            }}
          >
            {t('debts.paidOf', { paid: formatMoney(debt.paid, debt.currency, { hidden: hide }), total: formatMoney(debt.amount, debt.currency, { hidden: hide }) })}
            {settled ? t('debts.settled') : ''}
          </Text>
          <Pressable onPress={() => exportPersonPdf(debt.person)} hitSlop={6}>
            <Text
              style={{
                color: theme.primary,
                fontSize: 11.5,
                fontWeight: '800',
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              🧾 {t('pdf.debts')}
            </Text>
          </Pressable>
          {!settled ? (
            <Pressable
              onPress={() => setDebtReminder(debt)}
              disabled={reminderBusyId === debt.id}
              hitSlop={6}
            >
              <Text
                style={{
                  color: theme.primary,
                  fontSize: 11.5,
                  fontWeight: '800',
                  textAlign: alignText,
                  writingDirection: writingDir,
                  opacity: reminderBusyId === debt.id ? 0.5 : 1,
                }}
              >
                {hasReminder ? `🔕 ${t('debts.reminderCancel')}` : `🔔 ${t('debts.setReminder')}`}
              </Text>
            </Pressable>
          ) : null}
          {settled ? (
            <Pressable onPress={() => archiveDebt(debt)} hitSlop={6}>
              <Text
                style={{
                  color: theme.primary,
                  fontSize: 11.5,
                  fontWeight: '800',
                  textAlign: alignText,
                  writingDirection: writingDir,
                  marginTop: 4,
                }}
              >
                {t('debts.archiveBtn')} 🗄️
              </Text>
            </Pressable>
          ) : null}
        </Card>
      </Pressable>
    );
  };

  /**
   * عمود التفاصيل على اللوحي: ملخّص كامل للدين + إجراءات التعديل/التذكير/الأرشفة
   * والكشف. كل القيم مشتقّة من السجل المحمّل، والمبالغ تحترم وضع الإخفاء.
   */
  const debtDetail = (debt: Debt) => {
    const remaining = debtRemaining(debt.paid, debt.amount);
    const settled = remaining === 0;
    const status = debtDueStatus(debt);
    const hasReminder = reminderIdOf(debt) !== null;
    const busy = reminderBusyId === debt.id;
    return (
      <Card style={{ gap: 10 }}>
        <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: 20 }}>{isOwed ? '📥' : '📤'}</Text>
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
          <Text style={{ color: theme.muted, fontSize: 11.5, writingDirection: writingDir }}>
            {isOwed ? t('debts.owed') : t('debts.owing')}
          </Text>
        </View>

        <Text
          style={{
            color: settled ? theme.muted : accent,
            fontSize: 26,
            fontWeight: '900',
            textAlign: alignText,
            writingDirection: writingDir,
            textDecorationLine: settled ? 'line-through' : 'none',
          }}
        >
          {formatMoney(remaining, debt.currency, { hidden: hide })}
        </Text>

        <ProgressBar value={percent(debt.paid, debt.amount) / 100} color={accent} />
        <Text
          style={{
            color: theme.muted,
            fontSize: 12,
            textAlign: alignText,
            writingDirection: writingDir,
          }}
        >
          {t('debts.paidOf', { paid: formatMoney(debt.paid, debt.currency, { hidden: hide }), total: formatMoney(debt.amount, debt.currency, { hidden: hide }) })}
          {settled ? t('debts.settled') : ''}
        </Text>

        {debt.dueDate && status !== 'none' ? (
          <View style={{ ...rowStyle, alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text
              style={{
                color: theme.muted,
                fontSize: 11.5,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              🗓️ {t('debts.dueTime')}: {dayLabel(debt.dueDate, locale)}
            </Text>
            <View
              style={{
                paddingVertical: 2,
                paddingHorizontal: 8,
                borderRadius: 999,
                backgroundColor: `${statusColor(status)}1F`,
              }}
            >
              <Text style={{ color: statusColor(status), fontSize: 10.5, fontWeight: '900', writingDirection: writingDir }}>
                {t(`debts.status.${status}`)}
              </Text>
            </View>
          </View>
        ) : null}

        {debt.note ? (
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

        <Btn
          label={t('common.edit')}
          icon="✏️"
          onPress={() => router.push({ pathname: '/debt-form', params: { id: debt.id } })}
        />

        <View style={{ ...rowStyle, alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          {!settled ? (
            <Pressable onPress={() => setDebtReminder(debt)} disabled={busy} hitSlop={8}>
              <Text
                style={{
                  color: theme.primary,
                  fontSize: 12,
                  fontWeight: '800',
                  textAlign: alignText,
                  writingDirection: writingDir,
                  opacity: busy ? 0.5 : 1,
                }}
              >
                {hasReminder ? `🔕 ${t('debts.reminderCancel')}` : `🔔 ${t('debts.setReminder')}`}
              </Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => archiveDebt(debt)} hitSlop={8}>
              <Text
                style={{
                  color: theme.primary,
                  fontSize: 12,
                  fontWeight: '800',
                  textAlign: alignText,
                  writingDirection: writingDir,
                }}
              >
                🗄️ {t('debts.archiveBtn')}
              </Text>
            </Pressable>
          )}
          <Pressable onPress={() => exportPersonPdf(debt.person)} hitSlop={8}>
            <Text
              style={{
                color: theme.primary,
                fontSize: 12,
                fontWeight: '800',
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              🧾 {t('pdf.debts')}
            </Text>
          </Pressable>
        </View>
      </Card>
    );
  };

  const header = (
    <Header
      title={t('debts.title')}
      subtitle={t('debts.subtitle')}
      right={
        <Pressable
          onPress={() => router.push({ pathname: '/debt-form', params: { direction } })}
          accessibilityRole="button"
          accessibilityLabel={t('common.add')}
          style={{
            width: 48,
            height: 48,
            borderRadius: 999,
            backgroundColor: theme.primary,
            borderWidth: 1,
            borderColor: theme.cardBorder ?? theme.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: theme.onPrimary, fontSize: 20, fontWeight: '800' }}>+</Text>
        </Pressable>
      }
    />
  );

  const segmented = (
    <Segmented
      value={direction}
      onChange={setDirection}
      options={[
        { value: 'owed', label: t('debts.owed') },
        { value: 'owing', label: t('debts.owing') },
      ]}
    />
  );

  const totalCard = (
    <Card style={{ gap: 6 }}>
      <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
        {t('debts.totalRemaining', { who: isOwed ? t('debts.owed') : t('debts.owing') })}
      </Text>
      <Text
        style={{
          color: accent,
          fontSize: 24,
          fontWeight: '900',
          textAlign: alignText,
          writingDirection: writingDir,
        }}
      >
        {formatMoney(totalSyp, 'SYP', { hidden: hide })}
      </Text>
      <Text
        style={{
          color: accent,
          fontSize: 16,
          fontWeight: '800',
          textAlign: alignText,
          writingDirection: writingDir,
        }}
      >
        {formatMoney(totalUsd, 'USD', { hidden: hide })}
      </Text>
    </Card>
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
        ⏰ {t('debts.reminderNote')}
      </Text>
    ) : null;

  const listBlock =
    list.length === 0 ? (
      <Card>
        <Empty
          emoji="🤝"
          text={isOwed ? t('debts.emptyOwed') : t('debts.emptyOwing')}
          hint={t('debts.emptyHint')}
        />
      </Card>
    ) : (
      <>{list.map((debt) => debtCard(debt))}</>
    );

  const addBtn = (
    <Btn
      label={isOwed ? t('debts.addOwed') : t('debts.addOwing')}
      icon="＋"
      variant="soft"
      onPress={() => router.push({ pathname: '/debt-form', params: { direction } })}
    />
  );

  const archivedBlock =
    archivedList.length > 0 ? (
      <>
        <SectionTitle>{t('debts.archivedTitle')}</SectionTitle>
        {archivedList.map((debt) => (
          <Card key={debt.id}>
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
                {debt.person} · {formatMoney(debtRemaining(debt.paid, debt.amount), debt.currency, { hidden: hide })}
              </Text>
              <Pressable onPress={() => setDebtArchived(debt.id, false)} hitSlop={6}>
                <Text
                  style={{
                    color: theme.primary,
                    fontSize: 11.5,
                    fontWeight: '800',
                    writingDirection: writingDir,
                  }}
                >
                  {t('debts.restore')}
                </Text>
              </Pressable>
            </View>
          </Card>
        ))}
      </>
    ) : null;

  // لوحي موسّع: عمودان — الأشخاص في جهة البداية (42%) والتفاصيل بعدها (58%)
  if (isMasterDetail) {
    return (
      <ResponsiveNavigation>
        <MasterDetailView
          master={
            <PaneScroll>
              {header}
              {segmented}
              {totalCard}
              <SectionTitle>{t('debts.people', { n: list.length })}</SectionTitle>
              {reminderHint}
              {listBlock}
              {addBtn}
              {archivedBlock}
            </PaneScroll>
          }
          detail={
            <PaneScroll>
              {selectedDebt ? (
                debtDetail(selectedDebt)
              ) : (
                <MasterDetailPlaceholder
                  emoji="🤝"
                  text={t('masterDetail.debtEmpty')}
                  hint={t('masterDetail.emptyHint')}
                />
              )}
            </PaneScroll>
          }
        />
      </ResponsiveNavigation>
    );
  }

  // هاتف / أي عرض < 768dp: الشاشة كما هي حرفياً (الشريط السفلي أو Rail مطوي فقط)
  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1 }}>
        <Screen>
          {header}
          {segmented}
          {totalCard}
          <SectionTitle>{t('debts.people', { n: list.length })}</SectionTitle>
          {reminderHint}
          {listBlock}
          {addBtn}
          {archivedBlock}
        </Screen>
        <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
