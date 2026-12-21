import { ProtectedNotice } from '../components/ui';
import { inkHero, roseAction } from '../theme/design-tokens';
import { JadeCard, MotionPress } from '../components/JadeMotion';
import { hasAccountPayments } from '../lib/payment-integrity';
import { TransactionDetails, useTransactionSelection } from '../components/TransactionDetails';
import { KeyboardAwareModal } from '../components/KeyboardAwareModal';
import { subscribeAppLocked } from '../lib/lock-signal';
import { AppIcon, resolveAppIconName } from '../components/AppIcon';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/AppText';
import { useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import {
  AddButton,
  Btn,
  Card,
  Chip,
  CountText,
  Empty,
  Header,
  MoneyText,
  SectionTitle,
  Tag,
  radius,
  IconTile,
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
import { fromSypMinor, countLabel, moneyText, currencyShortOf, currencySymbolOf } from '../lib/money';
import { accountSummaries, sumAccountsIn } from '../lib/selectors';
import {
  appendAudit,
  archiveAccount,
  mergeAccounts,
  unarchiveAccount,
} from '../lib/account-operations';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import { SavingsSection } from '../components/SavingsSection';
import type { Account, Tx } from '../lib/types';

const KIND_LABEL: Record<string, string> = {
  cash: 'accounts.kind.cash',
  bank: 'accounts.kind.bank',
  wallet: 'accounts.kind.wallet',
};

const accountGlyph = (kind: string) =>
  kind === 'bank' ? 'landmark' : kind === 'wallet' ? 'wallet' : 'banknote';

/**
 * اسم معروض لحساب افتراضي: يُترجم فقط إن لم يعدّله المستخدم.
 * المنطق كله في `src/lib/default-names.ts` — استدعاء بلا نسخ.
 */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/**
 * قرص إجراء صغير (أرشفة/دمج/إلغاء أرشفة): إطار + خلفية من الثيم في الوضعين،
 * هدف لمس ≥ 40dp، ودور «زر» لقارئ الشاشة. الشكل فقط — النص والوظيفة كما هما.
 * `tone="danger"` للون المصروف الناعم، و`tone="soft"` للخلفية الرمادية العادية.
 */
function ActionPill({
  label,
  onPress,
  tone = 'soft',
}: {
  label: string;
  onPress: () => void;
  tone?: 'soft' | 'danger';
}) {
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  const danger = tone === 'danger';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        // 🎯 v3.9.2: هدف لمس 48dp (كان 40) — أرشفة/حذف/تعديل حساب
        minHeight: 48,
        minWidth: 48,
        justifyContent: 'center',
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: theme.cardBorder ?? theme.border,
        backgroundColor: theme.cardAlt,
        ...(danger && roseAction),
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={[
          textStyle,
          {
            /**
             * 🔷 4A-4: على سطح `cardAlt` يقيس الزمردي 4.39:1 (أقل من AA لنصّ
             * 12px عريض)، فصار النصّ المحايد `theme.text` (15:1) والتحذيري
             * `theme.expense` (5.54:1 على `expenseSoft`).
             */
            color: danger ? theme.expense : theme.text,
            fontSize: 12,
            fontWeight: '800',
            textAlign: 'center',
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Shared list with an inline landscape detail or a phone sheet. */
export default function AccountsScreen() {
  const [detailId, setDetailId] = useTransactionSelection();
  const { rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { db, theme, replaceDB, removeAccount } = useStore();
  const { t, currencyLabel, locale } = useI18n();
  const router = useRouter();
  const { isMasterDetail, isRail } = useResponsiveLayout();
  /** اسم الحساب المعروض — مترجم إن كان افتراضياً لم يعدّله المستخدم */
  const accountLabel = (account: Account): string =>
    shownName(account.id, account.name, locale);
  const hide = db.settings.hideAmounts === true;
  const summaries = React.useMemo(() => accountSummaries(db.accounts, db.txs), [db.accounts, db.txs]);
  const totalSyp = sumAccountsIn(db, 'SYP', summaries);
  const totalUsd = fromSypMinor(totalSyp, 'USD', db.settings);
  const activeAccounts = db.accounts.filter((account) => !account.archived);
  const archivedAccounts = db.accounts.filter((account) => account.archived === true);

  /** قسم «المؤرشفة» مطوي افتراضياً — الأرشيف لا يزاحم الحسابات العاملة */
  const [archivedOpen, setArchivedOpen] = useState(false);
  /** الحساب المصدر المفتوح للدمج (null = لا يوجد دمج جارٍ) */
  const [mergeSourceId, setMergeSourceId] = useState<string | null>(null);
  /**
   * 🔷 v4.0.0 / Phase 4A-4 — قائمة خيارات البطاقة (`⋮`).
   * أرشفة/دمج انتقلتا من أسفل البطاقة إلى قائمة مدمجة في زاويتها، فانخفض ارتفاع
   * البطاقة ولم يبقَ في الشاشة إلا زر `+ إضافة حساب` واحد.
   */
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeNotice, setMergeNotice] = useState<string | null>(null);
  /** الحساب المختار في اللوحة أو النافذة. */
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
   * اتجاه الكتابة الصريح لكل نص في الشاشة يأتي من `textStyle` في `useAppLayout()`
   * (لغة التطبيق) — لازم بجانب المحاذاة: `textAlign` وحدها لا تمنع خوارزمية bidi
   * من إعادة ترتيب الأرقام والمصطلحات اللاتينية داخل السطر العربي (مثل «12,500 ل.س · SYP»).
   */

  /** الحساب المختار — مشتقّ من القائمة المحمّلة (O(n) مرة واحدة، بلا قراءة جديدة) */
  const selectedAccount = selectedId
    ? activeAccounts.find((account) => account.id === selectedId) ?? null
    : isMasterDetail ? activeAccounts[0] ?? null : null;
  const currentId = selectedAccount?.id;
  const recent = React.useMemo(() => {
    const top: Tx[] = [];
    if (!currentId) return top;
    for (const tx of db.txs) {
      if (tx.accountId !== currentId && tx.toAccountId !== currentId) continue;
      const at = top.findIndex(item => tx.date.localeCompare(item.date) > 0);
      if (at >= 0) top.splice(at, 0, tx);
      else if (top.length < 5) top.push(tx);
      if (top.length > 5) top.pop();
    }
    return top;
  }, [db.txs, currentId]);

  const openMerge = (accountId: string) => {
    setMergeNotice(null);
    setMergeError(null);
    setMergeTargetId(null);
    setMergeSourceId(accountId);
    // على اللوحي: لوحة الدمج تظهر في عمود التفاصيل، فيجب أن يكون هذا الحساب مختاراً
    setSelectedId(accountId);
  };

  const closeMerge = () => {
    setMergeSourceId(null);
    setMergeTargetId(null);
    setMergeError(null);
  };

  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const closeDetails = () => {
    setMenuFor(null);
    setSelectedId(null);
    setConfirmRemoval(false);
  };
  React.useEffect(() => subscribeAppLocked(() => {
    setMenuFor(null);
    setSelectedId(null);
    setMergeSourceId(null);
    setMergeTargetId(null);
    setConfirmRemoval(false);
    setMergeNotice(null);
  }), []);

  const pressAccount = (account: Account) => {
    setSelectedId(account.id);
    setMenuFor(null);
    setConfirmRemoval(false);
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
    // المصدر اختفى بعد الدمج — لا نُبقي عمود التفاصيل معلّقاً على حساب غير موجود
    if (selectedId === mergeSource.id) setSelectedId(isMasterDetail ? mergeTarget.id : null);
    setMenuFor(null);
    closeMerge();
  };

  const accountCard = (account: Account) => {
    const { balance, count: txs } = summaries.get(account.id)!;
    const menuOpen = menuFor === account.id;
    const tone = account.currency === 'USD' ? 0 : account.currency === 'SYP' ? 1 : account.kind === 'bank' ? 2 : 3;
    const accent = [theme.primary, theme.transfer, theme.gold, theme.income][tone];
    const highlighted = isMasterDetail && selectedAccount?.id === account.id;
    return (
      <JadeCard mode={theme.name} selected={highlighted}
        style={[rowStyle, { alignItems: 'center', minHeight: 96, paddingVertical: 8, paddingHorizontal: 12 }]}>
        <View style={{ width: 4, height: '78%', backgroundColor: accent, borderRadius: 2 }} />
        <MotionPress onPress={() => pressAccount(account)} accessibilityRole="button"
          style={{ paddingHorizontal: 10, paddingVertical: 6, flex: 1, minWidth: 0, gap: 8 }}>
          <View style={[rowStyle, { gap: 9, alignItems: 'center' }]}>
            <IconTile name={accountGlyph(account.kind)} tone={tone} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[textStyle, { color: theme.text, fontSize: 16, fontWeight: '700' }]}>{accountLabel(account)}</Text>
              <Text style={[textStyle, { color: theme.muted, fontSize: 12, lineHeight: 20 }]}>
                {t(KIND_LABEL[account.kind])}{!hide && ' · ' + countLabel(txs, t('units.tx'), locale)}
              </Text>
            </View>
            <Text accessibilityLabel={currencyShortOf(account.currency)}
              style={{ color: accent, fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 4,
                borderRadius: 9, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.border }}>
              {account.currency}
            </Text>
          </View>
          <MoneyText amount={balance} currency={account.currency} hidden={hide} fitNumber align="end"
            textStyle={{ fontSize: isRail ? 23 : 21, fontWeight: '700' }} />
        </MotionPress>
        <Pressable accessibilityRole="button" accessibilityLabel={t('accounts.options')} accessibilityHint={accountLabel(account)}
          accessibilityState={{ expanded: menuOpen }}
          onPress={() => {
            setMenuFor(menuOpen ? null : account.id);
            setSelectedId(menuOpen ? null : account.id);
            setConfirmRemoval(false);
          }}
          style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
          <AppIcon name="ellipsis" size={18} color={theme.text} />
        </Pressable>
      </JadeCard>
    );
  };

  const mergePanel = () => (
    <KeyboardAwareModal visible presentation="sheet" title={t('accounts.mergeTitle')} onClose={closeMerge}>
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
        <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 8 }}>
          {mergeTargets.map((candidate) => (
            <Chip
              key={candidate.id}
              label={`${accountLabel(candidate)} · ${currencyLabel(candidate.currency)}`}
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
            source: accountLabel(mergeSource),
            target: accountLabel(mergeTarget),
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

      <View style={{ ...rowStyle, gap: 8 }}>
        <Btn
          small
          label={t('accounts.merge')}
          icon="arrow-right-left"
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
    </KeyboardAwareModal>
  );

  const accountDetail = (account: Account) => {
    const { balance, count } = summaries.get(account.id)!;
    return (
      <View style={{ gap: 14 }}>
        <SectionTitle right={<Tag label={account.currency} color={theme.primary} bg={theme.primarySoft} />}>
          {accountLabel(account)}
        </SectionTitle>
        <MoneyText amount={balance} currency={account.currency} hidden={hide} fitNumber
          textStyle={{ fontSize: 25, fontWeight: '600' }} />
        <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>
          {t(KIND_LABEL[account.kind])} · {currencyLabel(account.currency)}
          {!hide && ' · ' + t('accounts.txs', { n: count })}
        </Text>
        {!hide && <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>
          {t('accounts.form.opening', { sym: currencySymbolOf(account.currency) })} · {moneyText(account.opening, account.currency)}
        </Text>}
        <View style={[rowStyle, { gap: 10, flexWrap: 'wrap' }]}>
          <Btn label={t('common.edit')} icon="pencil" variant="soft" style={{ flexGrow: 1 }}
            onPress={() => {
              closeDetails();
              router.push({ pathname: '/account-form', params: { id: account.id } });
            }} />
          <Btn label={t('accounts.archive')} icon="archive" variant="soft" style={{ flexGrow: 1 }}
            onPress={() => {
              closeDetails();
              replaceDB(archiveAccount(db, account.id));
            }} />
        </View>
        {hasAccountPayments(db, account.id) ?
          <ProtectedNotice label={t('accounts.paymentProtected')} /> : <>
            <Btn label={t('accounts.merge')} icon="merge" variant="soft" onPress={() => openMerge(account.id)} />
            <Btn label={t('accounts.form.delete')} icon="trash2" variant="ghost" onPress={() => setConfirmRemoval(true)} />
          </>}
        <SectionTitle>{t('home.recentTxs')}</SectionTitle>
        {recent.map(tx => {
          const category = db.categories.find(c => c.id === tx.categoryId);
          const title = category ? shownName(category.id, category.name, locale) : t('home.kind.' + tx.kind);
          return (
            <Pressable key={tx.id} accessibilityRole="button" onPress={() => {
              closeDetails();
              setDetailId(tx.id);
            }} style={[rowStyle, { gap: 10, alignItems: 'center', minHeight: 66, borderTopWidth: 1, borderTopColor: theme.border }]}>
              <IconTile name={tx.kind === 'transfer' ? 'arrow-right-left' : resolveAppIconName(category?.emoji ?? 'shapes')} />
              <View style={{ flex: 1 }}>
                <Text style={[textStyle, { color: theme.text, fontSize: 15, fontWeight: '600' }]}>{title}</Text>
                <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>{tx.date.slice(0,10)}</Text>
              </View>
              <MoneyText amount={tx.amount} currency={tx.currency} hidden={hide} fitNumber align="end"
                style={{ maxWidth: '50%' }} forceSign={tx.kind === 'expense' ? '-' : tx.kind === 'income' ? '+' : undefined}
                color={tx.kind === 'expense' ? theme.expense : tx.kind === 'income' ? theme.income : theme.transfer}
                textStyle={{ fontSize: 15, fontWeight: '600' }} />
            </Pressable>
          );
        })}
      </View>
    );
  };

  const header = <Header title={t('accounts.title')} right={<AddButton onPress={() => router.push('/account-form')} label={t('accounts.add')} />} />;

  const totalsRow = (
    <JadeCard mode={theme.name} hero style={{ gap: 7 }}>
      <View style={[rowStyle, { alignItems: 'center', justifyContent: 'space-between', gap: 8 }]}>
        <Text style={[textStyle, { fontSize: 13, color: inkHero.secondary }]}>{t('accounts.totalBalance')}</Text>
        {!hide && <CountText count={activeAccounts.length} unit={t('units.account')} color={inkHero.secondary} textStyle={{fontSize:13}} />}
      </View>
      <MoneyText animate color={inkHero.ink} amount={totalSyp} currency="SYP" hidden={hide} fitNumber textStyle={{ fontSize: 30, fontWeight: '600' }} />
      <MoneyText amount={totalUsd} currency="USD" hidden={hide} color={inkHero.secondary} fitNumber
        textStyle={{ fontSize: 13, fontWeight: '600' }} />
    </JadeCard>
  );

  /** نتيجة آخر دمج: العدد المنقول + تأكيد الحفظ في سجل التدقيق */
  const mergeNoticeCard = mergeNotice && !hide ? (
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
        {mergeNotice}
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
  ) : null;

  const listBlock =
    activeAccounts.length === 0 ? (
      <Card>
        <Empty emoji="wallet" text={t('accounts.empty')} hint={t('accounts.emptyHint')} />
      </Card>
    ) : (
      <View style={{ gap: 10 }}>
        {activeAccounts.map(account => <React.Fragment key={account.id}>{accountCard(account)}</React.Fragment>)}
      </View>
    );



  /**
   * 💰 v4.0.0 / Phase 4A-2 — قسم «المدخرات والأهداف» مدمج داخل شاشة الحسابات:
   * بطاقة ملخّص موحّدة + قائمة الأهداف + إنشاء هدف + إيداع/سحب مباشر. المكوّن
   * نفسه يُستعمل في المسار الاحتياطي `/savings` فلا يتفرّع منطق الأهداف.
   * زر إضافة الهدف واحد فقط داخل القسم (لا تكرار مع أزرار إضافة الحساب).
   */
  const savingsBlock = <SavingsSection />;

  /** الأرشيف: مطوي افتراضياً، وفيه استرجاع بضغطة (لا حذف) */
  const archivedBlock =
    archivedAccounts.length > 0 ? (
      <>
        {/* طيّ الأرشيف: رأس قسم قابل للنقر — خلفية ناعمة وإطار كي يُقرأ كزر */}
        <Pressable
          onPress={() => setArchivedOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: archivedOpen }}
          style={({ pressed }) => ({
            paddingVertical: 6,
            paddingHorizontal: 12,
            borderRadius: radius.input,
            backgroundColor: theme.cardAlt,
            borderWidth: 1,
            borderColor: theme.cardBorder ?? theme.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <SectionTitle
            right={
              <AppIcon name={archivedOpen ? "chevron-up" : "chevron-down"} color={theme.muted} size={18} />
            }
          >
            {t('accounts.archivedTitle', { n: archivedAccounts.length })}
          </SectionTitle>
        </Pressable>

        {archivedOpen
          ? archivedAccounts.map((account) => (
              <Card key={account.id} style={{ gap: 8 }}>
                <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                  <AppIcon name={accountGlyph(account.kind)} color={theme.primary} size={22} />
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
                    {accountLabel(account)}
                  </Text>
                  <MoneyText
                    amount={summaries.get(account.id)!.balance}
                    currency={account.currency}
                    hidden={hide}
                    color={theme.muted}
                    textStyle={{ fontWeight: '800', fontSize: 13.5 }}
                  />
                </View>
                <View style={{ ...rowStyle, alignItems: 'center', gap: 14 }}>
                  <Tag
                    label={t('accounts.archived')}
                    color={theme.muted}
                    bg={theme.cardAlt}
                  />
                  <ActionPill
                    label={t('accounts.unarchive')}
                    onPress={() => replaceDB(unarchiveAccount(db, account.id))}
                  />
                </View>
              </Card>
            ))
          : null}
      </>
    ) : null;

  // Preserve the same list and savings subtree across every width.
    return (
      <ResponsiveNavigation>
        <MasterDetailView
          master={
            <PaneScroll>
              <View style={{ gap: 18, paddingBottom: 32 }}>
                {header}
                {totalsRow}
                {mergeNoticeCard}
                {listBlock}
                {savingsBlock}
                {archivedBlock}
              </View>
            </PaneScroll>
          }
          detail={
            <PaneScroll>
              {selectedAccount ? (
                <Card>{accountDetail(selectedAccount)}</Card>
              ) : (
                <MasterDetailPlaceholder
                  emoji="wallet"
                  text={t('masterDetail.accountEmpty')}
                  hint={t('masterDetail.emptyHint')}
                />
              )}
            </PaneScroll>
          }
        />
        {selectedAccount && !isMasterDetail && !mergeSource && !confirmRemoval ? (
          <KeyboardAwareModal visible presentation="sheet" title={t('accounts.options')} onClose={closeDetails}>
            {accountDetail(selectedAccount)}
          </KeyboardAwareModal>
        ) : null}
        {selectedAccount && confirmRemoval && !hasAccountPayments(db, selectedAccount.id) ? (
          <KeyboardAwareModal visible presentation="dialog" title={t('accounts.form.delete')} onClose={() => setConfirmRemoval(false)}>
            <Text style={[textStyle, { color: theme.text }]}>{accountLabel(selectedAccount)}</Text>
            <Text style={[textStyle, { color: theme.muted }]}>
              {t(summaries.get(selectedAccount.id)!.count > 0
                ? 'accounts.form.deleteWithTxs' : 'accounts.form.delete')}
            </Text>
            <Btn label={t('accounts.form.confirmDelete')} variant="danger" onPress={() => {
              removeAccount(selectedAccount.id);
              closeDetails();
            }} />
            <Btn label={t('common.cancel')} variant="soft" onPress={() => setConfirmRemoval(false)} />
          </KeyboardAwareModal>
        ) : null}
        {mergeSource ? mergePanel() : null}
        <TransactionDetails id={detailId} onClose={() => setDetailId(null)} />
      <TabBar />
      </ResponsiveNavigation>
    );
}
