import { localizeLegacyName } from '../lib/default-names';
import { IconTile } from './ui';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Tag, useAppLayout, useTheme } from './ui';
import { BrandLogo } from './BrandLogo';
import { useI18n } from '../lib/i18n';
import { autoEntryPlan } from '../lib/boot';
import { hasPinSet } from '../lib/pin-access';
import { listUsers, spacesOfUser, type UserMeta } from '../lib/profiles';

/** صفّ في البوابة: المستخدم + عدد مساحاته (يُقرأ مرة واحدة عند الفتح) */
interface GateRow {
  user: UserMeta;
  spaces: number;
}

/**
 * المستخدم الأساسي: مدير الجهاز إن وُجد، وإلا أول مستخدم في الفهرس.
 * هو هدف «الدخول التلقائي الصامت» عند تعدّد المستخدمين — بلا أي واجهة عدّاد.
 */
function primaryRow(rows: GateRow[]): GateRow | null {
  const admin = rows.find((row) => row.user.isAdmin === true);
  return admin ?? rows[0] ?? null;
}

/** حالة قراءة القائمة: تحميل / جاهزة / فشل — الفشل لا يحبس المستخدم أبداً */
type GateState =
  | { status: 'loading' }
  | { status: 'ready'; rows: GateRow[] }
  | { status: 'failed' };

/**
 * بوابة المستخدمين عند الإقلاع (تُعرض فقط عندما يوجد مستخدمان فأكثر).
 *
 * البيانات الوحيدة المعروضة هنا: الاسم، وهل هو مدير الجهاز، وعدد مساحاته —
 * لا شيء من محتوى أي مساحة، فلا تتسرّب بيانات مستخدم قبل التحقق منه.
 *
 * ⏱️ **دخول تلقائي صامت** (بلا أي واجهة عدّاد): بعد قراءة القائمة يُراجع القرار
 * من `autoEntryPlan` في `boot.ts`، فإن كان `silent-auto` دخل بالمستخدم الأساسي
 * (مدير الجهاز، وإلا أول مستخدم) بعد `delayMs`: صفر للمحمي بـ PIN كي يُطلب الرمز
 * فوراً، وإلا ٨٠٠ مللي ثانية كمهلة لمسة إلغاء. أي تفاعل من المستخدم (لمس/تمرير/
 * اختيار صف/إعادة محاولة) يُلغي المؤقّت نهائياً لهذه الزيارة، وتفكيك المكوّن
 * يُنظّف المؤقّت في `return`. القائمة تبقى ظاهرة وقابلة للنقر دائماً.
 *
 * ⚠️ لا يوجد هنا أي زر تخطٍّ («المتابعة بالمستخدم الحالي») ولا مسار يدخل التطبيق
 * بلا اختيار مستخدم: البوابة اختيار فقط (والاختيار قد يقع تلقائياً بالأساسي).
 * و`LockGate` لا يركّب هذه البوابة إطلاقاً قبل نجاح قفل الجهاز (بصمة/رمز الشاشة)
 * إن كان الجهاز محمياً، فلا يُكشف اسم أحد.
 *
 * الفشل مفتوح (fail open) بمعناه الآمن: إن تعذّرت قراءة الفهرس أو كان فارغاً يظهر
 * زر إعادة المحاولة فقط — لا شاشة بيضاء دائمة ولا تجاوز للتحقق.
 */
