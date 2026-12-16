import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import {
  Btn,
  Card,
  Chip,
  CountText,
  Empty,
  Header,
  MoneyText,
  RoyalPanel,
  Screen,
  SectionTitle,
  Tag,
  radius,
  touch,
  useAppLayout,
  useRoyalInk,
  useTheme,
} from '../components/ui';
import {
  MasterDetailPlaceholder,
  MasterDetailView,
  PaneScroll,
  ResponsiveNavigation,
  useResponsiveLayout,
} from '../components/ResponsiveNavigation';
import { countLabel, moneyText, currencyShortOf, currencySymbolOf, CURRENCIES } from '../lib/money';
import { accountBalance, sumAccountsIn } from '../lib/selectors';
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
import type { Account } from '../lib/types';

const KIND_LABEL: Record<string, string> = {
  cash: 'accounts.kind.cash',
  bank: 'accounts.kind.bank',
  wallet: 'accounts.kind.wallet',
};

const KIND_EMOJI = (kind: string): string =>
  kind === 'bank' ? '🏦' : kind === 'wallet' ? '📱' : '💵';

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
        backgroundColor: danger ? theme.expenseSoft : theme.cardAlt,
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

/**
 * شاشة الحسابات.
 *
 * `v3.6.0`: على اللوحي (>= 768dp) تصبح Master-Detail — قائمة الحسابات 42% في جهة
 * البداية، وتفاصيل الحساب المختار 58% بعدها (الرصيد/النوع/العملة/الافتتاحي/عدد
 * الحركات + إجراءات التعديل والأرشفة والدمج). لوحة الدمج تنتقل إلى عمود التفاصيل
 * كي لا تُضغط داخل عمود القائمة الضيّق. تحت 768dp الشاشة كما هي حرفياً.
 */
