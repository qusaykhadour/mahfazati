import { KeyboardActions, KeyboardField, KeyboardInput as TextInput } from '../../components/KeyboardScrollView';
import { useSection } from '../useSection';
/**
 * قسم إعدادات الأمان — WS-A
 *
 * واجهة بسيطة **مقيدة بالعلم** `keyEnvelopeV1`:
 *  - العلم مطفأ (الافتراضي): نص الانتظار كما كان — لا تغيير على أي جهاز.
 *  - العلم مفعّل: حالة حماية المفاتيح (S0..S3)، دعوة ترقية اختيارية من رمز
 *    4 أرقام إلى 6+ (العلم `pinUpgradeOffered` في منطق الترقية يمنع التكرار)،
 *    ونموذجا تغيير الرمز/إزالته عبر `changePinMigration`/`removePinMigration`.
 *
 * لا اعتماد على المصادقة الحيوية في أي مسار (أجهزة بلا بصمة مثل Redmi Pad 2).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Text } from '../../components/AppText';

import { flags } from '../../core/flags';
import { security as labels } from '../../i18n/ns/security';
import {
  getDefaultEnvelopeStateStore,
  removePinMigration,
  markPinUpgradeOffered,
  EnvelopeMigrationState,
} from '../../security/migration/envelopeMigration';
import { validateNewPin, NEW_PIN_MIN_LENGTH } from '../../security/pin/normalizePin';
import { changePin, verifyExportPin } from '../../lib/pin-access';

interface SecuritySettingsSectionProps {
  spaceId: string;
  /** للاختبارات/التجميع: تجاوز المخزن الافتراضي */
  storeOverride?: {
    get(spaceId: string): Promise<{ state: EnvelopeMigrationState; pinUpgradeOffered: boolean } | null>;
  };
}

