import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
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
  useTheme,
} from '../components/ui';
import { formatMoney, fromSypMinor, percent, toSypMinor } from '../lib/money';
import { debtRemaining } from '../lib/selectors';
import { debtPersonHtml } from '../lib/export';
import { sharePdf } from '../lib/share';
import { confirmPdfReveal } from '../lib/pdf-guard';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import type { DebtDirection } from '../lib/types';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

export default function DebtsScreen() {
  const { align: alignText, row: dirRow, isRTL } = useDir();
  const { db, theme, setDebtArchived } = useStore();
  const { t, locale } = useI18n();
  const router = useRouter();
  const [direction, setDirection] = useState<DebtDirection>('owed');
  const hide = db.settings.hideAmounts === true;

  /**
   * اتجاه الكتابة الصريح للنصوص: يمنع bidi من إعادة ترتيب المبالغ والأرقام
   * والتواريخ داخل الجملة العربية، ويتبع لغة الواجهة المختارة لا لغة الهاتف.
   */
  const writingDir = isRTL ? ('rtl' as const) : ('ltr' as const);

  /** كشف ديون شخص واحد PDF — بسعر اليوم مع تاريخ ومصدر السعر في تذييل الكشف */
  const exportPersonPdf = (person: string) => {
    confirmPdfReveal(hide, t, () => {
      void (async () => {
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
    });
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

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header
          title={t("debts.title")}
          subtitle={t("debts.subtitle")}
          right={
            <Pressable
              onPress={() =>
                router.push({ pathname: '/debt-form', params: { direction } })
              }
              style={{
                width: 38,
                height: 38,
                borderRadius: 999,
                backgroundColor: theme.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.onPrimary, fontSize: 20, fontWeight: '800' }}>+</Text>
            </Pressable>
          }
        />

        <Segmented
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'owed', label: t('debts.owed') },
            { value: 'owing', label: t('debts.owing') },
          ]}
        />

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

        <SectionTitle>{t('debts.people', { n: list.length })}</SectionTitle>

        {list.length === 0 ? (
          <Card>
            <Empty
              emoji="🤝"
              text={isOwed ? t('debts.emptyOwed') : t('debts.emptyOwing')}
              hint={t('debts.emptyHint')}
            />
          </Card>
        ) : (
          list.map((debt) => {
            const remaining = debtRemaining(debt.paid, debt.amount);
            const settled = remaining === 0;
            return (
              <Pressable
                key={debt.id}
                onPress={() => router.push({ pathname: '/debt-form', params: { id: debt.id } })}
              >
                <Card style={{ gap: 8 }}>
                  <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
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
                  {settled ? (
                    <Pressable onPress={() => setDebtArchived(debt.id, true)} hitSlop={6}>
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
          })
        )}

        <Btn
          label={isOwed ? t('debts.addOwed') : t('debts.addOwing')}
          icon="＋"
          variant="soft"
          onPress={() => router.push({ pathname: '/debt-form', params: { direction } })}
        />

        {archivedList.length > 0 ? (
          <>
            <SectionTitle>{t('debts.archivedTitle')}</SectionTitle>
            {archivedList.map((debt) => (
              <Card key={debt.id}>
                <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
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
        ) : null}
      </Screen>
      <TabBar />
    </View>
  );
}
