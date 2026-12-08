import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import { Btn, Card, Empty, Header, Screen, SectionTitle, useTheme } from '../components/ui';
import { formatMoney, CURRENCIES } from '../lib/money';
import { accountBalance, sumAccountsIn } from '../lib/selectors';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

const KIND_LABEL: Record<string, string> = {
  cash: 'accounts.kind.cash',
  bank: 'accounts.kind.bank',
  wallet: 'accounts.kind.wallet',
};

export default function AccountsScreen() {
  const { align: alignText, row: dirRow, isRTL } = useDir();
  const { db, theme } = useStore();
  const { t, currencyLabel } = useI18n();
  const router = useRouter();
  const hide = db.settings.hideAmounts === true;
  const totalSyp = sumAccountsIn(db, 'SYP');
  const totalUsd = sumAccountsIn(db, 'USD');
  const activeAccounts = db.accounts.filter((account) => !account.archived);

  /**
   * اتجاه الكتابة الصريح لكل نص في الشاشة.
   * لازم بجانب المحاذاة: `textAlign` وحدها لا تمنع خوارزمية bidi من إعادة ترتيب
   * الأرقام والمصطلحات اللاتينية داخل السطر العربي (مثل «12,500 ل.س · SYP»).
   */
  const writingDir = isRTL ? ('rtl' as const) : ('ltr' as const);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header
          title={t('accounts.title')}
          subtitle={t('accounts.subtitle')}
          right={
            <Pressable
              onPress={() => router.push('/account-form')}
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

        {/* صف البطاقتين يتبع اتجاه الواجهة عبر useDir — لا 'row-reverse' مكتوب يدوياً */}
        <View style={{ flexDirection: dirRow, gap: 10 }}>
          <Card style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
              {t('accounts.totalSyp')}
            </Text>
            <Text
              style={{
                color: theme.text,
                fontSize: 17,
                fontWeight: '800',
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {formatMoney(totalSyp, 'SYP', { hidden: hide })}
            </Text>
          </Card>
          <Card style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
              {t('accounts.totalUsd')}
            </Text>
            <Text
              style={{
                color: theme.text,
                fontSize: 17,
                fontWeight: '800',
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {formatMoney(totalUsd, 'USD', { hidden: hide })}
            </Text>
          </Card>
        </View>

        <SectionTitle
          right={
            <Text style={{ color: theme.muted, fontSize: 12, writingDirection: writingDir }}>
              {t('accounts.count', { n: activeAccounts.length })}
            </Text>
          }
        >
          {t('accounts.section')}
        </SectionTitle>

        {activeAccounts.length === 0 ? (
          <Card>
            <Empty emoji="💳" text={t('accounts.empty')} hint={t('accounts.emptyHint')} />
          </Card>
        ) : (
          activeAccounts.map((account) => {
            const balance = accountBalance(db, account.id);
            const txs = db.txs.filter(
              (tx) => tx.accountId === account.id || tx.toAccountId === account.id
            ).length;
            return (
              <Pressable
                key={account.id}
                onPress={() => router.push({ pathname: '/account-form', params: { id: account.id } })}
              >
                <Card style={{ gap: 8 }}>
                  {/* الأيقونة أولاً ثم الاسم ثم الرصيد: الترتيب المنطقي كافٍ — Yoga يعكسه مع الجذر */}
                  <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontSize: 18 }}>
                      {account.kind === 'bank' ? '🏦' : account.kind === 'wallet' ? '📱' : '💵'}
                    </Text>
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
                      {account.name}
                    </Text>
                    <Text
                      style={{
                        color: balance < 0 ? theme.expense : theme.text,
                        fontWeight: '800',
                        fontSize: 15,
                        writingDirection: writingDir,
                      }}
                    >
                      {formatMoney(balance, account.currency, { hidden: hide })}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: theme.muted,
                      fontSize: 11.5,
                      textAlign: alignText,
                      writingDirection: writingDir,
                    }}
                  >
                    {t(KIND_LABEL[account.kind])} · {currencyLabel(account.currency)} ·{' '}
                    {t('accounts.txs', { n: txs })}
                  </Text>
                </Card>
              </Pressable>
            );
          })
        )}

        <Btn
          label={t('accounts.add')}
          icon="＋"
          variant="soft"
          onPress={() => router.push('/account-form')}
        />
      </Screen>
      <TabBar />
    </View>
  );
}