export default function AccountsScreen() {
  const { rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { db, theme, replaceDB } = useStore();
  const { t, currencyLabel, locale } = useI18n();
  const router = useRouter();
  const { isMasterDetail } = useResponsiveLayout();
  /** اسم الحساب المعروض — مترجم إن كان افتراضياً لم يعدّله المستخدم */
  const accountLabel = (account: Account): string =>
    shownName(account.id, account.name, locale);
  const hide = db.settings.hideAmounts === true;
  /** ألوان النصّ فوق السطح الملكي (مصدر واحد من `useRoyalInk`) */
  const ink = useRoyalInk();
  const totalSyp = sumAccountsIn(db, 'SYP');
  const totalUsd = sumAccountsIn(db, 'USD');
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
  /** الحساب المعروض في عمود التفاصيل (وضع اللوحي فقط) */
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
    : null;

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

  /** اختيار حساب: لوحي ← عمود التفاصيل، هاتف ← شاشة النموذج كما كان */
  const pressAccount = (account: Account) => {
    if (isMasterDetail) {
      setSelectedId(account.id);
      return;
    }
    router.push({ pathname: '/account-form', params: { id: account.id } });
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
    if (selectedId === mergeSource.id) setSelectedId(mergeTarget.id);
    closeMerge();
  };

  /**
   * 💳 بطاقة حساب موحّدة الهوية مع بطاقة ملخّص المدخرات (Phase 4A-4):
   * نفس السطح الملكي (`RoyalPanel`)، ونفس الإطار الذهبي، وترويسة فيها شارة
   * العملة واسم الحساب، ثم الرصيد البارز، ثم عدّاد الحركات. إجراءات الأرشفة
   * والدمج صارت خلف زر `⋮` في زاوية البطاقة لا أسفلها (بطاقة أقصر بلا ازدحام).
   */
  const accountCard = (account: Account) => {
    const balance = accountBalance(db, account.id);
    const txs = db.txs.filter(
      (tx) => tx.accountId === account.id || tx.toAccountId === account.id
    ).length;
    const highlighted = isMasterDetail && selectedId === account.id;
    const menuOpen = menuFor === account.id;
    return (
      /*
       * 🔷 Phase 4B-8 — لا زرّ داخل زرّ.
       *
       * كان السطح الملكي كله داخل `Pressable` (فتح الحساب) وفي زاويته `Pressable`
       * آخر لقائمة `⋮`. على الويب يُصيَّر هذا `<button>` داخل `<button>`، فيطلق
       * React DOM التحذير: «button cannot contain a nested button» — وقد يعطّل
       * النقر على `⋮` في بعض المتصفحات.
       * الحلّ: الحاوية الخارجية `RoyalPanel` (View خالص)، والقائمة `⋮` مستقلة
       * تماماً في صفّ الترويسة، والجزء القابل للنقر للفتح `Pressable` منفصل يضمّ
       * اسم الحساب والرصيد والتفاصيل (لا يحيط بزرّ القائمة).
       */
      <RoyalPanel
        key={account.id}
        style={{
          gap: 8,
          // تمييز الحساب المختار على اللوحي: إطار أسمك (الذهبي هو هوية السطح)
          borderWidth: highlighted ? 3 : undefined,
        }}
      >
        {/* الترويسة: شارة العملة + اسم الحساب (زر مستقل) + قائمة الخيارات ⋮ */}
        <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
          <Tag
            label={currencyShortOf(account.currency)}
            color={ink.title}
            bg={ink.badgeBg}
            borderColor={theme.cardBorder ?? theme.border}
          />
          <Pressable
            onPress={() => pressAccount(account)}
            accessibilityRole="button"
            accessibilityLabel={accountLabel(account)}
            style={{ flex: 1, minWidth: 0, justifyContent: 'center', minHeight: touch.min }}
          >
            <Text
              style={{
                color: ink.figure,
                fontWeight: '900',
                fontSize: 15.5,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
              numberOfLines={1}
            >
              {accountLabel(account)}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMenuFor(menuOpen ? null : account.id)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('accounts.options')}
            accessibilityState={{ expanded: menuOpen }}
            style={{
              width: touch.min,
              height: touch.min,
              borderRadius: radius.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: ink.badgeBg,
              borderWidth: 1,
              borderColor: theme.cardBorder ?? theme.border,
            }}
          >
            <Text style={{ color: ink.figure, fontSize: 18, fontWeight: '900', textAlign: 'center', writingDirection: 'ltr' }}>
              ⋮
            </Text>
          </Pressable>
        </View>

        {/* كتلة الرصيد والتفاصيل: هدف الفتح الوحيد غير المتداخل */}
        <Pressable
          onPress={() => pressAccount(account)}
          accessibilityRole="button"
          accessibilityLabel={accountLabel(account)}
          style={{ gap: 8 }}
        >
          {/* الرصيد البارز — محايد اللون دائماً (Ink Charcoal / Ivory White)
              🔷 4B-5: `MoneyText` يضمن «45 ل.س» (الرقم أولاً) بنيوياً لا بـbidi. */}
          <MoneyText
            amount={balance}
            currency={account.currency}
            hidden={hide}
            color={ink.figure}
            fitNumber
            textStyle={{ fontSize: 26, fontWeight: '900' }}
          />

          <Text
            style={{
              color: ink.note,
              fontSize: 11.5,
              textAlign: alignText,
              writingDirection: writingDir,
            }}
          >
            {KIND_EMOJI(account.kind)} {t(KIND_LABEL[account.kind])} · {currencyLabel(account.currency)} ·{' '}
            {countLabel(txs, t('units.tx'), locale)}
          </Text>
        </Pressable>

        {menuOpen ? (
          <View style={{ ...rowStyle, alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <ActionPill
              label={`🗄️ ${t('accounts.archive')}`}
              onPress={() => {
                setMenuFor(null);
                closeMerge();
                replaceDB(archiveAccount(db, account.id));
                if (isMasterDetail && selectedId === account.id) setSelectedId(null);
              }}
            />
            <ActionPill
              label={`⇄ ${t('accounts.merge')}`}
              onPress={() => {
                setMenuFor(null);
                openMerge(account.id);
              }}
            />
          </View>
        ) : null}
      </RoyalPanel>
    );
  };

  /** لوحة الدمج السفلية: هدف من نفس العملة، ثم تأكيد صريح */
  const mergePanel = (source: Account) => (
    <Card key={`merge-${source.id}`} style={{ gap: 10 }}>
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
  );

  /**
   * عمود التفاصيل على اللوحي: ملخّص الحساب ومعه لوحة الدمج عند فتحها لهذا الحساب.
   * كل الأرقام عبر `formatMoney` باحترام `hideAmounts` — لا تسريب لأي مبلغ.
   */
  const accountDetail = (account: Account) => {
    const balance = accountBalance(db, account.id);
    const txs = db.txs.filter(
      (tx) => tx.accountId === account.id || tx.toAccountId === account.id
    ).length;
    return (
      <>
        <Card style={{ gap: 10 }}>
          <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 22, textAlign: 'center', writingDirection: writingDir }}>
              {KIND_EMOJI(account.kind)}
            </Text>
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
              {accountLabel(account)}
            </Text>
          </View>

          <MoneyText
            amount={balance}
            currency={account.currency}
            hidden={hide}
            color={theme.text}
            textStyle={{ fontSize: 26, fontWeight: '900' }}
          />

          <Text
            style={{
              color: theme.muted,
              fontSize: 12.5,
              textAlign: alignText,
              writingDirection: writingDir,
            }}
          >
            {t(KIND_LABEL[account.kind])} · {currencyLabel(account.currency)} ·{' '}
            {t('accounts.txs', { n: txs })}
          </Text>

          <Text
            style={{
              color: theme.muted,
              fontSize: 12,
              textAlign: alignText,
              writingDirection: writingDir,
            }}
          >
            {t('accounts.form.opening', { sym: currencySymbolOf(account.currency) })}:{' '}
            {moneyText(account.opening, account.currency, { hidden: hide })}
          </Text>

          <Btn
            label={t('common.edit')}
            icon="✏️"
            onPress={() => router.push({ pathname: '/account-form', params: { id: account.id } })}
          />

          <View style={{ ...rowStyle, alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {account.archived === true ? (
              <ActionPill
                label={`↩︎ ${t('accounts.unarchive')}`}
                onPress={() => replaceDB(unarchiveAccount(db, account.id))}
              />
            ) : (
              <>
                <ActionPill
                  label={`🗄️ ${t('accounts.archive')}`}
                  onPress={() => {
                    closeMerge();
                    replaceDB(archiveAccount(db, account.id));
                    setSelectedId(null);
                  }}
                />
                <ActionPill
                  label={`⇄ ${t('accounts.merge')}`}
                  onPress={() => openMerge(account.id)}
                />
              </>
            )}
          </View>
        </Card>

        {mergeSourceId === account.id ? mergePanel(account) : null}
      </>
    );
  };

  /**
   * 🔷 v4.0.0 / Phase 4A-4 — زر إضافة **واحد** فقط في الشاشة: الزر السفلي
   * الزمردي `＋ إضافة حساب`. أُزيل زر `+` الدائري من الترويسة كي لا يتكرّر
   * الإجراء نفسه مرتين، وبقيت الترويسة للعنوان وترس الإعدادات.
   */
  const header = <Header title={t('accounts.title')} subtitle={t('accounts.subtitle')} />;

  /** صف البطاقتين يتبع اتجاه الواجهة عبر rowStyle من useAppLayout — لا 'row-reverse' يدوياً */
  const totalsRow = (
    <View style={{ ...rowStyle, gap: 10 }}>
      <Card style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
          {t('accounts.totalSyp')}
        </Text>
        <MoneyText
          amount={totalSyp}
          currency="SYP"
          hidden={hide}
          color={theme.text}
          textStyle={{ fontSize: 17, fontWeight: '800' }}
        />
      </Card>
      <Card style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
          {t('accounts.totalUsd')}
        </Text>
        <MoneyText
          amount={totalUsd}
          currency="USD"
          hidden={hide}
          color={theme.text}
          textStyle={{ fontSize: 17, fontWeight: '800' }}
        />
      </Card>
    </View>
  );

  /** نتيجة آخر دمج: العدد المنقول + تأكيد الحفظ في سجل التدقيق */
  const mergeNoticeCard = mergeNotice ? (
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
  ) : null;

  const sectionTitle = (
    <SectionTitle
      right={
        /* 🔷 4B-5: «0 حساب» رقمٌ وكلمةٌ في كتلتين منفصلتين — لا عكس ولا التصاق */
        <CountText
          count={activeAccounts.length}
          unit={t('units.account')}
          color={theme.muted}
          textStyle={{ fontSize: 12 }}
        />
      }
    >
      {t('accounts.section')}
    </SectionTitle>
  );

  const listBlock =
    activeAccounts.length === 0 ? (
      <Card>
        <Empty emoji="💳" text={t('accounts.empty')} hint={t('accounts.emptyHint')} />
      </Card>
    ) : (
      <>
        {activeAccounts.map((account) => (
          <React.Fragment key={account.id}>
            {accountCard(account)}
            {/* لوحة الدمج أسفل بطاقة المصدر — كما كانت على الهاتف */}
            {!isMasterDetail && mergeSourceId === account.id ? mergePanel(account) : null}
          </React.Fragment>
        ))}
      </>
    );

  const addBtn = (
    <Btn
      label={t('accounts.add')}
      icon="＋"
      variant="emerald"
      onPress={() => router.push('/account-form')}
    />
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
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 12,
                  textAlign: 'center',
                  writingDirection: writingDir,
                }}
              >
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
                <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 16, textAlign: 'center', writingDirection: writingDir }}>
                    {KIND_EMOJI(account.kind)}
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
                    {accountLabel(account)}
                  </Text>
                  <MoneyText
                    amount={accountBalance(db, account.id)}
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
                    label={`↩︎ ${t('accounts.unarchive')}`}
                    onPress={() => replaceDB(unarchiveAccount(db, account.id))}
                  />
                </View>
              </Card>
            ))
          : null}
      </>
    ) : null;

  // لوحي موسّع: عمودان — الحسابات في جهة البداية (42%) والتفاصيل بعدها (58%)
  if (isMasterDetail) {
    return (
      <ResponsiveNavigation>
        <MasterDetailView
          master={
            <PaneScroll>
              {header}
              {totalsRow}
              {mergeNoticeCard}
              {sectionTitle}
              {listBlock}
              {addBtn}
              {savingsBlock}
              {archivedBlock}
            </PaneScroll>
          }
          detail={
            <PaneScroll>
              {selectedAccount ? (
                accountDetail(selectedAccount)
              ) : (
                <MasterDetailPlaceholder
                  emoji="💳"
                  text={t('masterDetail.accountEmpty')}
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
          {totalsRow}
          {mergeNoticeCard}
          {sectionTitle}
          {listBlock}
          {addBtn}
          {savingsBlock}
          {archivedBlock}
        </Screen>
        <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