export const SecuritySettingsSection: React.FC<SecuritySettingsSectionProps> = ({
  spaceId,
  storeOverride,
}) => {
  const { messages: security, theme } = useSection('security',labels);
const STATE_LABELS: Record<EnvelopeMigrationState, string> = {
  S0_LEGACY: security.envelopeStateS0,
  S1_STAGED: security.envelopeStateS1,
  S2_VERIFIED: security.envelopeStateS2,
  S3_COMMITTED: security.envelopeStateS3,
};


  const styles = makeStyles(theme);
  const [state, setState] = useState<EnvelopeMigrationState | null>(null);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const store = storeOverride ? null : getDefaultEnvelopeStateStore();
      const row = storeOverride
        ? await storeOverride.get(spaceId)
        : await (store as NonNullable<typeof store>).get(spaceId);
      if (!row) {
        setState(null);
        setShowUpgrade(false);
        return;
      }
      setState(row.state);
      // دعوة الترقية: تظهر مرة واحدة فقط (العلم في منطق الترقية)
      const shouldOffer = row.state !== 'S0_LEGACY' && !row.pinUpgradeOffered;
      setShowUpgrade(shouldOffer);
      if (shouldOffer && store && !storeOverride) {
        await markPinUpgradeOffered(store, spaceId);
      }
    } catch {
      // الفشل هنا لا يكسر الشاشة — تبقى الواجهة بلا حالة
      setState(null);
    }
  }, [spaceId, storeOverride]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      void refresh();
    });
    return () => { active = false; };
  }, [refresh]);

  if (!flags.keyEnvelopeV1) {
    return (
      <View style={styles.container}>
        <Text style={styles.muted}>{security.envelopeDisabled}</Text>
      </View>
    );
  }

  if (!state || state === 'S0_LEGACY') return null;

  const onChangePin = async (): Promise<void> => {
    const validation = validateNewPin(newPin);
    if (!validation.ok) {
      setMessage(
        validation.reason === 'too-short'
          ? security.pinTooShort
          : security.pinNotDigits
      );
      return;
    }
    setBusy(true);
    try {
      if (!await changePin(currentPin, newPin)) throw Error('pin-wrong');
      setCurrentPin('');
      setNewPin('');
      setShowChangeForm(false);
      setMessage(security.pinChanged);
      await refresh();
    } catch {
      setMessage(security.wrongPin);
    } finally {
      setBusy(false);
    }
  };

  const onRemovePin = async (): Promise<void> => {
    setBusy(true);
    try {
      if (!(await verifyExportPin(currentPin)).ok) throw Error('pin-wrong');
      await removePinMigration(getDefaultEnvelopeStateStore(), spaceId, currentPin);
      setCurrentPin('');
      setMessage(security.pinRemoved);
      await refresh();
    } catch {
      setMessage(security.wrongPin);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{security.envelopeTitle}</Text>

      {state !== null && (
        <Text style={styles.muted}>
          {security.envelopeStateLabel}: {STATE_LABELS[state]}
        </Text>
      )}

      {showUpgrade && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{security.pinUpgradeTitle}</Text>
          <Text style={styles.muted}>{security.pinUpgradeBody}</Text>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
            onPress={() => setShowChangeForm(true)}
          >
            <Text style={styles.buttonText}>{security.pinUpgradeAction}</Text>
          </Pressable>
        </View>
      )}

      {!showUpgrade && !showChangeForm && (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          onPress={() => setShowChangeForm(true)}
        >
          <Text style={styles.buttonText}>{security.pinChange}</Text>
        </Pressable>
      )}

      {showChangeForm && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{security.pinChange}</Text>
          <KeyboardField style={{ gap: 6 }}>
            <Text style={styles.mutedSmall}>{security.pinCurrentLabel}</Text>
            <TextInput keyboardGroup="changePin"
              style={styles.input}
              value={currentPin}
              onChangeText={setCurrentPin}
              placeholder={security.pinCurrentLabel}
              placeholderTextColor={theme.muted}
              secureTextEntry
              keyboardType="number-pad"
              maxLength={16}
            />
          </KeyboardField>
          <KeyboardField style={{ gap: 6 }}>
            <Text style={styles.mutedSmall}>{security.pinNewLabel}</Text>
            <TextInput keyboardGroup="changePin"
              style={styles.input}
              value={newPin}
              onChangeText={setNewPin}
              placeholder={`${security.pinNewLabel} (${NEW_PIN_MIN_LENGTH}+)`}
              placeholderTextColor={theme.muted}
              secureTextEntry
              keyboardType="number-pad"
              maxLength={16}
            />
          </KeyboardField>
          <KeyboardActions group="changePin">
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
              onPress={() => void onChangePin()}
            >
              <Text style={styles.buttonText}>{security.pinChangeConfirm}</Text>
            </Pressable>
          </KeyboardActions>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              void onRemovePin();
            }}
          >
            <Text style={styles.linkDanger}>{security.pinRemoveConfirm}</Text>
          </Pressable>
        </View>
      )}

      {message !== null && <Text style={styles.muted}>{message}</Text>}
    </View>
  );
};

const makeStyles = (theme: ReturnType<typeof useSection>['theme']) => StyleSheet.create({
  container: { padding: 16, gap: 8 },
  title: { fontSize: 16, fontWeight: '600', color: theme.text },
  card: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    backgroundColor: theme.card,
  },
  cardTitle: { fontSize: 14, fontWeight: '600', color: theme.text },
  muted: { color: theme.muted },
  mutedSmall: { color: theme.muted, fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.text,
  },
  button: {
    backgroundColor: theme.primary,
    borderRadius: 8,
    minHeight: 48, justifyContent: 'center', paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  buttonPressed: { opacity: 0.8 },
  buttonText: { color: theme.onPrimary, fontWeight: '600' },
  linkDanger: { minHeight:48, color: theme.expense, textAlign: 'center', paddingVertical: 8 },
});

export default SecuritySettingsSection;
