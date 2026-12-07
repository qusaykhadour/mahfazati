import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Tag, useTheme } from './ui';
import { Logo } from './Logo';
import { useI18n } from '../lib/i18n';
import { useDir } from './rtl';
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
 * الفشل مفتوح (fail open): إن تعذّرت قراءة الفهرس أو كان فارغاً يظهر زر إعادة
 * المحاولة، وزر «المتابعة بالمستخدم الحالي» إن مرّر المستدعي `onCancel` —
 * فلا تتحول بوابة الاختيار إلى شاشة بيضاء دائمة.
 */
export function UserGate({
  onPicked,
  onCancel,
}: {
  onPicked: (userId: string) => void;
  onCancel?: () => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const { row: dirRow, align: alignText } = useDir();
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
          <Logo size={54} />
          <Text style={{ color: theme.text, fontSize: 23, fontWeight: '900', textAlign: 'center' }}>
            {t('users.gateTitle')}
          </Text>
          <Text
            style={{ color: theme.muted, fontSize: 12.5, textAlign: 'center', lineHeight: 20 }}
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
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: 18,
              padding: 16,
              gap: 10,
            }}
          >
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, lineHeight: 20 }}>
              {t('profiles.switchFailed')}
            </Text>
            <Btn label={t('errors.retry')} variant="soft" onPress={retry} />
            {onCancel ? (
              <Btn label={t('profiles.continue')} variant="ghost" onPress={onCancel} />
            ) : null}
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
                flexDirection: dirRow,
                alignItems: 'center',
                gap: 12,
                padding: 14,
                borderRadius: 18,
                backgroundColor: theme.card,
                borderWidth: 1,
                borderColor: busy ? theme.primary : theme.border,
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
                  style={{ color: theme.text, fontSize: 16, fontWeight: '900', textAlign: alignText }}
                >
                  {user.name}
                </Text>
                <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {user.isAdmin ? (
                    <Tag
                      label={t('users.adminBadge')}
                      color={theme.gold}
                      bg={theme.goldSoft}
                    />
                  ) : null}
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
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
                  }}
                >
                  <Text style={{ color: theme.primary, fontSize: 12.5, fontWeight: '900' }}>
                    {t('profiles.open')}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}

        {/* زر المتابعة بالمستخدم الحالي: احتياط دائم ضد أي حالة عالقة */}
        {onCancel && state.status === 'ready' && rows.length > 0 ? (
          <Btn label={t('profiles.continue')} variant="ghost" onPress={onCancel} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
