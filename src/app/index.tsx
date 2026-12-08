import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { router, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { TabBar } from '../components/TabBar';
import { Logo } from '../components/Logo';
import { Card, Empty, Screen, SectionTitle, Divider, useTheme, cardShadow } from '../components/ui';
import { RateCard } from '../components/RateCard';
import { QuickTemplatesBar } from '../components/QuickTemplatesBar';
import { budgetRows } from '../lib/selectors';
import { recurringDue } from '../lib/recurring';
import { debtsDueSoon, nettingPairs } from '../lib/netting';
import { currencyExposure, fxSensitivity } from '../lib/exposure';
import { formatMoney, formatNumber, fromSypMinor, rateQuote } from '../lib/money';
import { isolateBidi } from '../lib/rtl';
import {
  accountName,
  categoryById,
  groupByDay,
  monthKey,
  monthTotals,
  totalWealth,
} from '../lib/selectors';
import type { Tx } from '../lib/types';
import { useStore } from '../lib/store';
import { bootTarget } from '../lib/boot';
import { useI18n } from '../lib/i18n';
import { listProfiles, getActiveProfileId, getActiveUser } from '../lib/profiles';

function TxRow({ tx, onPress }: { tx: Tx; onPress: () => void }) {
  const theme = useTheme();
  const { align: alignText, row: dirRow } = useDir();
  const db = useStore().db;
  const { t, locale } = useI18n();
  const txHidden = db.settings.hideAmounts === true;
  const category = tx.kind === 'transfer' ? undefined : categoryById(db, tx.categoryId);

  const title =
    tx.kind === 'transfer' ? t('home.kind.transfer') : (category?.name ?? (tx.kind === 'income' ? t('home.kind.income') : t('home.kind.expense')));
  const emoji = tx.kind === 'transfer' ? '🔁' : (category?.emoji ?? '📦');
  const accent =
    tx.kind === 'income' ? theme.income : tx.kind === 'expense' ? theme.expense : theme.transfer;
  const soft =
    tx.kind === 'income'
      ? theme.incomeSoft
      : tx.kind === 'expense'
        ? theme.expenseSoft
        : theme.primarySoft;
  const sign = tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : '';

  const subtitle =
    tx.kind === 'transfer'
      ? `${accountName(db, tx.accountId)} ← ${accountName(db, tx.toAccountId)}`
      : accountName(db, tx.accountId);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: dirRow,
        alignItems: 'center',
        gap: 11,
        paddingVertical: 9,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 14,
          backgroundColor: soft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 18 }}>{emoji}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14.5, textAlign: alignText }}>
          {title}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }} numberOfLines={1}>
          {subtitle}
          {tx.note ? ` · ${tx.note}` : ''}
        </Text>
      </View>
      <Text style={{ color: accent, fontWeight: '900', fontSize: 14.5 }}>
        {sign}
        {formatMoney(tx.amount, tx.currency, { hidden: txHidden })}
      </Text>
    </Pressable>
  );
}

function QuickAction({
  emoji,
  label,
  tint,
  soft,
  onPress,
}: {
  emoji: string;
  label: string;
  tint: string;
  soft: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { align: alignText } = useDir();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          flex: 1,
          alignItems: 'center',
          gap: 7,
          paddingVertical: 13,
          borderRadius: 18,
          backgroundColor: theme.card,
          borderWidth: 1,
          borderColor: theme.border,
          opacity: pressed ? 0.75 : 1,
        },
        cardShadow(theme),
      ]}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 13,
          backgroundColor: soft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 17, color: tint }}>{emoji}</Text>
      </View>
      <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * هل عُرض منتقي المستخدمين/المساحات في هذه الجلسة؟
 * يمنع حلقة التنقل: الإقلاع يوجّه إلى `/profiles` عند وجود أكثر من مساحة،
 * وبعد التبديل تعود الرئيسية فتُوجَّه إليه من جديد بلا نهاية. نعرضه مرة واحدة
 * في الجلسة، وبعدها تبقى الرئيسية هي الوجهة دائماً.
 */
let selectorShownThisSession = false;

