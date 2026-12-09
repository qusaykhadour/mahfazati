import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Tag, useAppLayout, useTheme } from './ui';
import { BrandLogo } from './BrandLogo';
import { useI18n } from '../lib/i18n';
import { listUsers, spacesOfUser, type UserMeta } from '../lib/profiles';

/** صفّ في البوابة: المستخدم + عدد مساحاته (يُقرأ مرة واحدة عند الفتح) */
interface GateRow {
  user: UserMeta;
  spaces: number;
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
 * ⚠️ لا يوجد هنا أي زر تخطٍّ («المتابعة بالمستخدم الحالي») ولا مسار يدخل التطبيق
 * بلا اختيار مستخدم: البوابة اختيار فقط. و`LockGate` لا يركّب هذه البوابة إطلاقاً
 * قبل نجاح قفل الجهاز (بصمة/رمز الشاشة) إن كان الجهاز محمياً، فلا يُكشف اسم أحد.
 *
 * الفشل مفتوح (fail open) بمعناه الآمن: إن تعذّرت قراءة الفهرس أو كان فارغاً يظهر
 * زر إعادة المحاولة فقط — لا شاشة بيضاء دائمة ولا تجاوز للتحقق.
 */
export function UserGate({ onPicked }: { onPicked: (userId: string) => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  // اتجاه كل صف/نص من لغة التطبيق وحدها (`useAppLayout`)، لا من لغة الجهاز.
  const layout = useAppLayout();
  const [state, setState] = useState<GateState>({ status: 'loading' });
  /** معرّف المستخدم المختار — يمنع نقرتين متتاليتين إطلاق عمليتين */
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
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

  const pick = useCallback(
    (userId: string) => {
      if (pickedId) return;
      setPickedId(userId);
      onPicked(userId);
    },
    [onPicked, pickedId]
  );

  const retry = useCallback(() => setNonce((value) => value + 1), []);

  const rows = state.status === 'ready' ? state.rows : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 22, gap: 14, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        {/* الترويسة: الهوية البصرية ثم سؤال واحد واضح */}
        <View style={{ alignItems: 'center', gap: 10, paddingTop: 10 }}>
          <BrandLogo size={54} />
          <Text
            style={[
              layout.textStyle,
              { color: theme.text, fontSize: 23, fontWeight: '900', textAlign: 'center' },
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

        {rows.map(({ user, spaces }) => {
          const busy = pickedId === user.id;
          const dimmed = pickedId !== null && !busy;
          return (
            <Pressable
              key={user.id}
              onPress={() => pick(user.id)}
              disabled={pickedId !== null}
              accessibilityRole="button"
              accessibilityLabel={user.name}
              style={({ pressed }) => ({
                ...layout.rowStyle,
                alignItems: 'center',
                gap: 12,
                padding: 14,
                borderRadius: 18,
                backgroundColor: theme.card,
                borderWidth: 1.5,
                borderColor: busy ? theme.primary : theme.cardBorder ?? theme.border,
                opacity: dimmed ? 0.5 : pressed ? 0.78 : 1,
              })}
            >
              {/* رمز المستخدم: تاج للمدير، وأيقونة عادية لغيره */}
              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 999,
                  backgroundColor: user.isAdmin ? theme.goldSoft : theme.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 20 }}>{user.isAdmin ? '👑' : '👤'}</Text>
              </View>

              <View style={{ flex: 1, gap: 4 }}>
                <Text
                  numberOfLines={1}
                  style={[
                    layout.textStyle,
                    { color: theme.text, fontSize: 16, fontWeight: '900' },
                  ]}
                >
                  {user.name}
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
                    {`${t('spaces.title')} · ${spaces}`}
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
