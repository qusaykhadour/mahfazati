import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useDir } from '../components/rtl';
import { TabBar } from '../components/TabBar';
import {
  Btn,
  Card,
  Divider,
  Field,
  Header,
  Screen,
  SectionTitle,
  Segmented,
  useTheme,
} from '../components/ui';
import { CURRENCIES, rateQuote, MAX_RATE } from '../lib/money';
import Constants from 'expo-constants';
import { backupLabel, loadBackups, saveRestoreSnapshot, loadRestoreSnapshot, type StoredBackup } from '../lib/backups';
import { checkBiometric, type BiometricStatus } from '../lib/security';
import { fetchRates, type FetchedRates } from '../lib/rates';
import { parseImportedDB } from '../lib/storage';
import { preservePrivacySettings } from '../lib/privacy-settings';
import {
  buildMfzFileName,
  changePin,
  clearPin,
  decryptBackupFromMfz,
  encryptBackupToMfz,
  hasPinSet,
  isMfzText,
  parseMfzHeader,
  setPin,
  validatePinFormat,
  verifyPin,
  type MfzHeader,
} from '../lib/pin-crypto';
import {
  initFolder,
  listBackups,
  readText,
  requestFolderPermission,
  saveBackup,
  type FolderEntry,
  type FolderPermission,
} from '../lib/mahfazati-folder';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import { useStore } from '../lib/store';
import type { Currency, RateQuote } from '../lib/types';
import { useI18n } from '../lib/i18n';
import { getMigrationStatus, migrateCryptoV1ToV2, type MigrationStatus } from '../lib/migration';
import { monthlyReportHtml, txsToCsv } from '../lib/export';
import { sharePdf, shareCsv, shareBackupJson } from '../lib/share';
import { refreshNotifications } from '../lib/notifications';
import { todayMonthKey } from '../lib/selectors';

/** العملات القابلة للتعديل (الليرة ثابتة ١/١) */
const EDITABLE: Currency[] = ['USD', 'EUR', 'TRY', 'CNY'];

