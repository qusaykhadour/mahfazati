import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import {
  Btn,
  Card,
  Chip,
  Empty,
  Header,
  Screen,
  SectionTitle,
  Tag,
  useTheme,
} from '../components/ui';
import { formatMoney, CURRENCIES } from '../lib/money';
import { accountBalance, sumAccountsIn } from '../lib/selectors';
import {
  appendAudit,
  archiveAccount,
  mergeAccounts,
  unarchiveAccount,
} from '../lib/account-operations';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

const KIND_LABEL: Record<string, string> = {
  cash: 'accounts.kind.cash',
  bank: 'accounts.kind.bank',
  wallet: 'accounts.kind.wallet',
};

export default function AccountsScreen() {
  const { align: alignText, row: dirRow, isRTL } = useDir();
  const { db, theme, replaceDB } = useStore();
  const { t, currencyLabel } = useI18n();
  const router = useRouter();
  const hide = db.settings.hideAmounts === true;
  const totalSyp = sumAccountsIn(db, 'SYP');
  const totalUsd = sumAccountsIn(db, 'USD');
  const activeAccounts = db.accounts.filter((account) => !account.archived);
  const archivedAccounts = db.accounts.filter((account) => account.archived === true);

  /** قسم «المؤرشفة» مطوي افتراضياً — الأرشيف لا يزاحم الحسابات العاملة */
  const [archivedOpen, setArchivedOpen] = useState(false);
  /** الحساب المصدر المفتوح للدمج (null = لا يوجد دمج جارٍ) */
  const [mergeSourceId, setMergeSourceId] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeNotice, setMergeNotice] = useState<string | null>(null);

  const mergeSource = db.accounts.find((account) => account.id === mergeSourceId) ?? null;
  const mergeTarget = db.accounts.find((account) => account.id === mergeTargetId) ?? null;
  /** مرشّحو الدمج: نفس العملة، ليس المصدر نفسه، ونشط (غير مؤرشف) */
  const mergeTargets = mergeSource
    ? db.accounts.filter(
        (account) =>
          account.id !== mergeSource.id &&
          account.currency === mergeSource.currency &&
          account.archived !== true
      )
    : [];

  /**
   * اتجاه الكتابة الصريح لكل نص في الشاشة.
   * لازم بجانب المحاذاة: `textAlign` وحدها لا تمنع خوارزمية bidi من إعادة ترتيب
   * الأرقام والمصطلحات اللاتينية داخل السطر العربي (مثل «12,500 ل.س · SYP»).
   */
  const writingDir = isRTL ? ('rtl' as const) : ('ltr' as const);

  const openMerge = (accountId: string) => {
    setMergeNotice(null);
    setMergeError(null);
    setMergeTargetId(null);
    setMergeSourceId(accountId);
  };

  const closeMerge = () => {
    setMergeSourceId(null);
    setMergeTargetId(null);
    setMergeError(null);
  };

  /**
   * تنفيذ الدمج: الحساب المصدر يُسقط وحركاته كلها تنتقل للهدف (بلا فقدان).
   * `mergeAccounts` دالة نقية تُرجع قاعدة بيانات جديدة، لذا التغيير الوحيد على
   * المخزون هو `replaceDB`، ثم يُسجَّل التدقيق المشفّر بلا انتظار `void`.
   */
  const confirmMerge = () => {
    if (!mergeSource || !mergeTarget) return;
    const result = mergeAccounts(db, mergeSource.id, mergeTarget.id);
    if (!result.ok) {
      setMergeError(
        result.reason === 'currency-mismatch'
          ? t('accounts.mergeIncompatible')
          : t('accounts.mergeNoTarget')
      );
      return;
    }
    replaceDB(result.db);
    void appendAudit(result.audit);
    setMergeNotice(t('accounts.mergeDone', { n: result.movedTxs }));
    closeMerge();
  };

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

        {/* نتيجة آخر دمج: العدد المنقول + تأكيد الحفظ في سجل التدقيق */}
        {mergeNotice ? (
          <Card style={{ gap: 4 }}>
            <Text
              style={{
                color: theme.income,
                fontSize: 13.5,
                fontWeight: '800',
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              ✅ {mergeNotice}
            </Text>
            <Text
              style={{
                color: theme.muted,
                fontSize: 11.5,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {t('accounts.mergeHistory')}
            </Text>
          </Card>
        ) : null}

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
            const mergingThis = mergeSourceId === account.id;
            return (
              <React.Fragment key={account.id}>
                <Pressable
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
                    {/* إجراءات لكل حساب: أرشفة (إخفاء بلا حذف) أو دمج داخل حساب آخر */}
                    <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 16 }}>
                      <Pressable
                        onPress={() => {
                          closeMerge();
                          replaceDB(archiveAccount(db, account.id));
                        }}
                        hitSlop={8}
                      >
                        <Text
                          style={{
                            color: theme.primary,
                            fontSize: 11.5,
                            fontWeight: '800',
                            textAlign: alignText,
                            writingDirection: writingDir,
                          }}
                        >
                          🗄️ {t('accounts.archive')}
                        </Text>
                      </Pressable>
                      <Pressable onPress={() => openMerge(account.id)} hitSlop={8}>
                        <Text
                          style={{
                            color: theme.primary,
                            fontSize: 11.5,
                            fontWeight: '800',
                            textAlign: alignText,
                            writingDirection: writingDir,
                          }}
                        >
                          ⇄ {t('accounts.merge')}
                        </Text>
                      </Pressable>
                    </View>
                  </Card>
                </Pressable>

                {/* لوحة الدمج السفلية: هدف من نفس العملة، ثم تأكيد صريح */}
                {mergingThis ? (
                  <Card style={{ gap: 10 }}>
                    <Text
                      style={{
                        color: theme.text,
                        fontWeight: '800',
                        fontSize: 13.5,
                        textAlign: alignText,
                        writingDirection: writingDir,
                      }}
                    >
                      {t('accounts.mergeTitle')}
                    </Text>

                    {mergeTargets.length === 0 ? (
                      <Text
                        style={{
                          color: theme.expense,
                          fontSize: 12.5,
                          textAlign: alignText,
                          writingDirection: writingDir,
                        }}
                      >
                        {t('accounts.mergeNoTarget')}
                      </Text>
                    ) : (
                      <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 8 }}>
                        {mergeTargets.map((candidate) => (
                          <Chip
                            key={candidate.id}
                            label={`${candidate.name} · ${currencyLabel(candidate.currency)}`}
                            active={mergeTargetId === candidate.id}
                            onPress={() => {
                              setMergeTargetId(candidate.id);
                              setMergeError(null);
                            }}
                          />
                        ))}
                      </View>
                    )}

                    {mergeTarget && mergeSource ? (
                      <Text
                        style={{
                          color: theme.muted,
                          fontSize: 12.5,
                          lineHeight: 19,
                          textAlign: alignText,
                          writingDirection: writingDir,
                        }}
                      >
                        {t('accounts.mergeBody', {
                          source: mergeSource.name,
                          target: mergeTarget.name,
                        })}
                      </Text>
                    ) : null}

                    {mergeError ? (
                      <Text
                        style={{
                          color: theme.expense,
                          fontSize: 12.5,
                          fontWeight: '700',
                          textAlign: alignText,
                          writingDirection: writingDir,
                        }}
                      >
                        {mergeError}
                      </Text>
                    ) : null}

                    <View style={{ flexDirection: dirRow, gap: 8 }}>
                      <Btn
                        small
                        label={t('accounts.merge')}
                        icon="⇄"
                        disabled={!mergeTarget}
                        onPress={confirmMerge}
                        style={{ flex: 1 }}
                      />
                      <Btn
                        small
                        variant="ghost"
                        label={t('accounts.form.cancel')}
                        onPress={closeMerge}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </Card>
                ) : null}
              </React.Fragment>
            );
          })
        )}

        <Btn
          label={t('accounts.add')}
          icon="＋"
          variant="soft"
          onPress={() => router.push('/account-form')}
        />

        {/* الأرشيف: مطوي افتراضياً، وفيه استرجاع بضغطة (لا حذف) */}
        {archivedAccounts.length > 0 ? (
          <>
            <Pressable onPress={() => setArchivedOpen((open) => !open)} hitSlop={6}>
              <SectionTitle
                right={
                  <Text style={{ color: theme.muted, fontSize: 12, writingDirection: writingDir }}>
                    {archivedOpen ? '▴' : '▾'}
                  </Text>
                }
              >
                {t('accounts.archivedTitle', { n: archivedAccounts.length })}
              </SectionTitle>
            </Pressable>

            {archivedOpen
              ? archivedAccounts.map((account) => (
                  <Card key={account.id} style={{ gap: 8 }}>
                    <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                      <Text style={{ fontSize: 16 }}>
                        {account.kind === 'bank' ? '🏦' : account.kind === 'wallet' ? '📱' : '💵'}
                      </Text>
                      <Text
                        style={{
                          color: theme.muted,
                          fontWeight: '800',
                          fontSize: 14,
                          flex: 1,
                          textAlign: alignText,
                          writingDirection: writingDir,
                        }}
                      >
                        {account.name}
                      </Text>
                      <Text
                        style={{
                          color: theme.muted,
                          fontWeight: '800',
                          fontSize: 13.5,
                          writingDirection: writingDir,
                        }}
                      >
                        {formatMoney(accountBalance(db, account.id), account.currency, {
                          hidden: hide,
                        })}
                      </Text>
                    </View>
                    <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 14 }}>
                      <Tag
                        label={t('accounts.archived')}
                        color={theme.muted}
                        bg={theme.cardAlt}
                      />
                      <Pressable
                        onPress={() => replaceDB(unarchiveAccount(db, account.id))}
                        hitSlop={8}
                        style={{ flex: 1 }}
                      >
                        <Text
                          style={{
                            color: theme.primary,
                            fontSize: 11.5,
                            fontWeight: '800',
                            textAlign: alignText,
                            writingDirection: writingDir,
                          }}
                        >
                          ↩︎ {t('accounts.unarchive')}
                        </Text>
                      </Pressable>
                    </View>
                  </Card>
                ))
              : null}
          </>
        ) : null}
      </Screen>
      <TabBar />
    </View>
  );
}
