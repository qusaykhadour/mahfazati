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
import { View, TextInput, Pressable, StyleSheet } from 'react-native';
import { Text } from '../../components/AppText';

import { flags } from '../../core/flags';
import { security } from '../../i18n/ns/security';
import {
  getDefaultEnvelopeStateStore,
  changePinMigration,
  removePinMigration,
  markPinUpgradeOffered,
  EnvelopeMigrationState,
} from '../../security/migration/envelopeMigration';
import { validateNewPin, NEW_PIN_MIN_LENGTH } from '../../security/pin/normalizePin';

interface SecuritySettingsSectionProps {
  spaceId: string;
  /** للاختبارات/التجميع: تجاوز المخزن الافتراضي */
  storeOverride?: {
    get(spaceId: string): Promise<{ state: EnvelopeMigrationState; pinUpgradeOffered: boolean } | null>;
  };
}

const STATE_LABELS: Record<EnvelopeMigrationState, string> = {
  S0_LEGACY: security.envelopeStateS0,
  S1_STAGED: security.envelopeStateS1,
  S2_VERIFIED: security.envelopeStateS2,
  S3_COMMITTED: security.envelopeStateS3,
};

export const SecuritySettingsSection: React.FC<SecuritySettingsSectionProps> = ({
  spaceId,
  storeOverride,
}) => {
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
    void refresh();
  }, [refresh]);

  if (!flags.keyEnvelopeV1) {
    return (
      <View style={styles.container}>
        <Text style={styles.muted}>{security.envelopeDisabled}</Text>
        <Text style={styles.mutedSmall}>spaceId: {spaceId}</Text>
      </View>
    );
  }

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
      await changePinMigration(getDefaultEnvelopeStateStore(), spaceId, currentPin, newPin);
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
          <TextInput
            style={styles.input}
            value={currentPin}
            onChangeText={setCurrentPin}
            placeholder={security.pinCurrentLabel}
            placeholderTextColor="#999"
            secureTextEntry
            keyboardType="number-pad"
            maxLength={16}
          />
          <TextInput
            style={styles.input}
            value={newPin}
            onChangeText={setNewPin}
            placeholder={`${security.pinNewLabel} (${NEW_PIN_MIN_LENGTH}+)`}
            placeholderTextColor="#999"
            secureTextEntry
            keyboardType="number-pad"
            maxLength={16}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
            onPress={() => void onChangePin()}
          >
            <Text style={styles.buttonText}>{security.pinChangeConfirm}</Text>
          </Pressable>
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

const styles = StyleSheet.create({
  container: { padding: 16, gap: 8 },
  title: { fontSize: 16, fontWeight: '600', color: '#111827' },
  card: {
    borderWidth: 1,
    borderColor: '#DBE4E2',
    borderRadius: 12,
    padding: 12,
    gap: 8,
    backgroundColor: '#FFFFFF',
  },
  cardTitle: { fontSize: 14, fontWeight: '600', color: '#111827' },
  muted: { color: '#666' },
  mutedSmall: { color: '#999', fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#DBE4E2',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#111827',
  },
  button: {
    backgroundColor: '#0D9488',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  buttonPressed: { opacity: 0.8 },
  buttonText: { color: '#FFFFFF', fontWeight: '600' },
  linkDanger: { color: '#B42318', textAlign: 'center', paddingVertical: 8 },
});

export default SecuritySettingsSection;