export function UserGate({ onPicked }: { onPicked: (userId: string) => void | Promise<void> }) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  // اتجاه كل صف/نص من لغة التطبيق وحدها (`useAppLayout`)، لا من لغة الجهاز.
  const layout = useAppLayout();
  const [state, setState] = useState<GateState>({ status: 'loading' });
  /** معرّف المستخدم المختار — يمنع نقرتين متتاليتين إطلاق عمليتين */
  const [pickError, setPickError] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  /** مؤقّت الدخول التلقائي الصامت (واحد فقط، يُنظَّف دائماً) */
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** ألغى المستخدم الدخول التلقائي لهذه الزيارة (أي تفاعل) */
  const autoCancelledRef = useRef(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const users = await listUsers();
        const counts = await Promise.all(users.map((user) => spacesOfUser(user.id).catch(() => [])));
        if (!alive) return;
        setState({
          status: 'ready',
          rows: users.map((user, index) => ({ user, spaces: counts[index]?.length ?? 0 })),
        });
      } catch {
        if (alive) setState({ status: 'failed' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [nonce]);

  /** مسح مؤقّت الدخول التلقائي — يُستدعى عند كل إلغاء وعند التفكيك */
  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current !== null) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  /** أي تفاعل من المستخدم يلغي الدخول التلقائي نهائياً لهذه الزيارة */
  const cancelAutoEnter = useCallback(() => {
    autoCancelledRef.current = true;
    clearAutoTimer();
  }, [clearAutoTimer]);

  const pick = useCallback(
    (userId: string) => {
      if (pickedId) return;
      setPickedId(userId);
      setPickError(false);
      void Promise.resolve(onPicked(userId)).catch(() => {
        autoCancelledRef.current = true;
        setPickedId(null);
        setPickError(true);
      });
    },
    [onPicked, pickedId]
  );

  /** مرجع أحدث `pick` لمؤقّت الدخول التلقائي: لا يُعاد ضبط المؤقّت مع كل تصيير */
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  }, [pick]);

  /**
   * المؤقّت الصامت: يُقرأ القرار من `autoEntryPlan` (مصدر واحد للحقيقة) ثم يدخل
   * بالمستخدم الأساسي بعد `delayMs` — بلا أي عدّاد مرئي. لا يعمل إلا والقائمة جاهزة،
   * ولا يبدأ إن سبق للمستخدم أن تفاعل. التنظيف في `return` يمسح المؤقّت دائماً،
   * فيبقى المؤقّت معلّقاً إن كان `hasPinSet` بطيئاً.
   */
  useEffect(() => {
    if (state.status !== 'ready') return;
    if (autoCancelledRef.current) return;
    const primary = primaryRow(state.rows);
    if (!primary) return;
    let alive = true;
    void (async () => {
      // الرمز مفتاح واحد للجهاز كله (SecureStore) — وُجوده يعني «محمي بـ PIN»
      const pinProtected = await hasPinSet().catch(() => false);
      if (!alive || autoCancelledRef.current) return;
      const plan = autoEntryPlan({
        userCount: state.rows.length,
        spaceCount: primary.spaces,
        pinProtected,
      });
      if (plan.mode === 'manual') return;
      autoTimerRef.current = setTimeout(() => {
        autoTimerRef.current = null;
        if (!alive || autoCancelledRef.current) return;
        pickRef.current(primary.user.id);
      }, plan.delayMs);
    })();
    return () => {
      alive = false;
      clearAutoTimer();
    };
  }, [state, clearAutoTimer]);

  const retry = useCallback(() => {
    cancelAutoEnter();
    setState({ status: 'loading' });
    setNonce((value) => value + 1);
  }, [cancelAutoEnter]);

  const rows = state.status === 'ready' ? state.rows : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 22, gap: 14, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        // أي لمس أو تمرير = «لا تستعجلني»: يُلغى المؤقّت الصامت فوراً
        onTouchStart={cancelAutoEnter}
        onScrollBeginDrag={cancelAutoEnter}
      >
        {/* الترويسة: الهوية البصرية ثم سؤال واحد واضح */}
        <View style={{ alignItems: 'center', gap: 10, paddingTop: 10 }}>
          <BrandLogo size={64} />
          <Text
            style={[
              layout.textStyle,
              { color: theme.text, fontSize: 18, fontWeight: '600', textAlign: 'center' },
            ]}
          >
            {t('users.gateTitle')}
          </Text>
          <Text
            style={[
              layout.textStyle,
              { color: theme.muted, fontSize: 12.5, textAlign: 'center', lineHeight: 20 },
            ]}
          >
            {t('users.gateNote')}
          </Text>
        </View>

        {pickError && <Text accessibilityRole="alert" style={[layout.textStyle,{color:theme.expense}]}>{t('profiles.switchFailed')}</Text>}
        {state.status === 'loading' ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator color={theme.primary} />
          </View>
        ) : null}

        {state.status === 'failed' || (state.status === 'ready' && rows.length === 0) ? (
          <View
            style={{
              backgroundColor: theme.card,
              // إطار واضح في الوضعين: `cardBorder` في الفاتح حدّ مرئي، وفي الداكن حدّ زمردي
              borderColor: theme.cardBorder ?? theme.border,
              borderWidth: 1.5,
              borderRadius: 18,
              padding: 16,
              gap: 10,
            }}
          >
            <Text
              style={[
                layout.textStyle,
                { color: theme.muted, fontSize: 12.5, lineHeight: 20 },
              ]}
            >
              {t('profiles.switchFailed')}
            </Text>
            <Btn label={t('errors.retry')} variant="soft" onPress={retry} />
          </View>
        ) : null}

        {rows.map(({ user }) => {
          const busy = pickedId === user.id;
          const dimmed = pickedId !== null && !busy;
          return (
            <Pressable
              key={user.id}
              onPress={() => {
                // نقرة صريحة على مستخدم تُلغي الدخول التلقائي قبل الاختيار
                cancelAutoEnter();
                pick(user.id);
              }}
              disabled={pickedId !== null}
              accessibilityRole="button"
              accessibilityLabel={localizeLegacyName(user.name, locale)}
              style={({ pressed }) => ({
                ...layout.rowStyle,
                alignItems: 'center',
                gap: 10, minHeight: 66,
                paddingVertical: 9, paddingHorizontal: 14,
                borderRadius: 16,
                backgroundColor: theme.card,
                borderWidth: 1.5,
                borderColor: busy ? theme.primary : theme.cardBorder ?? theme.border,
                opacity: dimmed ? 0.5 : pressed ? 0.78 : 1,
              })}
            >
              <IconTile name="user-round" />
              <View style={{ flex: 1, gap: 4 }}>
                <Text
                  numberOfLines={1}
                  style={[
                    layout.textStyle,
                    { color: theme.text, fontSize: 15, fontWeight: '600' },
                  ]}
                >
                  {localizeLegacyName(user.name, locale)}
                </Text>
                <View
                  style={{
                    ...layout.rowStyle,
                    alignItems: 'center',
                    gap: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  {user.isAdmin ? (
                    <Tag
                      label={t('users.adminBadge')}
                      color={theme.gold}
                      bg={theme.goldSoft}
                    />
                  ) : null}
                  <Text
                    style={[
                      layout.textStyle,
                      { color: theme.muted, fontSize: 11.5 },
                    ]}
                  >
                    {t('wallet.name')}
                  </Text>
                </View>
              </View>

              {busy ? (
                <ActivityIndicator color={theme.primary} />
              ) : (
                <View
                  style={{
                    paddingVertical: 7,
                    paddingHorizontal: 14,
                    borderRadius: 12,
                    backgroundColor: theme.primarySoft,
                    borderWidth: 1,
                    borderColor: theme.primary,
                  }}
                >
                  <Text
                    style={[
                      layout.textStyle,
                      { color: theme.primary, fontSize: 12.5, fontWeight: '900', textAlign: 'center' },
                    ]}
                  >
                    {t('profiles.open')}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