function formatDate(iso?: string, t?: (k: string) => string): string {
  if (!iso) return t ? t('settings.noRate') : '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} · ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  return (
    <Segmented
      value={locale}
      onChange={setLocale}
      options={[
        { value: 'ar', label: t('settings.language.ar'), emoji: '🌐' },
        { value: 'en', label: t('settings.language.en'), emoji: '🌐' },
      ]}
    />
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { align: alignText, row: dirRow } = useDir();
  const {
    db,
    theme,
    setTheme,
    updateSettings,
    addCategory,
    removeCategory,
    resetAll,
    exportText,
    replaceDB,
  } = useStore();
  const { t } = useI18n();

  const [migrationStatus, setMigrationStatus] = useState<MigrationStatus>('pending');
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    getMigrationStatus().then(setMigrationStatus).catch(() => {});
  }, []);
  const [busy, setBusy] = useState(false);
  const [rateMsg, setRateMsg] = useState('');
  const [notifyMsg, setNotifyMsg] = useState('');

  // حالة التعديل اليدوي لعملة واحدة
  const [editing, setEditing] = useState<Currency | null>(null);
  const [editParallelBuy, setEditParallelBuy] = useState('');
  const [editParallelSell, setEditParallelSell] = useState('');
  const [editOfficialBuy, setEditOfficialBuy] = useState('');
  const [editOfficialSell, setEditOfficialSell] = useState('');

  const [catName, setCatName] = useState('');
  const [catEmoji, setCatEmoji] = useState('🏷️');
  const [catKind, setCatKind] = useState<'expense' | 'income'>('expense');
  const [catMsg, setCatMsg] = useState('');

  const [backupMsg, setBackupMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  // النسخ الداخلية اليومية
  const [backups, setBackups] = useState<StoredBackup[]>([]);
  const [restoreArmed, setRestoreArmed] = useState<string | null>(null);
  const [preRestore, setPreRestore] = useState<StoredBackup | null>(null);
  const [biometric, setBiometric] = useState<BiometricStatus>({
    available: false,
    enrolled: false,
    label: t('lock.fingerprint'),
  });
  const [securityMsg, setSecurityMsg] = useState('');

  useEffect(() => {
    checkBiometric().then(setBiometric);
  }, []);

  useEffect(() => {
    loadBackups().then(setBackups);
    loadRestoreSnapshot().then((snap) => setPreRestore(snap));
  }, []);

  /** إعادة جدولة التنبيهات المحلية يدوياً (تعمل بلا إنترنت بالكامل) */
  const rescheduleNotifications = async () => {
    setNotifyMsg('');
    const result = await refreshNotifications(db);
    if (result.scheduled > 0) setNotifyMsg(t('notify.synced', { n: result.scheduled }));
    else if (result.reason === 'permission-denied') setNotifyMsg(t('notify.denied'));
    else setNotifyMsg(t('notify.none'));
  };

  /**
   * تصدير نسخة احتياطية إلى ملف .json ومشاركتها عبر نافذة النظام.
   * لا يُعرض أي كود خام للمستخدم، ولا يُرسل الملف إلى أي خادم — المشاركة تختارها أنت.
   */
  const exportBackupToFile = async () => {
    setBackupMsg('');
    try {
      const payload = exportText();
      const stamp = new Date().toISOString().slice(0, 10);
      const ok = await shareBackupJson(payload, stamp);
      setBackupMsg(ok ? t('backup.exported') : t('backup.exportFailed'));
    } catch {
      setBackupMsg(t('backup.exportFailed'));
    }
  };

  /**
   * استيراد نسخة احتياطية من ملف .json عبر منتقي الملفات.
   * نتحقّق من الملف أولاً ثم نحفظ نسخة أمان من الوضع الحالي قبل الاستبدال،
   * فأي ملف تالف لا يمسّ بياناتك الحالية.
   */
  const importBackupFromFile = async () => {
    setBackupMsg('');
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const picker = require('expo-document-picker') as typeof import('expo-document-picker');
      const picked = await picker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;

      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const fileSystem = require('expo-file-system') as typeof import('expo-file-system');
      const text = await new fileSystem.File(picked.assets[0].uri).text();

      // التحقق قبل أي كتابة — يرمي خطأً عند ملف غير صالح
      const parsed = parseImportedDB(text);
      await saveRestoreSnapshot(db);
      // حارس الخصوصية: ملف مستورد لا يُطفئ القفل ولا يُظهر المبالغ المخفية
      replaceDB({
        ...parsed,
        settings: preservePrivacySettings(db.settings, parsed.settings),
      });
      loadBackups().then(setBackups);
      loadRestoreSnapshot().then((snap) => setPreRestore(snap));
      setBackupMsg(t('backup.imported'));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('backup.invalidFile');
      setBackupMsg(t('backup.importFailed', { msg: message }));
    }
  };

  const restoreBackup = async (target: StoredBackup) => {
    // نسخة أمان من الوضع الحالي قبل الاستبدال — تسمح بالتراجع عن ال{t('backups.restore')}
    await saveRestoreSnapshot(db);
    // حارس الخصوصية: نسخة قديمة لا تُطفئ القفل ولا تُظهر المبالغ المخفية
    replaceDB({
      ...target.data,
      settings: preservePrivacySettings(db.settings, target.data.settings),
    });
    loadBackups().then(setBackups);
    setRestoreArmed(null);
    setBackupMsg(t('backup.restored', { target: backupLabel(target) }));
    loadRestoreSnapshot().then((snap) => setPreRestore(snap));
  };

  const undoRestore = () => {
    if (!preRestore) return;
    // حارس الخصوصية: التراجع أيضاً لا يُطفئ القفل ولا يُظهر المبالغ المخفية
    replaceDB({
      ...preRestore.data,
      settings: preservePrivacySettings(db.settings, preRestore.data.settings),
    });
    setBackupMsg(t('backup.undone'));
    setPreRestore(null);
  };

  /* ================= رمز القفل (PIN) — القفل المزدوج ================= */
  const [pinSet, setPinSet] = useState<boolean | null>(null);
  const [pinMode, setPinMode] = useState<'idle' | 'set' | 'change' | 'remove'>('idle');
  const [pinCurrent, setPinCurrent] = useState('');
  const [pinNext, setPinNext] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMsg, setPinMsg] = useState('');

  useEffect(() => {
    hasPinSet()
      .then(setPinSet)
      .catch(() => setPinSet(false));
  }, []);

  const resetPinForm = () => {
    setPinMode('idle');
    setPinCurrent('');
    setPinNext('');
    setPinConfirm('');
  };

  /** تعيين / تغيير / إزالة رمز القفل — كل الرسائل من مفاتيح الترجمة */
  const submitPin = async () => {
    if (pinBusy) return;
    setPinMsg('');
    if ((pinMode === 'set' || pinMode === 'change') && !validatePinFormat(pinNext)) {
      setPinMsg(t('security.pin.invalid'));
      return;
    }
    if ((pinMode === 'set' || pinMode === 'change') && pinNext !== pinConfirm) {
      setPinMsg(t('security.pin.mismatch'));
      return;
    }
    setPinBusy(true);
    try {
      if (pinMode === 'set') {
        await setPin(pinNext);
        setPinMsg(t('security.pin.saved'));
      } else if (pinMode === 'change') {
        const ok = await changePin(pinCurrent, pinNext);
        if (!ok) {
          setPinMsg(t('security.pin.wrong'));
          return;
        }
        setPinMsg(t('security.pin.changed'));
      } else if (pinMode === 'remove') {
        const ok = await verifyPin(pinCurrent);
        if (!ok) {
          setPinMsg(t('security.pin.wrong'));
          return;
        }
        await clearPin();
        setPinMsg(t('security.pin.removed'));
      }
      resetPinForm();
      setPinSet(await hasPinSet());
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      setPinMsg(message === 'pin-exists' ? t('security.pin.wrong') : t('security.pin.invalid'));
    } finally {
      setPinBusy(false);
    }
  };

  /* ================= مجلد محفظتي والنسخ المشفرة .mfz ================= */
  const [folderPerm, setFolderPerm] = useState<FolderPermission | null>(null);
  const [folderFiles, setFolderFiles] = useState<FolderEntry[]>([]);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderWorking, setFolderWorking] = useState<'encrypt' | 'decrypt' | null>(null);
  const [folderMsg, setFolderMsg] = useState('');
  const [mfzPin, setMfzPin] = useState('');

  useEffect(() => {
    initFolder()
      .then(async (perm) => {
        setFolderPerm(perm);
        if (perm) setFolderFiles(await listBackups());
      })
      .catch(() => setFolderPerm(null));
  }, []);

  const chooseFolder = async () => {
    setFolderBusy(true);
    setFolderMsg('');
    try {
      const perm = await requestFolderPermission();
      if (!perm) {
        setFolderMsg(t('folder.missing'));
        return;
      }
      setFolderPerm(perm);
      setFolderFiles(await listBackups());
    } catch {
      setFolderMsg(t('folder.missing'));
    } finally {
      setFolderBusy(false);
    }
  };

  /** تصدير بضغطة واحدة: نسخة .mfz مشفّرة برمز القفل داخل مجلد محفظتي */
  const exportMfz = async () => {
    setFolderMsg('');
    if (pinSet !== true) {
      setFolderMsg(t('folder.needPin'));
      return;
    }
    if (!folderPerm) {
      setFolderMsg(t('folder.needPermission'));
      return;
    }
    if (!validatePinFormat(mfzPin)) {
      setFolderMsg(t('security.pin.invalid'));
      return;
    }
    setFolderBusy(true);
    setFolderWorking('encrypt');
    try {
      const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
      const active = profiles.find((profile) => profile.id === activeId);
      const profileName = active?.name ?? 'Mahfazati';
      const name = buildMfzFileName(profileName);
      const payload = await encryptBackupToMfz(exportText(), mfzPin, {
        profileId: activeId ?? 'default',
        profileName,
      });
      const uri = await saveBackup(name, payload);
      if (!uri) {
        setFolderMsg(t('folder.exportFailed'));
        return;
      }
      setMfzPin('');
      setFolderMsg(t('folder.exported', { name }));
      setFolderFiles(await listBackups());
    } catch {
      setFolderMsg(t('folder.exportFailed'));
    } finally {
      setFolderBusy(false);
      setFolderWorking(null);
    }
  };

  /** فك نسخة .mfz واستبدال البيانات — مع نسخة أمان أولاً وحارس الخصوصية */
  const restoreMfz = async (text: string, label: string) => {
    setFolderMsg('');
    if (!isMfzText(text)) {
      setFolderMsg(t('folder.restoreFailed'));
      return;
    }
    if (!validatePinFormat(mfzPin)) {
      setFolderMsg(t('security.pin.invalid'));
      return;
    }
    setFolderBusy(true);
    setFolderWorking('decrypt');
    try {
      let decrypted: { dbJson: string; header: MfzHeader };
      try {
        decrypted = await decryptBackupFromMfz(text, mfzPin);
      } catch (error) {
        setFolderMsg(
          error instanceof Error && error.message === 'mfz-wrong-pin'
            ? t('folder.wrongPin')
            : t('folder.restoreFailed')
        );
        return;
      }
      const parsed = parseImportedDB(decrypted.dbJson);
      await saveRestoreSnapshot(db);
      replaceDB({ ...parsed, settings: preservePrivacySettings(db.settings, parsed.settings) });
      loadBackups().then(setBackups);
      loadRestoreSnapshot().then((snap) => setPreRestore(snap));
      setMfzPin('');
      setFolderMsg(t('folder.restored', { name: label }));
    } catch {
      setFolderMsg(t('folder.restoreFailed'));
    } finally {
      setFolderBusy(false);
      setFolderWorking(null);
    }
  };

  const requestRestore = (text: string, label: string, otherProfile?: string) => {
    Alert.alert(
      t('folder.title'),
      otherProfile ? t('folder.otherProfile', { name: otherProfile }) : t('folder.restoreConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.confirm'), style: 'destructive', onPress: () => void restoreMfz(text, label) },
      ]
    );
  };

  const restoreFromFolder = async (entry: FolderEntry) => {
    setFolderBusy(true);
    setFolderMsg('');
    try {
      const text = await readText(entry.uri);
      if (!text) {
        setFolderMsg(t('folder.restoreFailed'));
        return;
      }
      const header = parseMfzHeader(text);
      const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
      const scope = activeId ?? 'default';
      const other = header && header.profileId !== scope ? header.profileName : undefined;
      requestRestore(text, entry.name, other);
    } catch {
      setFolderMsg(t('folder.restoreFailed'));
    } finally {
      setFolderBusy(false);
    }
  };

  const restoreFromExternal = async () => {
    setFolderMsg('');
    setFolderBusy(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const picker = require('expo-document-picker') as typeof import('expo-document-picker');
      const picked = await picker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const fileSystem = require('expo-file-system') as typeof import('expo-file-system');
      const text = await new fileSystem.File(picked.assets[0].uri).text();
      requestRestore(text, picked.assets[0].name ?? 'backup.mfz');
    } catch {
      setFolderMsg(t('folder.restoreFailed'));
    } finally {
      setFolderBusy(false);
    }
  };

  const refreshRates = async () => {
    setBusy(true);
    setRateMsg('');
    try {
      const result: FetchedRates = await fetchRates();
      const nextRates = { ...db.settings.rates };
      for (const code of result.found) {
        const quote = result.quotes[code];
        if (!quote) continue;
        const previous = nextRates[code];
        nextRates[code] = {
          parallel: quote,
          official: previous?.official ?? { buy: 0, sell: 0, manual: true },
        };
      }
      updateSettings({ rates: nextRates });
      const summary = result.found
        .map((code) => `${CURRENCIES[code].short} ${result.quotes[code]?.buy}`)
        .filter(Boolean)
        .join(' · ');
      setRateMsg(t('settings.rates.fetched', { n: result.found.length, src: result.source, summary }));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('settings.rates.errUnknown');
      setRateMsg(t('settings.rates.fetchFailed', { msg: message }));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (code: Currency) => {
    const parallel = rateQuote(db.settings, code, 'parallel');
    const official = rateQuote(db.settings, code, 'official');
    setEditing(code);
    setEditParallelBuy(parallel.buy ? String(parallel.buy) : '');
    setEditParallelSell(parallel.sell ? String(parallel.sell) : '');
    setEditOfficialBuy(official.buy ? String(official.buy) : '');
    setEditOfficialSell(official.sell ? String(official.sell) : '');
  };

  const saveManual = () => {
    if (!editing) return;
    const parse = (text: string): number => {
      const value = Number(text.replace(',', '.'));
      if (!Number.isFinite(value) || value < 0) return -1;
      if (value > MAX_RATE) return -1;
      return Number(value.toFixed(2));
    };
    const pBuy = parse(editParallelBuy);
    const pSell = parse(editParallelSell);
    const oBuy = parse(editOfficialBuy);
    const oSell = parse(editOfficialSell);
    if (pBuy < 0 || pSell < 0 || oBuy < 0 || oSell < 0) {
      setRateMsg(t('settings.rates.errNumbers'));
      return;
    }
    if ((pBuy > 0) !== (pSell > 0)) {
      setRateMsg(t('settings.rates.errMarket'));
      return;
    }
    if ((oBuy > 0) !== (oSell > 0)) {
      setRateMsg(t('settings.rates.errOfficial'));
      return;
    }
    const asQuote = (buy: number, sell: number, prev?: RateQuote): RateQuote => ({
      buy,
      sell,
      manual: true,
      updatedAt: new Date().toISOString(),
      source: prev?.source ?? t('settings.rates.sourceManual'),
    });
    const prev = db.settings.rates[editing];
    const nextRates = {
      ...db.settings.rates,
      [editing]: {
        parallel: pBuy > 0 ? asQuote(pBuy, pSell, prev?.parallel) : prev?.parallel ?? { buy: 0, sell: 0, manual: true },
        official: oBuy > 0 ? asQuote(oBuy, oSell, prev?.official) : prev?.official ?? { buy: 0, sell: 0, manual: true },
      },
    };
    updateSettings({ rates: nextRates });
    setRateMsg(t('settings.rates.savedManual', { cur: CURRENCIES[editing].label }));
    setEditing(null);
  };

  const submitCategory = () => {
    if (!catName.trim()) {
      setCatMsg(t('cats.errName'));
      return;
    }
    addCategory({
      name: catName.trim(),
      kind: catKind,
      emoji: catEmoji.trim() || '🏷️',
      color: catKind === 'income' ? theme.income : theme.transfer,
    });
    setCatName('');
    setCatEmoji('🏷️');
    setCatMsg(t('cats.added'));
  };


  const expenseCats = db.categories.filter((c) => c.kind === 'expense');
  const incomeCats = db.categories.filter((c) => c.kind === 'income');
  const usdParallel = rateQuote(db.settings, 'USD');
  const stale =
    usdParallel.updatedAt &&
    Date.now() - new Date(usdParallel.updatedAt).getTime() > 24 * 60 * 60 * 1000;

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header title={t('settings.title')} subtitle={t('settings.subtitle')} showSettings={false} />
        {migrationStatus === 'done' ? (
          <Card>
            <Text style={{ color: theme.income, fontSize: 12.5, textAlign: alignText }}>
              {t('crypto.banner.done')}
            </Text>
          </Card>
        ) : migrationStatus === 'failed' ? (
          <Card style={{ gap: 8 }}>
            <Text style={{ color: theme.expense, fontSize: 12.5, textAlign: alignText }}>
              {t('crypto.banner.failed')}
            </Text>
            <Pressable
              onPress={() => {
                setRetrying(true);
                migrateCryptoV1ToV2()
                  .then((res) => setMigrationStatus(res.status === 'failed' ? 'failed' : 'done'))
                  .catch(() => setMigrationStatus('failed'))
                  .finally(() => setRetrying(false));
              }}
              disabled={retrying}
              style={{ alignSelf: 'flex-start', marginTop: 2 }}
            >
              <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 13 }}>
                {retrying ? t('crypto.retrying') : t('crypto.retry')}
              </Text>
            </Pressable>
          </Card>
        ) : null}

        <SectionTitle>{t('settings.appearance')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Segmented
            value={db.settings.theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: t('settings.theme.light'), emoji: '☀️' },
              { value: 'dark', label: t('settings.theme.dark'), emoji: '🌙' },
            ]}
          />
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('settings.theme.note')}
          </Text>
        </Card>

        <SectionTitle>{t('settings.language')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <LanguageSwitcher />
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('settings.language.note')}
          </Text>
        </Card>

        <SectionTitle>{t('settings.rates.title')}</SectionTitle>
        <Card style={{ gap: 12 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('settings.rates.note')}
          </Text>

          <Btn
            label={busy ? t('settings.rates.refreshing') : t('settings.rates.refreshBtn')}
            icon="🔄"
            variant="soft"
            disabled={busy}
            onPress={refreshRates}
          />
          {stale ? (
            <Text style={{ color: theme.expense, fontSize: 11.5, textAlign: alignText }}>
              {t('settings.rates.stale')}
            </Text>
          ) : null}

          {EDITABLE.map((code) => {
            const parallel = rateQuote(db.settings, code, 'parallel');
            const official = rateQuote(db.settings, code, 'official');
            const isEditing = editing === code;
            return (
              <View
                key={code}
                style={{
                  gap: 8,
                  padding: 10,
                  borderRadius: 14,
                  backgroundColor: theme.cardAlt,
                  borderWidth: 1,
                  borderColor: isEditing ? theme.primary : theme.border,
                }}
              >
                <View style={{ flexDirection: dirRow, alignItems: 'center' }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14, flex: 1, textAlign: alignText }}>
                    {CURRENCIES[code].flag ?? ''} {CURRENCIES[code].label}
                  </Text>
                  {isEditing ? (
                    <Text onPress={() => setEditing(null)} style={{ color: theme.primary, fontWeight: '800' }}>
                      {t('settings.rates.cancel')}
                    </Text>
                  ) : (
                    <Text onPress={() => startEdit(code)} style={{ color: theme.primary, fontWeight: '800', fontSize: 12 }}>
                      {t('settings.rates.editManual')}
                    </Text>
                  )}
                </View>

                <View style={{ flexDirection: dirRow, justifyContent: 'space-between' }}>
                  <Text style={{ color: theme.muted, fontSize: 11.5 }}>
                    {t('settings.rates.market')}: {parallel.buy ? t('settings.rates.buySell', { buy: parallel.buy, sell: parallel.sell }) : t('settings.rates.na')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 10.5 }}>{formatDate(parallel.updatedAt, t)}</Text>
                </View>
                <View style={{ flexDirection: dirRow, justifyContent: 'space-between' }}>
                  <Text style={{ color: theme.muted, fontSize: 11.5 }}>
                    {t('settings.rates.official')}: {official.buy ? t('settings.rates.buySell', { buy: official.buy, sell: official.sell }) : t('settings.rates.naEntered')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 10.5 }}>{formatDate(official.updatedAt, t)}</Text>
                </View>

                {isEditing ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText }}>
                      {t('settings.rates.keepAuto')}
                    </Text>
                    <View style={{ flexDirection: dirRow, gap: 8 }}>
                      <Field
                        label={t('settings.rates.marketBuy')}
                        value={editParallelBuy}
                        onChangeText={setEditParallelBuy}
                        keyboardType="decimal-pad"
                        style={{ flex: 1 }}
                      />
                      <Field
                        label={t('settings.rates.marketSell')}
                        value={editParallelSell}
                        onChangeText={setEditParallelSell}
                        keyboardType="decimal-pad"
                        style={{ flex: 1 }}
                      />
                    </View>
                    <View style={{ flexDirection: dirRow, gap: 8 }}>
                      <Field
                        label={t('settings.rates.officialBuy')}
                        value={editOfficialBuy}
                        onChangeText={setEditOfficialBuy}
                        keyboardType="decimal-pad"
                        style={{ flex: 1 }}
                      />
                      <Field
                        label={t('settings.rates.officialSell')}
                        value={editOfficialSell}
                        onChangeText={setEditOfficialSell}
                        keyboardType="decimal-pad"
                        style={{ flex: 1 }}
                      />
                    </View>
                    <Btn label={t('settings.rates.save')} onPress={saveManual} />
                  </View>
                ) : null}
              </View>
            );
          })}

          {rateMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{rateMsg}</Text>
          ) : null}
        </Card>

        <SectionTitle>{t('security.title')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>{t('security.lock')}</Text>
          <Segmented
            value={biometric.enrolled || pinSet === true ? String(db.settings.lockEnabled === true) : 'off'}
            onChange={(value) => {
              const wantsLock = value === 'true';
              // القفل صار مزدوجاً: يكفي رمز القفل لتفعيله حتى لو لا توجد بصمة على الجهاز
              const canLock = biometric.enrolled || pinSet === true;
              if (wantsLock && !canLock) {
                setSecurityMsg(
                  biometric.available
                    ? t('security.enrollFirst', { label: biometric.label })
                    : t('security.notAvailable')
                );
                return;
              }
              updateSettings({ lockEnabled: wantsLock });
              setSecurityMsg(
                wantsLock
                  ? biometric.enrolled
                    ? t('security.on', { label: biometric.label })
                    : t('security.pin.enabled')
                  : t('security.off')
              );
            }}
            options={
              biometric.enrolled || pinSet === true
                ? [
                    { value: 'false', label: t('security.none'), emoji: '🔓' },
                    {
                      value: 'true',
                      label: biometric.enrolled
                        ? t('security.withLock', { label: biometric.label })
                        : t('security.pin.title'),
                      emoji: '🔒',
                    },
                  ]
                : [{ value: 'off', label: t('security.unavailable'), emoji: '⚠️' }]
            }
          />

          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>{t('security.hideAmounts')}</Text>
          <Segmented
            value={String(db.settings.hideAmounts === true)}
            onChange={(value) => updateSettings({ hideAmounts: value === 'true' })}
            options={[
              { value: 'false', label: t('security.visible'), emoji: '👁️' },
              { value: 'true', label: t('security.hidden'), emoji: '🙈' },
            ]}
          />
          <Divider />
          <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText }}>
            {t('security.pin.title')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('security.pin.note')}
          </Text>
          <Text style={{ color: pinSet ? theme.primary : theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {pinSet === null
              ? '…'
              : pinSet
                ? t('security.pin.enabled')
                : t('security.pin.disabled')}
          </Text>
          {pinMode === 'idle' ? (
            <View style={{ flexDirection: dirRow, gap: 8 }}>
              <Btn
                label={pinSet ? t('security.pin.change') : t('security.pin.set')}
                variant="soft"
                style={{ flex: 1 }}
                disabled={pinBusy}
                onPress={() => {
                  setPinMsg('');
                  setPinMode(pinSet ? 'change' : 'set');
                }}
              />
              {pinSet ? (
                <Btn
                  label={t('security.pin.remove')}
                  variant="ghost"
                  style={{ flex: 1 }}
                  disabled={pinBusy}
                  onPress={() => {
                    setPinMsg('');
                    setPinMode('remove');
                  }}
                />
              ) : null}
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {pinMode !== 'set' ? (
                <Field
                  label={t('security.pin.current')}
                  value={pinCurrent}
                  onChangeText={setPinCurrent}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={6}
                />
              ) : null}
              {pinMode !== 'remove' ? (
                <View style={{ gap: 8 }}>
                  <Field
                    label={t('security.pin.new')}
                    value={pinNext}
                    onChangeText={setPinNext}
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={6}
                    placeholder={t('lock.pinHint')}
                  />
                  <Field
                    label={t('security.pin.confirm')}
                    value={pinConfirm}
                    onChangeText={setPinConfirm}
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={6}
                  />
                </View>
              ) : null}
              <View style={{ flexDirection: dirRow, gap: 8 }}>
                <Btn label={t('security.pin.save')} style={{ flex: 1 }} disabled={pinBusy} onPress={submitPin} />
                <Btn
                  label={t('common.cancel')}
                  variant="soft"
                  style={{ flex: 1 }}
                  onPress={resetPinForm}
                />
              </View>
            </View>
          )}
          {pinMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{pinMsg}</Text>
          ) : null}
          {db.settings.lockEnabled !== true ? (
            <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText }}>
              {t('security.pin.needLock')}
            </Text>
          ) : null}

          {securityMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{securityMsg}</Text>
          ) : null}
        </Card>

        <SectionTitle>{t('cats.title')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>
            {t('cats.expenseCount', { n: expenseCats.length })}
          </Text>
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 6 }}>
            {expenseCats.map((category) => (
              <View
                key={category.id}
                style={{
                  flexDirection: dirRow,
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 999,
                  backgroundColor: theme.cardAlt,
                }}
              >
                <Text style={{ color: theme.text, fontSize: 12.5 }}>
                  {category.emoji} {category.name}
                </Text>
                <Text
                  onPress={() => removeCategory(category.id)}
                  style={{ color: theme.expense, fontSize: 13, fontWeight: '900' }}
                >
                  ×
                </Text>
              </View>
            ))}
          </View>

          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>
            {t('cats.incomeCount', { n: incomeCats.length })}
          </Text>
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 6 }}>
            {incomeCats.map((category) => (
              <View
                key={category.id}
                style={{
                  flexDirection: dirRow,
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 999,
                  backgroundColor: theme.cardAlt,
                }}
              >
                <Text style={{ color: theme.text, fontSize: 12.5 }}>
                  {category.emoji} {category.name}
                </Text>
                <Text
                  onPress={() => removeCategory(category.id)}
                  style={{ color: theme.expense, fontSize: 13, fontWeight: '900' }}
                >
                  ×
                </Text>
              </View>
            ))}
          </View>

          <Segmented
            value={catKind}
            onChange={setCatKind}
            options={[
              { value: 'expense', label: t('cats.kindExpense') },
              { value: 'income', label: t('cats.kindIncome') },
            ]}
          />
          <Field label={t('cats.newName')} value={catName} onChangeText={setCatName} placeholder={t('cats.namePh')} />
          <Field label={t('cats.emoji')} value={catEmoji} onChangeText={setCatEmoji} placeholder="☕" />
          <Btn label={t('cats.add')} variant="soft" onPress={submitCategory} />
          {catMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{catMsg}</Text>
          ) : null}
        </Card>

        <SectionTitle>{t('folder.title')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('folder.note')}
          </Text>
          <Text
            style={{
              color: folderPerm ? theme.primary : theme.muted,
              fontSize: 12,
              fontWeight: '800',
              textAlign: alignText,
            }}
          >
            {folderPerm ? t('folder.granted') : t('folder.missing')}
          </Text>
          <View style={{ flexDirection: dirRow, gap: 8 }}>
            <Btn
              label={folderPerm ? t('folder.change') : t('folder.choose')}
              variant="soft"
              style={{ flex: 1 }}
              disabled={folderBusy}
              onPress={chooseFolder}
            />
            {folderPerm ? (
              <Btn
                label={t('folder.refresh')}
                variant="ghost"
                style={{ flex: 1 }}
                disabled={folderBusy}
                onPress={() => {
                  void listBackups().then(setFolderFiles);
                }}
              />
            ) : null}
          </View>

          <Field
            label={t('folder.pinPrompt')}
            value={mfzPin}
            onChangeText={setMfzPin}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder={t('lock.pinHint')}
          />
          <Btn
            label={t('folder.export')}
            icon="🔐"
            disabled={folderBusy || pinSet !== true || !folderPerm}
            onPress={() => void exportMfz()}
          />
          <Btn
            label={t('folder.importExternal')}
            variant="soft"
            disabled={folderBusy || pinSet !== true}
            onPress={() => void restoreFromExternal()}
          />

          <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText }}>
            {t('folder.importFolder')}
          </Text>
          {folderFiles.length === 0 ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
              {t('folder.empty')}
            </Text>
          ) : (
            folderFiles.map((entry) => (
              <Text
                key={entry.uri}
                onPress={() => {
                  if (!folderBusy) void restoreFromFolder(entry);
                }}
                style={{ color: theme.primary, fontSize: 12.5, fontWeight: '800', textAlign: alignText }}
              >
                📄 {entry.name}
              </Text>
            ))
          )}
          {pinSet !== true ? (
            <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText }}>
              {t('folder.needPin')}
            </Text>
          ) : null}
          {folderMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{folderMsg}</Text>
          ) : null}
        </Card>

        <SectionTitle>{t('export.title')}</SectionTitle>
        <Card>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8, textAlign: alignText }}>
            {t('export.note')}
          </Text>
          <Btn label={t('export.pdfMonth')} onPress={() => sharePdf(monthlyReportHtml(db, todayMonthKey()), t('export.pdfName'))} />
          <Btn label={t('export.csvAll')} variant="soft" onPress={() => shareCsv(txsToCsv(db, db.txs), t('export.csvName'))} />
        </Card>

        <SectionTitle>{t('csv.title')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{t('csv.hint')}</Text>
          <Btn
            label={t('settings.importCsv')}
            icon="📥"
            variant="soft"
            onPress={() => router.push('/import-csv')}
          />
        </Card>

        <SectionTitle>{t('settings.notifyTitle')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('settings.notifyHint')}
          </Text>
          <Btn
            label={t('settings.notifyRefresh')}
            icon="🔔"
            variant="soft"
            onPress={rescheduleNotifications}
          />
          {notifyMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{notifyMsg}</Text>
          ) : null}
        </Card>

        <SectionTitle>{t('backup.title')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('backup.note')}
          </Text>
          <Btn
            label={t('backup.exportFile')}
            icon="📤"
            variant="soft"
            onPress={exportBackupToFile}
          />
          <Btn label={t('backup.importFile')} icon="📥" onPress={importBackupFromFile} />
          <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>
            {t('backup.fileNote')}
          </Text>
          {backupMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{backupMsg}</Text>
          ) : null}
        </Card>

        <SectionTitle>{t('backups.title')}</SectionTitle>
        <Card style={{ gap: 8 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('backups.note')}
          </Text>
          {backups.length === 0 ? (
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>
              {t('backups.empty')}
            </Text>
          ) : (
            backups.map((item, index) => (
              <View key={item.day}>
                {index > 0 ? <Divider /> : null}
                <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8, paddingVertical: 4 }}>
                  <Text style={{ color: theme.text, fontSize: 12.5, flex: 1, textAlign: alignText }}>
                    {backupLabel(item)}
                  </Text>
                  {restoreArmed === item.day ? (
                    <View style={{ flexDirection: dirRow, gap: 6 }}>
                      <Text
                        onPress={() => restoreBackup(item)}
                        style={{ color: theme.expense, fontWeight: '900', fontSize: 12.5 }}
                      >
                        {t('backups.confirmRestore')}
                      </Text>
                      <Text
                        onPress={() => setRestoreArmed(null)}
                        style={{ color: theme.muted, fontWeight: '800', fontSize: 12.5 }}
                      >
                        {t('settings.rates.cancel')}
                      </Text>
                    </View>
                  ) : (
                    <Text
                      onPress={() => setRestoreArmed(item.day)}
                      style={{ color: theme.primary, fontWeight: '800', fontSize: 12.5 }}
                    >
                      {t('backups.restore')}
                    </Text>
                  )}
                </View>
              </View>
            ))
          )}
          {preRestore ? (
            <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8, paddingTop: 4 }}>
              <Text style={{ color: theme.muted, fontSize: 11.5, flex: 1, textAlign: alignText }}>
                {t('backups.safetyCopy')}
              </Text>
              <Text
                onPress={undoRestore}
                style={{ color: theme.primary, fontWeight: '800', fontSize: 12.5 }}
              >
                {t('backups.undo')}
              </Text>
            </View>
          ) : null}
        </Card>

        <SectionTitle>{t('profiles.switch')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <Btn label={t('profiles.switchHint')} variant="soft" onPress={() => router.push('/profiles')} />
        </Card>

        <SectionTitle>{t('danger.title')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          {confirmReset ? (
            <View style={{ flexDirection: dirRow, gap: 8 }}>
              <Btn
                label={t('danger.confirmWipe')}
                variant="danger"
                style={{ flex: 1 }}
                onPress={async () => {
                  await resetAll();
                  setConfirmReset(false);
                  setBackupMsg(t('danger.wiped'));
                }}
              />
              <Btn label={t('danger.cancel')} variant="soft" style={{ flex: 1 }} onPress={() => setConfirmReset(false)} />
            </View>
          ) : (
            <Btn label={t('danger.wipeAll')} variant="ghost" onPress={() => setConfirmReset(true)} />
          )}
          <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText }}>
            {t('settings.footer', { ver: Constants.expoConfig?.version ?? '' })}
          </Text>
        </Card>
      </Screen>
      <TabBar />
    </View>
  );
}