export default function HomeScreen() {
  const { align: alignText, row: dirRow } = useDir();
  const { t, locale } = useI18n();
  const { db, theme, ready, profileCount } = useStore();
  const hide = db.settings.hideAmounts === true;
  const wealth = totalWealth(db);

  // أول استعمال: توجيه مبكر لشاشة الترحيب — فقط بعد اكتمال التحميل من القرص.
  // نُبعّد فقط عن الرئيسية (onboarding/profiles) ولا نعيد التوجيه إلى '/' أبداً —
  // إعادة التوجيه إلى الرئيسية وهي معروضة هي سبب حلقة التنقل والشاشة السوداء.
  const redirectTarget = React.useMemo(() => {
    const target = bootTarget(db, profileCount);
    if (target === '/profiles' && selectorShownThisSession) return '/';
    return target;
  }, [db, profileCount]);
  React.useEffect(() => {
    if (!ready || redirectTarget === '/') return;
    if (redirectTarget === '/profiles') selectorShownThisSession = true;
    router.replace(redirectTarget);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, redirectTarget]);

  /**
   * شارة «المستخدم · المساحة» النشِطة — قراءة محلية فقط (بلا أي تعديل على المتجر).
   * تُحدَّث عند كل تركيز للشاشة (العودة من منتقي المساحات) وعند تغيّر عدد المساحات.
   */
  const [identity, setIdentity] = React.useState<{ user: string | null; space: string | null }>({
    user: null,
    space: null,
  });
  useFocusEffect(
    React.useCallback(() => {
      let alive = true;
      Promise.all([getActiveUser(), listProfiles(), getActiveProfileId()])
        .then(([activeUser, profiles, activeId]) => {
          if (!alive) return;
          const active = profiles.find((space) => space.id === activeId) ?? profiles[0];
          setIdentity({ user: activeUser?.name ?? null, space: active?.name ?? null });
        })
        .catch(() => {
          if (alive) setIdentity({ user: null, space: null });
        });
      return () => {
        alive = false;
      };
    }, [ready, profileCount])
  );
  const identityLabel =
    identity.user && identity.space
      ? `${identity.user} · ${identity.space}`
      : identity.space ?? identity.user;
  const totals = monthTotals(db, monthKey(new Date()));
  const groups = groupByDay([...db.txs].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 80), locale);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 11 }}>
          <View style={{ borderRadius: 15, overflow: 'hidden' }}>
            <Logo size={42} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900', textAlign: alignText }}>
              {t('home.title')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
              {t('home.tagline')}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/settings')}
            style={{
              width: 40,
              height: 40,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 17 }}>⚙️</Text>
          </Pressable>
        </View>

        {/* شارة «المستخدم · المساحة» — نقرة واحدة تفتح مدير المستخدمين والمساحات (القفل بالبصمة هناك) */}
        <View style={{ flexDirection: dirRow, alignItems: 'center' }}>
          <Pressable
            onPress={() => router.push('/profiles')}
            accessibilityRole="button"
            accessibilityLabel={t('home.manageUsers')}
            hitSlop={8}
            style={({ pressed }) => ({
              flexDirection: dirRow,
              alignItems: 'center',
              gap: 7,
              paddingVertical: 7,
              paddingHorizontal: 12,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ fontSize: 12 }}>👤</Text>
            <Text
              numberOfLines={1}
              style={{ color: theme.primary, fontWeight: '900', fontSize: 12.5, maxWidth: 188 }}
            >
              {identityLabel ?? t('profiles.title')}
            </Text>
            <View style={{ width: 1, height: 11, backgroundColor: theme.border }} />
            <Text style={{ color: theme.muted, fontWeight: '700', fontSize: 11 }}>
              {t('home.switchSpace')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '800' }}>‹</Text>
          </Pressable>
        </View>

        <LinearGradient
          colors={theme.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            { borderRadius: 26, padding: 20, gap: 4, overflow: 'hidden' },
            cardShadow(theme),
          ]}
        >
          <View
            style={{
              position: 'absolute',
              width: 230,
              height: 230,
              borderRadius: 999,
              backgroundColor: theme.headerCard,
              top: -110,
              left: -70,
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: 200,
              height: 200,
              borderRadius: 999,
              backgroundColor: theme.headerCardAlt,
              bottom: -120,
              right: -40,
            }}
          />

          <View style={{ flexDirection: dirRow, alignItems: 'center' }}>
            <Text style={{ color: theme.onHeaderMuted, fontSize: 12.5, flex: 1, textAlign: alignText }}>
              {t('home.total')}
            </Text>
            <View
              style={{
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: theme.headerCard,
              }}
            >
              <Text style={{ color: theme.onHeader, fontSize: 10.5, fontWeight: '800' }}>
                {t('home.accountsCount', { n: db.accounts.filter((account) => !account.archived).length })}
              </Text>
            </View>
          </View>

          <Text
            style={{
              color: theme.onHeader,
              fontSize: 31,
              fontWeight: '900',
              textAlign: alignText,
              marginTop: 2,
            }}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatMoney(wealth.syp, 'SYP', { hidden: hide })}
          </Text>
          <Text style={{ color: theme.onHeader, fontSize: 14.5, textAlign: alignText }}>
            ≈ {formatMoney(wealth.usd, 'USD', { hidden: hide })}
          </Text>

          <View style={{ flexDirection: dirRow, gap: 8, marginTop: 10 }}>
            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: theme.headerCard,
              }}
            >
              <Text style={{ color: theme.onHeader, fontSize: 10.5, fontWeight: '700' }}>
                {t('home.marketBuy', { buy: rateQuote(db.settings, 'USD').buy || '—', sell: rateQuote(db.settings, 'USD').sell || '—' })}
              </Text>
            </View>
            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: theme.headerCard,
              }}
            >
              <Text style={{ color: theme.onHeader, fontSize: 10.5, fontWeight: '700' }}>
                {t('home.official', { buy: rateQuote(db.settings, 'USD', 'official').buy || '—' })}
              </Text>
            </View>
          </View>
        </LinearGradient>

        <View style={{ flexDirection: dirRow, gap: 10 }}>
          <QuickAction
            emoji="➖"
            label={t('home.expense')}
            tint={theme.expense}
            soft={theme.expenseSoft}
            onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })}
          />
          <QuickAction
            emoji="➕"
            label={t('home.income')}
            tint={theme.income}
            soft={theme.incomeSoft}
            onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'income' } })}
          />
          <QuickAction
            emoji="🔁"
            label={t('home.transfer')}
            tint={theme.transfer}
            soft={theme.primarySoft}
            onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'transfer' } })}
          />
        </View>

        {/* شريط القوالب السريعة: تسجيل الحركة المتكررة بضغطة واحدة */}
        <QuickTemplatesBar />

        {/* بطاقة أسعار الصرف المضغوطة — بعد الأرصدة والإجراءات السريعة مباشرة،
            فتبقى البطاقة المتدرّجة وإجراءاتها داخل أول شاشة. الحاسبة مطويّة افتراضياً. */}
        <RateCard />

        <Card style={{ paddingVertical: 14 }}>
          <View style={{ flexDirection: dirRow, alignItems: 'center' }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                {t('home.monthIncome')}
              </Text>
              <Text style={{ color: theme.income, fontWeight: '900', fontSize: 15, textAlign: alignText }}>
                {formatMoney(totals.income, 'SYP', { hidden: hide })}
              </Text>
              <Text style={{ color: theme.income, fontWeight: '700', fontSize: 12, textAlign: alignText }}>
                {formatMoney(fromSypMinor(totals.income, 'USD', db.settings), 'USD', { hidden: hide })}
              </Text>
            </View>
            <View style={{ width: 1, height: 52, backgroundColor: theme.border }} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                {t('home.monthExpense')}
              </Text>
              <Text style={{ color: theme.expense, fontWeight: '900', fontSize: 15, textAlign: alignText }}>
                {formatMoney(totals.expense, 'SYP', { hidden: hide })}
              </Text>
              <Text style={{ color: theme.expense, fontWeight: '700', fontSize: 12, textAlign: alignText }}>
                {formatMoney(fromSypMinor(totals.expense, 'USD', db.settings), 'USD', { hidden: hide })}
              </Text>
            </View>
          </View>
        </Card>

        {budgetRows(db).length > 0 ? (
          <Pressable onPress={() => router.push('/budgets')}>
            <Card
              style={{
                paddingVertical: 12,
                marginTop: 10,
                borderWidth: 1,
                borderColor: budgetRows(db).some((r) => r.level === 'over')
                  ? theme.expense
                  : budgetRows(db).some((r) => r.level === 'warn')
                    ? theme.transfer
                    : theme.border,
              }}
            >
              <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16 }}>🧮</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText }}>
                    {t('budgets.strip')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                    {t('budgets.stripSummary', {
                      over: budgetRows(db).filter((r) => r.level === 'over').length,
                      warn: budgetRows(db).filter((r) => r.level === 'warn').length,
                    })}
                  </Text>
                </View>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 16 }}>‹</Text>
              </View>
            </Card>
          </Pressable>
        ) : null}

        {currencyExposure(db).rows.length > 0 ? (
          <Card style={{ marginTop: 10 }}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13.5, textAlign: alignText }}>
              {t('exposure.title')}
            </Text>
            {currencyExposure(db).rows
              .filter((r) => r.currency !== 'SYP')
              .map((r) => {
                const pct = Math.round(r.share * 100);
                const sens = fxSensitivity(db, r.currency);
                // عزل ثنائي الاتجاه (LRI/PDI): كل جزء رقمي/لاتيني يُغلَّف كي لا يعيد
                // محرّك bidi ترتيبه داخل الجملة العربية. كانت العبارة تظهر مشوّهة
                // بهذا الشكل: «ل.س / 0 ل.س ل.س 0 :±10% USD» بسبب خلط الاتجاهات
                // وتكرار رمز العملة (formatMoney يحمل «ل.س» والقالب يضيفها ثانية).
                const shareText = t('exposure.share', {
                  cur: isolateBidi(r.currency),
                  pct: isolateBidi(String(pct)),
                });
                const impactText = t('exposure.impact', {
                  cur: isolateBidi(r.currency),
                  up: isolateBidi(hide ? '••••' : formatNumber(sens.up, 'SYP')),
                  down: isolateBidi(hide ? '••••' : formatNumber(sens.down, 'SYP')),
                });
                return (
                  <View key={r.currency} style={{ marginTop: 8 }}>
                    <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>
                      {shareText} · {impactText}
                    </Text>
                    <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.cardAlt, marginTop: 4, overflow: 'hidden' }}>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.gold, width: `${Math.max(2, pct)}%` }} />
                    </View>
                  </View>
                );
              })}
            <Text style={{ color: theme.muted, fontSize: 11, marginTop: 8, textAlign: alignText }}>
              {t('exposure.total', {
                amt: isolateBidi(
                  formatMoney(currencyExposure(db).totalSypMinor, 'SYP', {
                    hidden: db.settings.hideAmounts === true,
                  }),
                ),
              })}
            </Text>
          </Card>
        ) : null}

        {debtsDueSoon(db).length > 0 ? (
          <Pressable onPress={() => router.push('/debts')}>
            <Card style={{ paddingVertical: 12, marginTop: 10, borderWidth: 1, borderColor: theme.expense }}>
              <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16 }}>🤝</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText }}>
                    {t('debts.dueTitle')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                    {debtsDueSoon(db)
                      .map(({ debt, daysLeft }) => (daysLeft < 0 ? t('debts.overdue', { person: debt.person }) : `${debt.person} · ${t('debts.inDays', { n: daysLeft })}`))
                      .join(' · ')}
                  </Text>
                </View>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 16 }}>‹</Text>
              </View>
            </Card>
          </Pressable>
        ) : null}

        {nettingPairs(db).length > 0 ? (
          <Pressable onPress={() => router.push('/debts')}>
            <Card style={{ paddingVertical: 12, marginTop: 10 }}>
              <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16 }}>⚖️</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText }}>
                    {t('netting.title')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                    {nettingPairs(db)
                      .slice(0, 3)
                      .map(({ person, netSypMinor }) =>
                        netSypMinor > 0
                          ? `${person}: +${formatMoney(netSypMinor, 'SYP', { hidden: db.settings.hideAmounts === true })}`
                          : `${person}: ${formatMoney(netSypMinor, 'SYP', { hidden: db.settings.hideAmounts === true })}`,
                      )
                      .join(' · ')}
                  </Text>
                </View>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 16 }}>‹</Text>
              </View>
            </Card>
          </Pressable>
        ) : null}

        <Pressable onPress={() => router.push('/recurring')}>
            <Card
              style={{
                paddingVertical: 12,
                marginTop: 10,
                borderWidth: 1,
                borderColor: theme.transfer,
              }}
            >
              <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16 }}>🔁</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText }}>
                    {recurringDue(db).length > 0 ? t('recurring.dueTitle') : t('recurring.title')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                    {recurringDue(db).length > 0
                      ? recurringDue(db)
                          .map((r) => r.name)
                          .join(' · ')
                      : t('recurring.manageHint')}
                  </Text>
                </View>
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 16 }}>‹</Text>
              </View>
            </Card>
          </Pressable>

        <SectionTitle
          right={
            <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 12 }}>
              <Pressable onPress={() => router.push('/transactions')}>
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '800' }}>{t('txList.open')}</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/reports')}>
                <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '800' }}>{t('home.reportsLink')}</Text>
              </Pressable>
            </View>
          }
        >
          {t('home.recentTxs')}
        </SectionTitle>

        {groups.length === 0 ? (
          <Card>
            <Empty
              emoji="🧾"
              text={t('home.noTxs')}
              hint={t('home.noTxsHint')}
            />
          </Card>
        ) : (
          groups.map((group) => (
            <Card key={group.day} style={{ paddingVertical: 8, paddingHorizontal: 14 }}>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 11.5,
                  fontWeight: '800',
                  textAlign: alignText,
                  paddingVertical: 4,
                }}
              >
                {group.label}
              </Text>
              {group.txs.map((tx, index) => (
                <View key={tx.id}>
                  {index > 0 ? <Divider /> : null}
                  <TxRow
                    tx={tx}
                    onPress={() => router.push({ pathname: '/tx-edit', params: { id: tx.id } })}
                  />
                </View>
              ))}
            </Card>
          ))
        )}

        <View style={{ alignItems: 'center', gap: 4, marginTop: 6 }}>
          <Logo size={22} withBackground={false} />
          <Text style={{ color: theme.muted, fontSize: 10.5 }}>{t('home.footer')}</Text>
        </View>
      </Screen>
      <TabBar />
    </View>
  );
}
