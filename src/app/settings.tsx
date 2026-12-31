import AsyncStorage from '@react-native-async-storage/async-storage';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { webLedgerReady } from '../lib/web-ledger';
import { jadeHeader, roseAction } from '../theme/design-tokens';
import { jadePill } from '../theme/design-tokens';
import { UpdateControls } from '../components/Updates';
import { preservesPayments } from '../lib/payment-integrity';
import { KeyboardActions } from '../components/KeyboardScrollView';
import { localizeLegacyName } from '../lib/default-names';
import { notifyPinChanged, subscribeAppLocked } from '../lib/lock-signal';
import { useCloseOnAppStateLoss } from '../lib/app-state-close';
import { AppIcon, resolveAppIconName } from '../components/AppIcon';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/AppText';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { KeyboardAwareModal } from '../components/KeyboardAwareModal';
import { AppKeyboardContainer } from '../components/AppKeyboardContainer';
import { ScreenTransition, SettingsSectionCascade, SettingsUnfold, SettingsUnfoldChevron, JadePressable } from '../components/JadeMotion';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation, useResponsiveLayout } from '../components/ResponsiveNavigation';
import { CollapsibleSection } from '../components/CollapsibleSection';
import {
  Btn,
  IconTile,
  Empty,
  Card,
  Divider,
  Field,
  Header,
  Screen,
  SectionTitle,
  Segmented,
  Tag,
  useAppLayout,
} from '../components/ui';
import { CURRENCIES, rateQuote, MAX_RATE } from '../lib/money';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getContentMaxWidth } from '../theme/design-tokens';
import { phoneTabOverlay, screenBottomPadding } from '../lib/keyboard-insets';
import { isolateBidi } from '../lib/rtl';
import appConfig from '../../app.json';
import { normalizeDigits } from '../security/pin/normalizePin';
import { backupLabel, loadBackups, saveRestoreSnapshot, loadRestoreSnapshot, type StoredBackup } from '../lib/backups';
import { checkBiometric, type BiometricStatus } from '../lib/security';
import {
  biometricIconName,
  biometricPrefersFace,
  biometricPrefersFingerprint,
  effectiveBiometricPreference,
  normalizeBiometricPreference,
  type BiometricPreference,
} from '../lib/biometric';
import {
  AUTO_LOCK_LABEL_KEYS,
  AUTO_LOCK_MODES,
  computeLockAvailability,
  normalizeAutoLockMode,
} from '../lib/lock-guard';
import { PINSetupModal } from '../components/PINSetupModal';
import { LiveLedgerCard } from '../components/LiveLedgerCard';
import { ReportPreviewModal } from '../components/ReportPreviewModal';
import { reportPreviewTitle } from '../lib/report-preview';
import { fetchRatesSafe, type FetchedRates } from '../lib/rates';
import { getProfileScope, parseExternalLedger } from '../lib/storage';
import { MAX_BACKUP_BYTES, validBackupSize } from '../lib/backup-bounds';
import { requestConfirm, requestNotice } from '../lib/confirm-queue';
import { preservePrivacySettings } from '../lib/privacy-settings';
import {
  buildMfzFileName,
  decryptBackupFromMfzFast,
  encryptBackupToMfzFast,
  hasPinSet,
  MFZ_KDF_ITERATIONS,
  parseMfzHeader,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  passphraseStrength,
  validateBackupPassphrase,
  validatePinFormat,
  verifyExportPin,
  type BackupPassphraseReason,
} from '../lib/pin-access';
import {
  getCryptModeAsync,
  isFallbackCompatEnabled,
  setFallbackCompatEnabled,
  type CryptMode,
} from '../lib/guarded-crypt';
import { guardPlaintextExport } from '../lib/pdf-guard';
import { requestExportProof } from '../components/ExportProof';
import {
  decodeSafName,
  initFolder,
  listAllBackups,
  readAnyText,
  requestFolderSelection,
  saveBackupQuiet,
  selectedFolderName,
  type FolderEntry,
  type FolderPermission,
  type SavedCopies,
} from '../lib/mahfazati-folder';
import {
  createSpace,
  createUser,
  exportUserBundle,
  getActiveUser,
  importUserBundle,
  BundleValidationError,
  isCurrentUserAdmin,
  listUsers,
  logoutToUserGate,
  parseUserBundle,
  signInUser,
  type UserBundle,
  type UserMeta,
} from '../lib/profiles';
import { useStore } from '../lib/store';
import type { Currency, RateQuote } from '../lib/types';
import { useI18n } from '../lib/i18n';
import { getMigrationStatus, migrateCryptoV1ToV2, type MigrationStatus } from '../lib/migration';
import { monthlyReportHtml, txsToCsv } from '../lib/export';
import { forceExtension, saveCsvToFolders, savePdfToFolders, shareTextFile } from '../lib/share';
import { refreshNotifications } from '../lib/notifications';
import { todayMonthKey } from '../lib/selectors';
import { runIntegrityCheck } from '../lib/analytics';
import { getEnabledSettingsSections } from '../core/registry/settingsSections';
import { flags } from '../core/flags';
import EmergencyRecoverySetupScreen from '../components/recovery/EmergencyRecoverySetupScreen';
import {
  isRecoveryFlowError,
  isRecoveryHostError,
  isRecoveryStoreError,
  ensureSpaceKeyRing,
  hasRecoveryKey,
  loadRecoverySlotMetadata,
  loadSpaceKeyRing,
  recoverKeyRingWithRecoveryKey,
  recoveryReminderState,
  revokeRecoveryKey,
  runPinGatedRecoveryAction,
  setAnnualReminderEnabled,
  timingSafeEqualBytes,
  type RecoverySlotMetadata,
} from '../security/recovery';

/** العملات القابلة للتعديل (الليرة ثابتة ١/١) */
const EDITABLE: Currency[] = ['USD', 'EUR', 'TRY', 'CNY'];

/**
 * 🔷 v4.0.0 / Phase 4A-3 — مجموعات أكورديون الإعدادات الخمس.
 * واحدة فقط مفتوحة في المرة، و«المظهر واللغة» مفتوحة افتراضياً حتى لا تفتح
 * الشاشة فارغة. كل محتوى مجموعة يُركَّب عند فتحها فقط (لا تصيير خفيّ لبقية
 * المجموعات)، والحالة في الشاشة نفسها — لا مخزون ولا حفظ مطلوب.
 */
type SettingsGroup = 'appearance' | 'security' | 'currencies' | 'categories' | 'backup' | 'about';

function formatDate(iso?: string, t?: (k: string) => string): string {
  if (!iso) return t ? t('settings.noRate') : '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} · ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

/**
 * ترجمة أسباب ضعف كلمة مرور النسخة الاحتياطية.
 * الرموز تأتي من `validateBackupPassphrase` بالإنجليزية الثابتة، وهنا فقط تُعرض بالعربية.
 */
function passReasonText(
  reasons: BackupPassphraseReason[],
  t: (key: string, params?: Record<string, string | number>) => string
): string {
  const map: Record<BackupPassphraseReason, string> = {
    'too-short': 'backup2.passReason.tooShort',
    'no-letter': 'backup2.passReason.noLetter',
    'no-digit': 'backup2.passReason.noDigit',
    'weak-symbols': 'backup2.passReason.weakSymbols',
  };
  return reasons.map((reason) => t(map[reason])).join(' · ');
}

/**
 * حاجز أخطاء أقسام المزايا: إن رمى مكوّن قسمٍ مسجَّل خطأً أثناء العرض، لا يسقط
 * معه كل شاشة الإعدادات — تستبدل تلك البطاقة برسالة هادئة واحدة من كتالوغ
 * الترجمة. (صنف بلا hooks عمداً: النص واللون يصلان كخصائص من الشاشة الأم.)
 */
class FeatureSectionBoundary extends React.Component<
  { children: React.ReactNode; fallback: string; color: string },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <Text style={{ color: this.props.color, fontSize: 12 }}>{this.props.fallback}</Text>;
    }
    return this.props.children;
  }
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

/**
 * 🔷 v4.0.0 / Phase 4A-4 — بطاقة `Accordion` فعلية (Inline Expansion).
 *
 * الفرق عن 4A-3: كانت الترويسات خمس بطاقاتٍ منفصلة والمحتوى يُركَّب أسفلها كلها
 * (خارج البطاقة)، فيبدو «فتح الإعدادات» كأنه تنقّل بين صفحات. الآن الرأس والمحتوى
 * **داخل حاوية البطاقة نفسها**: عند النقر يتمدّد المحتوى تحت الرأس وتنزاح البطاقات
 * التي تحته للأسفل بشكل طبيعي، بلا أي قسم منفصل أو بطاقة إضافية.
 *
 * - الرأس زر كامل (هدف لمس ≥ 56dp) بحالة `expanded` لقارئ الشاشة.
 * - المحتوى لا يُركَّب إطلاقاً وهو مغلق (`expanded ? children : null`).
 * - السهم يدور بالزاوية (يعمل في RTL وLTR بلا محرف مقلوب).
 */
function SettingsGroupCard({
  icon,
  title,
  summary,
  expanded,
  onPress,
  children,
}: {
  icon: string;
  title: string;
  summary?: string;
  expanded: boolean;
  onPress: () => void;
  children?: React.ReactNode;
}) {
  const theme = useStore().theme;
  const { rowStyle, textStyle } = useAppLayout();
  const { isMasterDetail } = useResponsiveLayout();
  const { isRTL } = useAppLayout();
  const disclosure = isMasterDetail ? (isRTL ? 'chevron-left' : 'chevron-right') : 'chevron-down';
  return (
    <Card style={{ padding: 0, borderRadius: 16, borderWidth: 1, overflow: 'hidden', gap: 0 }}>
      <JadePressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        style={({ pressed }) => ({
          ...rowStyle,
          alignItems: 'center',
          gap: 10,
          minHeight: 66, paddingVertical: 9, paddingHorizontal: 14,
          borderTopLeftRadius: 15, borderTopRightRadius: 15,
          ...(expanded && !isMasterDetail
            ? {borderBottomLeftRadius: 0, borderBottomRightRadius: 0}
            : {borderBottomLeftRadius: 15, borderBottomRightRadius: 15}),
          backgroundColor: expanded ? theme.primarySoft : theme.card,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        <IconTile name={resolveAppIconName(icon)} section={icon} />
        <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
          <Text
            style={[textStyle, { color: expanded ? theme.primary : theme.text, fontWeight: '600', fontSize: 15 }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            {title}
          </Text>
          {summary ? (
            <Text
              style={[textStyle, { color: theme.muted, fontSize: 13 }]}
              numberOfLines={2}
              maxFontSizeMultiplier={1.2}
            >
              {summary}
            </Text>
          ) : null}
        </View>
        {isMasterDetail ? (
          <AppIcon name={disclosure} color={theme.muted} size={19} />
        ) : (
          <SettingsUnfoldChevron expanded={expanded}>
            <AppIcon name="chevron-down" color={theme.muted} size={19} />
          </SettingsUnfoldChevron>
        )}
      </JadePressable>
      {expanded ? !isMasterDetail && (
        <SettingsUnfold style={{ gap: 12, padding: 14 }}>
          {children}
        </SettingsUnfold>
      ) : null}
    </Card>
  );
}

function SettingsPanels({children}: {children: React.ReactNode}) {
  const {theme} = useStore();
  const { isMasterDetail } = useResponsiveLayout();
  const { rowStyle } = useAppLayout();
  const { t } = useI18n();
  const groups = React.Children.toArray(children).filter(
    (child): child is React.ReactElement<React.ComponentProps<typeof SettingsGroupCard>> =>
      React.isValidElement(child) && child.type === SettingsGroupCard
  );
  const current = groups.find(child => child.props.expanded);
  return (
    <View style={[isMasterDetail ? rowStyle : {flexDirection:'column'}, {gap:isMasterDetail?24:18}]}>
      <View style={{gap:18,width:isMasterDetail ? 384 : '100%',flexShrink:1}}>
        {groups.map((child, i) => (
          <SettingsSectionCascade index={i} key={child.key ?? i}>
            {isMasterDetail ? React.cloneElement(child,{children:null}) : child}
          </SettingsSectionCascade>
        ))}
      </View>
      {isMasterDetail && <View style={{flex:1,minWidth:400}}>
        <Card style={{gap:0,padding:0,borderRadius:16,borderWidth:1,overflow:'hidden'}}>
          <View style={{padding:16,backgroundColor:current ? theme.primarySoft : theme.card}}>
            <SectionTitle>{current?.props.title ?? t('settings.title')}</SectionTitle>
          </View><SettingsUnfold key={current?.props.title ?? 'empty'} style={{padding:14,gap:14}}>
          {current ? current.props.children : <Empty emoji="settings" text={t('settings.chooseGroup')} />}</SettingsUnfold>
        </Card>
      </View>}
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { rowStyle, textStyle, isRTL } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { width } = useWindowDimensions();
  const contentMaxWidth = getContentMaxWidth(width);
  // v3.8.1: هامش سفلي يحترم شريط الإيماءات — أزرار النسخ الاحتياطي/الاستعادة
  // وآخر المحتوى لا تستقر تحت الـ gesture bar على التابلت/الهاتف.
  const insets = useSafeAreaInsets();
  const {
    db,
    ready,
    theme,
    setTheme,
    updateSettings, updateSettingsNow,
    addCategory,
    removeCategory,
    resetAll,
    replaceDB,
    switchProfile,
    reloadActiveProfile,
  } = useStore();
  const { t, locale, currencyLabel } = useI18n();

  const [migrationStatus, setMigrationStatus] = useState<MigrationStatus>('pending');
  const upgradeKey = 'mahfazati.upgradeNotice.v2.' + (getProfileScope() ?? 'local');
  const [noticeFor, setNoticeFor] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void AsyncStorage.getItem(upgradeKey).then(value => {
      if (current) setNoticeFor(value === 'dismissed' ? null : upgradeKey);
    }).catch(() => { if (current) setNoticeFor(upgradeKey); });
    return () => { current = false; };
  }, [upgradeKey]);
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

  // التصنيفات — أكورديون مطوي افتراضياً
  const [catsOpen, setCatsOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catSymbol, setCatSymbol] = useState('🏷️');
  const [catEmoji, setCatEmoji] = useState('');
  const [catKind, setCatKind] = useState<'expense' | 'income'>('expense');
  const [catMsg, setCatMsg] = useState('');

  // أسعار الصرف — أكورديون مطوي افتراضياً (سطر ملخّص واحد فقط)
  const { panel } = useLocalSearchParams<{panel?:string}>();
  const [ratesOpen, setRatesOpen] = useState(panel === 'currencies');

  const [backupMsg, setBackupMsg] = useState('');
  const [exportMsg, setExportMsg] = useState('');

  /* ================= أكورديون الإعدادات (5 مجموعات) ================= */
  /**
   * 🔷 v4.0.0 / Phase 4A-4: **كل البطاقات الخمس مغلقة افتراضياً** (null).
   * كانت «المظهر واللغة» مفتوحة في 4A-3، وهو ما منعه دستور 4A-4: الشاشة تُفتح
   * على خمس بطاقات رؤوس فقط، ولا محتوى ظاهر ولا سطر إصدار مكرّر أسفل الخامسة.
   */
  const [pickedGroup, setSettingsGroup] = useState<SettingsGroup | null>(null);
  const [leftShortcut, setLeftShortcut] = useState(false);
  const settingsGroup = !leftShortcut && (panel === 'security' || panel === 'currencies' || panel === 'backup' || panel === 'about') ? panel : pickedGroup;
  /** «خيارات تقنية متقدمة» داخل «حول التطبيق» — مغلق افتراضياً (قرار Phase 4A-3) */
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const toggleGroup = (group: SettingsGroup) => {
    setLeftShortcut(true);
    setSettingsGroup(settingsGroup === group ? null : group);
  };

  /** وضع تشفير البيانات الحالي — عرض للقراءة فقط، لا يغيّر أي مفتاح */
  const [cryptMode, setCryptMode] = useState<CryptMode | 'web'>(Platform.OS === 'web' ? 'locked' : 'secure');
  /** وضع توافق الأجهزة (شاومي/MIUI): اختياري، افتراضياً معطّل */
  const [fallbackCompat, setFallbackCompat] = useState(false);
  /**
   * قراءة وضع التشفير ووضع التوافق مرة واحدة عند فتح الشاشة.
   * قراءة فقط: لا نولّد مفتاحاً ولا نغيّر وضعاً هنا — التغيير يحتاج ضغط المستخدم.
   */
  useEffect(() => {
    let alive = true;
    (async () => {
      if (Platform.OS === 'web') {
        const ready = await webLedgerReady();
        if (alive) setCryptMode(ready ? 'web' : 'locked');
        return;
      }
      try {
        const mode = await getCryptModeAsync();
        if (alive) setCryptMode(mode);
      } catch {
        // تعذّرت القراءة: نُبقي القيمة الافتراضية ولا نعرض حالة كاذبة
      }
      try {
        const compat = await isFallbackCompatEnabled();
        if (alive) setFallbackCompat(compat);
      } catch {
        // افتراضياً معطّل — وهو الخيار الآمن
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  /** الإصدار الحالي من إعدادات التطبيق — يُعرض كبيانات لا كزر */
  const currentVersion = appConfig.expo.version;
  const buildCode = String(appConfig.expo.android.versionCode);

  const integrity = useMemo(() => {
    try {
      return runIntegrityCheck(db);
    } catch {
      return { ok: false, issues: ['check-failed'], accountsChecked: 0, txCount: 0 };
    }
  }, [db]);

  /** اسم تقرير PDF الشهري: ‏Mahfazati-Report-YYYY-MM.pdf — الامتداد مضمون دائماً */
  const monthlyPdfName = () => forceExtension(`Mahfazati-Report-${todayMonthKey()}`, '.pdf');

  /**
   * 👁️ v3.9.2 — بوابة المعاينة الموحّدة لكل مسارات التصدير في هذه الشاشة.
  */
  const [exportPreview, setExportPreview] = useState<{
    kind: 'pdf' | 'csv';
    title: string;
    html: string;
    text?: string;
    fileName: string;
    summary?: string;
  } | null>(null);

  /**
   * تصدير التقرير الشهري: **معاينة أولاً** ثم حفظ صامت في مجلد محفظتي بعد قرار
   * المستخدم. لا كتابة أي ملف قبل رؤية ما سيُكتب (v3.9.2).
   */
  const openMonthlyPdfPreview = () => {
    setExportMsg('');
    try {
      const name = monthlyPdfName();
      setExportPreview({
        kind: 'pdf',
        title: reportPreviewTitle('monthly', locale, todayMonthKey()),
        html: monthlyReportHtml(db, todayMonthKey()),
        fileName: name,
        summary: t('export.pdfMonth'),
      });
    } catch {
      setExportMsg(t('export.saveFailed'));
    }
  };

  /**
   * تصدير كل الحركات CSV: **معاينة نصية** أولاً (CSV لا HTML له) ثم حفظ صامت في
   * مجلد محفظتي (داخلي + خارجي عند التصريح) — لا ملف قبل قرار المستخدم.
   */
  const openCsvPreview = () => {
    setExportMsg('');
    try {
      const csv = txsToCsv(db, db.txs);
      const name = forceExtension(t('export.csvName'), '.csv');
      setExportPreview({
        kind: 'csv',
        title: reportPreviewTitle('selected', locale, t('export.csvName')),
        html: '',
        text: csv,
        fileName: name,
        summary: t('export.csvName'),
      });
    } catch {
      setExportMsg(t('export.csvFailed'));
    }
  };

  /**
   * تنفيذ الحفظ بعد قرار المستخدم في المعاينة: حارس التصدير أولاً (مع إخفاء المبالغ
   * لا يُنتج التطبيق ملفاً صريحاً بلا إثبات حضور)، ثم الحفظ الهادئ.
   */
  const saveExportPreview = async (): Promise<boolean> => {
    if (!exportPreview) return false;
    const allowed = await guardPlaintextExport({
      kind: exportPreview.kind,
      hideAmounts: db.settings.hideAmounts === true,
      t,
      verify: () => requestExportProof(exportPreview.kind),
    });
    if (!allowed) return false;
    const destination = folderPerm;
    const failed = exportPreview.kind === 'pdf' ? 'export.saveFailed' : 'export.csvFailed';
    try {
      const saved = exportPreview.kind === 'pdf'
        ? await savePdfToFolders(exportPreview.html, exportPreview.fileName, destination)
        : await saveCsvToFolders(exportPreview.text ?? '', exportPreview.fileName, destination);
      setExportMsg(saveDestinationMessage(saved, destination, failed));
      return !!(saved.internal || saved.external);
    } catch {
      setExportMsg(t(failed));
      return false;
    }
  };

  const [confirmReset, setConfirmReset] = useState(false);

  /* ================= مستخدمو الجهاز (بطاقة المدير) ================= */
  const [usersAdmin, setUsersAdmin] = useState(false);
  const [deviceUsers, setDeviceUsers] = useState<UserMeta[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [newUserName, setNewUserName] = useState('');
  const [usersBusy, setUsersBusy] = useState(false);
  const [usersMsg, setUsersMsg] = useState('');

  /** يقرأ صلاحية المدير + قائمة المستخدمين — غير المدير لا يرى القائمة إطلاقاً */
  const refreshDeviceUsers = async () => {
    try {
      const admin = await isCurrentUserAdmin();
      const me = await getActiveUser();
      setUsersAdmin(admin === true);
      setActiveUserId(me?.id ?? null);
      setDeviceUsers(admin ? await listUsers() : []);
    } catch {
      setUsersAdmin(false);
      setDeviceUsers([]);
    }
  };

  useFocusEffect(React.useCallback(() => { void refreshDeviceUsers(); }, []));

  /** إضافة مستخدم جديد + مساحته الافتراضية (المستخدم بلا مساحة لا يستطيع الدخول) */
  const addDeviceUser = async () => {
    const name = newUserName.trim();
    if (!name || usersBusy) return;
    setUsersBusy(true);
    setUsersMsg('');
    try {
      const created = await createUser(name);
      await createSpace(t('wallet.name'), created.id);
      setNewUserName('');
      setUsersMsg(t('cats.added'));
      await refreshDeviceUsers();
    } catch {
      setUsersMsg(t('settings.rates.errUnknown'));
    } finally {
      setUsersBusy(false);
    }
  };

  /** تبديل المستخدم: تفعيل أول مساحة له، وإلا العودة لبوابة المستخدمين */
  const switchDeviceUser = async (user: UserMeta) => {
    if (usersBusy || user.id === activeUserId) return;
    setUsersBusy(true);
    setUsersMsg('');
    try {
      const firstSpaceId = await signInUser(user.id);
      if (firstSpaceId) {
        await switchProfile(firstSpaceId);
        router.replace('/');
        return;
      }
      // مستخدم بلا مساحة (أو تعذّر التفعيل): نرجع لبوابة المستخدمين ليختار بنفسه
      await logoutToUserGate();
      router.replace('/');
    } catch {
      setUsersMsg(t('profiles.switchFailed'));
    } finally {
      setUsersBusy(false);
    }
  };

  /** خروج من الحساب الحالي — متاح لكل مستخدم (مديراً كان أم لا) */
  const logoutDeviceUser = async () => {
    if (usersBusy) return;
    setUsersBusy(true);
    setUsersMsg('');
    try {
      await logoutToUserGate();
      router.replace('/');
    } catch {
      setUsersMsg(t('profiles.switchFailed'));
    } finally {
      setUsersBusy(false);
    }
  };

  // النسخ الداخلية اليومية
  const [backups, setBackups] = useState<StoredBackup[]>([]);
  const [restoreArmed, setRestoreArmed] = useState<string | null>(null);
  const [preRestore, setPreRestore] = useState<StoredBackup | null>(null);
  const [biometric, setBiometric] = useState<BiometricStatus>({
    available: false,
    enrolled: false,
    label: t('lock.fingerprint'),
    level: 'NONE',
    supportedTypes: [],
  });
  const [securityMsg, setSecurityMsg] = useState('');
  /**
   * تفعيل القفل بانتظار ضبط الرمز: يبقى القفل معطلاً حتى حفظ الرمز،
   * ونموذج ضبط الرمز مفتوح لهذا السبب وحده. إلغاؤه يعيد القفل إلى «معطّل» — فلا يبقى
   * قفل بلا أي وسيلة فتح.
   */
  const [lockPinPending, setLockPinPending] = useState<'pin'|'bio'|null>(null);

  /* ================= 🗝️ مفتاح استرداد الطوارئ (WS-H2) ================= */

  /** معرّف المساحة النشطة — كل مفاتيح الطوارئ معزولة لكل مساحة */
  const [recoverySpaceId, setRecoverySpaceId] = useState('');
  /** هل توجد فتحة مفتاح طوارئ محفوظة لهذه المساحة؟ */
  const [recoveryHasKey, setRecoveryHasKey] = useState(false);
  /** البيانات الوصفية (تاريخ الإنشاء/آخر تحقق + تفضيل التذكير) — بلا أسرار */
  const [recoveryMeta, setRecoveryMeta] = useState<RecoverySlotMetadata | null>(null);
  /** رسالة الحالة تحت البطاقة (نجاح/فشل موجز) */
  const [recoveryMsg, setRecoveryMsg] = useState('');
  /** عملية طوارئ جارية (إنشاء/إلغاء/اختبار) — تُعطّل الأزرار */
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  /** نوع الشاشة/اللوحة المفتوحة الآن */
  const [recoveryPanel, setRecoveryPanel] = useState<'none' | 'provision' | 'rotate' | 'revoke' | 'reminder' | 'test'>('none');
  /** المفتاح الحالي للـ`KeyRing` — يُقرأ عند الحاجة فقط ولا يُحفظ في حالة دائمة */
  const [recoveryKeyRing, setRecoveryKeyRing] = useState<Uint8Array | null>(null);
  /** بوابة `PIN` فقط: الرمز الحالي المكتوب ورسالته */
  const [recoveryPin, setRecoveryPin] = useState('');
  const [recoveryPinMsg, setRecoveryPinMsg] = useState('');
  /** مفتاح الورق المكتوب في لوحة الاختبار */
  const [recoveryTestKey, setRecoveryTestKey] = useState('');
  /** نتيجة اختبار المفتاح */
  const [recoveryTestMsg, setRecoveryTestMsg] = useState('');

  /**
   * قراءة حالة مفتاح الطوارئ (قراءة فقط، بلا `KDF`): وجود السجل + بياناته الوصفية.
   * أي فشل = «لا مفتاح» فقط، ولا يمنع بقية شاشة الإعدادات.
   */
  const refreshRecoveryState = async () => {
    const spaceId = getProfileScope() ?? '';
    setRecoverySpaceId(spaceId);
    if (!spaceId) {
      setRecoveryHasKey(false);
      setRecoveryMeta(null);
      return;
    }
    const [present, meta] = await Promise.all([
      hasRecoveryKey(spaceId).catch(() => false),
      loadRecoverySlotMetadata(spaceId).catch(() => null),
    ]);
    setRecoveryHasKey(present);
    setRecoveryMeta(meta);
  };

  /**
   * تُقرأ الحالة مرة عند الإقلاع ومرة عند تغيّر المساحة النشطة: `getProfileScope`
   * لا يُضبط إلا بعد اكتمال الإقلاع، وقراءته قبل ذلك تعطي مساحة فارغة.
   */
  useFocusEffect(React.useCallback(() => {
    if (ready) void refreshRecoveryState();
  }, [ready]));

  /** تذكير سنوي اختياري (معطّل افتراضياً): الحالة المحسوبة من البيانات الوصفية */
  const recoveryReminder = useMemo(() => recoveryReminderState(recoveryMeta), [recoveryMeta]);

  /**
   * تنبيه لطيف داخل التطبيق عند مرور ٣٦٥ يوماً على آخر تحقق — **لا يُطلق إلا**
   * إذا فعّل المستخدم التذكير صراحةً، ولا يظهران معاً في كل مرة يفتح فيها الشاشة.
   */
  const recoveryDueDismissed = React.useRef(false);
  useEffect(() => {
    if (!recoveryReminder.due || recoveryDueDismissed.current) return;
    recoveryDueDismissed.current = true;
    // 🪟 v3.9.1: تذكير «مرّ عام على آخر تحقق» في نافذة بهوية التطبيق
    void requestConfirm({
      message: t('recovery.reminder.dueBody', { days: recoveryReminder.daysSinceVerified ?? 0 }),
      title: t('recovery.reminder.dueTitle'),
      confirmLabel: t('recovery.reminder.dueCta'),
      cancelLabel: t('common.cancel'),
      icon: '🔔',
    }).then((ok) => {
      if (!ok) return;
      setRecoveryTestMsg('');
      setRecoveryTestKey('');
      setRecoveryPanel('test');
    });
  }, [recoveryReminder.daysSinceVerified, recoveryReminder.due, t]);

  /** جلب الـ`KeyRing` الحي (قراءة فقط) قبل فتح شاشة الإنشاء/التدوير */
  const openRecoverySetup = async (mode: 'provision' | 'rotate') => {
    if (recoveryBusy) return;
    if (!recoverySpaceId) {
      // لا معرّف مساحة = لا مفتاح يُقرأ ولا يُنشأ (الفشل مغلق)
      setRecoveryMsg(t('recovery.keysUnavailable'));
      return;
    }
    if (pinSet !== true && !(await hasPinSet().catch(() => false))) {
      // بوابة PIN فقط: بلا رمز مضبوط لا يوجد تحقق ممكن — ولا يُنشأ مفتاح بلا بوابة
      setRecoveryMsg(t('recovery.gate.noPin'));
      return;
    }
    setRecoveryMsg('');
    setRecoveryPin('');
    setRecoveryPinMsg('');
    setRecoveryBusy(true);
    try {
      /**
       * 🔒 v3.9.3 — `ensureSpaceKeyRing` بدل `loadSpaceKeyRing`:
       * على جهاز جديد لم تكن مفاتيح المساحة قد وُلّدت بعد (لا حركة تُنشئ التشفير)،
       * فكانت القراءة الصارمة ترمي `space-keys-unavailable` وتظهر رسالة الخطأ قبل
       * بوابة PIN — فلا يمكن إنشاء مفتاح طوارئ على تثبيت جديد إطلاقاً.
       * التهيئة idempotent ولا تُبدّل مفتاحاً قائماً (لا يفقد أي سجل مشفّر).
       */
      const ring = await ensureSpaceKeyRing(recoverySpaceId);
      setRecoveryKeyRing(ring);
      setRecoveryPanel(mode);
    } catch (error) {
      // رسالة محدّدة: تعذّر تجهيز المفتاح شيء، وتعذّر القراءة شيء آخر
      setRecoveryMsg(
        isRecoveryHostError(error) ? t('recovery.keysUnavailable') : t('recovery.loadFailed')
      );
    } finally {
      setRecoveryBusy(false);
    }
  };

  /** مفتاح ترجمة رسالة بوابة `PIN` (الرموز من الطبقة الأمنية لا من الواجهة) */
  const recoveryPinErrorKey = (code: string) =>
    code === 'pin-invalid' ? 'pinInvalid' : code === 'pin-unavailable' ? 'checkFailed' : 'pinWrong';

  /**
   * إلغاء المفتاح: بوابة `PIN` فقط **قبل** الحذف، ثم تأكيد صريح.
   * `runPinGatedRecoveryAction` هي الدالة الوحيدة التي تنفّذ الحذف، ولا استدعاء
   * لـ`revokeRecoveryKey` خارجها في هذا الملف.
   */
  const [pendingReminder, setPendingReminder] = useState(false);
  const submitRecoveryGate = async () => {
    if (recoveryBusy) return;
    setRecoveryPinMsg('');
    setRecoveryBusy(true);
    try {
      await runPinGatedRecoveryAction({
        spaceId: recoverySpaceId,
        action: recoveryPanel === 'reminder' ? 'reminder' : 'revoke',
        pin: recoveryPin,
        run: async grant => {
          if (recoveryPanel === 'reminder') {
            setRecoveryMeta(await setAnnualReminderEnabled(recoverySpaceId, pendingReminder, grant));
          } else await revokeRecoveryKey(recoverySpaceId, grant);
        },
      });
      setRecoveryPin('');
      setRecoveryPanel('none');
      setRecoveryMsg(recoveryPanel === 'reminder' ? '' : t('recovery.revoke.done'));
      await refreshRecoveryState();
    } catch (error) {
      if (isRecoveryFlowError(error)) setRecoveryPinMsg(t(`recovery.gate.${recoveryPinErrorKey(error.code)}`));
      else if (recoveryPanel === 'reminder') setRecoveryMsg(t('recovery.reminder.toggleFailed'));
      else if (isRecoveryStoreError(error)) setRecoveryMsg(t('recovery.revoke.failed'));
      else setRecoveryMsg(t('recovery.revoke.failed'));
    } finally {
      setRecoveryBusy(false);
    }
  };

  /** تفعيل/تعطيل التذكير السنوي — يغيّر البيانات الوصفية فقط، بلا لمس أي مفتاح */
  const toggleRecoveryReminder = (enabled: boolean) => {
    if (recoveryBusy || !recoverySpaceId) return;
    setPendingReminder(enabled);
    setRecoveryPin('');
    setRecoveryPinMsg('');
    setRecoveryPanel('reminder');
  };

  /**
   * اختبار المفتاح الورقي **دون المساس بأي `KeyRing`**: يُفكّ المفتاح ويُقارن
   * بمفاتيح هذا الجهاز بايتاً ببايت، ولا يُكتب أي شيء إلا ختم `lastVerifiedAt`
   * الوصفي الذي يقوم به المخزن نفسه بعد نجاح الفك.
   */
  const submitRecoveryTest = async () => {
    if (recoveryBusy || !recoverySpaceId) return;
    setRecoveryBusy(true);
    setRecoveryTestMsg('');
    try {
      const recovered = await recoverKeyRingWithRecoveryKey(recoverySpaceId, recoveryTestKey);
      const stored = await loadSpaceKeyRing(recoverySpaceId);
      if (!timingSafeEqualBytes(recovered, stored)) {
        setRecoveryTestMsg(t('recovery.forgot.spaceMismatch'));
        return;
      }
      setRecoveryTestKey('');
      setRecoveryPanel('none');
      setRecoveryMsg(t('recovery.forgot.dataSafe'));
      await refreshRecoveryState();
    } catch (error) {
      if (isRecoveryStoreError(error) && error.code === 'slot-missing') {
        setRecoveryTestMsg(t('recovery.error.slotMissing'));
      } else if (isRecoveryHostError(error)) {
        setRecoveryTestMsg(t('recovery.loadFailed'));
      } else {
        setRecoveryTestMsg(t('recovery.error.keyInvalid'));
      }
    } finally {
      setRecoveryBusy(false);
    }
  };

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

  /* ================= النسخ الاحتياطي الموحّد (.mfz) ================= */
  // عدد مساحات المستخدم النشط — يظهر في القسم للتوضيح فقط
  /** معرّف المساحة النشطة — يُمرَّر لأقسام المزايا المسجَّلة في السجل */
  const featureSpaceId = getProfileScope() ?? '';


  /**
   * أقسام المزايا المسجَّلة في سجل الإعدادات (WS-0): تُقرأ مرة عند فتح الشاشة،
   * مرتبة حسب `order` ومفلترة بأعلام الميزات بنفس عقد السجل نفسه — أي علم موطأ
   * يُخفي قسمه، وأي علم غير معروف (أو غائب) يُعامل كـ«مفعّل». السجل الفارغ
   * (قبل التهيئة) لا يظهر له شيء إطلاقاً.
   */
  const featureSections = featureSpaceId ? getEnabledSettingsSections({ ...flags }) : [];

  // Optional Android SAF destination; the private Mahfazati folder is separate.
  const [folderPerm, setFolderPerm] = useState<FolderPermission | null>(null);
  const [folderFiles, setFolderFiles] = useState<FolderEntry[]>([]);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderMsg, setFolderMsg] = useState('');

  const folderLabel = (permission: FolderPermission | null) => {
    const name = selectedFolderName(permission);
    return name ? t('folder.namedDestination', { name }) : t('folder.selectedDestination');
  };

  const saveDestinationMessage = (saved: SavedCopies, permission: FolderPermission | null, failed: string) => {
    const lines: string[] = [];
    const folder = folderLabel(permission);
    if (saved.internal) lines.push(t('folder.savedPrivate', { name: decodeSafName(saved.internal) }));
    if (saved.external) lines.push(t('folder.savedSelected', { folder }));
    if (lines.length === 0) lines.push(t(failed));
    if (permission && !saved.external) lines.push(t('folder.saveSelectedFailed', { folder }));
    if (saved.external && !saved.internal) lines.push(t('folder.savePrivateFailed'));
    return lines.join('\n');
  };

  const refreshFolderList = async () => {
    try {
      setFolderFiles(await listAllBackups());
    } catch {
      setFolderFiles([]);
    }
  };

  useEffect(() => {
    initFolder()
      .then(async (perm) => {
        setFolderPerm(perm);
        await refreshFolderList();
      })
      .catch(() => setFolderPerm(null));
  }, []);

  const chooseFolder = async () => {
    setFolderBusy(true);
    setFolderMsg('');
    try {
      const selection = await requestFolderSelection();
      if (selection.status !== 'selected') {
        setFolderMsg(t(selection.status === 'cancelled' ? 'folder.selectionCancelled' : 'folder.selectionFailed'));
        return;
      }
      setFolderPerm(selection.permission);
      await refreshFolderList();
    } catch {
      setFolderMsg(t('folder.selectionFailed'));
    } finally {
      setFolderBusy(false);
    }
  };

  // إنشاء النسخة: لوحة كلمة مرور مستقلة عن رمز التطبيق (الافتراضي الآمن)
  const [pinPanel, setPinPanel] = useState<'none' | 'save' | 'share'>('none');
  const [backupPin, setBackupPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const backupEpoch = React.useRef(0);
  const backupScope = getProfileScope();
  const captureSession = () => {
    const epoch = backupEpoch.current;
    return () => epoch === backupEpoch.current && backupScope === getProfileScope();
  };
  /**
   * «استخدام رمز التطبيق»: عند وجود رمز تطبيق مضبوط يكون الافتراضي هو رمزه،
   * مع بقاء خيار كلمة مرور النسخة المستقلة متاحاً دائماً.
   */
  const [useAppLockPin, setUseAppLockPin] = useState(false);

  const startBackup = async (intent: 'save' | 'share') => {
    // عند وجود رمز تطبيق مضبوط يكون الافتراضي هو رمزه، مع بقاء خيار كلمة المرور المستقلة متاحاً
    const current = captureSession();
    const hasAppPin = await hasPinSet().catch(() => null);
    if (!current()) return;
    if (hasAppPin === null) {
      setBackupMsg(t('backup2.failed'));
      return;
    }
    setPinPanel(intent);
    setBackupPin('');
    setPinError('');
    setBackupMsg('');
    setUseAppLockPin(hasAppPin === true);
  };

  /**
   * المسار الموحّد: حزمة المستخدم النشط (كل مساحاته) ← تشفير بكلمة مرور النسخة ←
   * إمّا حفظ صامت (داخلي + خارجي) أو مشاركة عبر نافذة النظام عند الطلب فقط.
   *
   * عند وجود رمز تطبيق مضبوط يكون الافتراضي هو رمزه (بعد التحقق منه فعلياً)، مع
   * بقاء خيار كلمة مرور مستقلة (٨ محارف فأكثر) متاحاً لمن يريده.
   */
  const runBackup = async () => {
    if (backupBusy) return;
    const secret = backupPin.trim();
    if (!secret) {
      setPinError(useAppLockPin ? t('backup2.pinNeeded') : t('backup2.passNeeded'));
      return;
    }
    if (useAppLockPin) {
      if (!validatePinFormat(secret)) {
        setPinError(t('security.pin.invalid'));
        return;
      }
    } else {
      const check = validateBackupPassphrase(secret);
      if (!check.ok) {
        setPinError(t('backup2.passWeak', { why: passReasonText(check.reasons, t) }));
        return;
      }
    }
    setBackupBusy(true);
    setPinError('');
    setBackupMsg('');
    const current = captureSession();
    try {
      if (await hasPinSet() !== useAppLockPin || !current()) throw Error('backup-session-changed');
      if (useAppLockPin) {
        const result = await verifyExportPin(secret);
        if (!result.ok) {
          setPinError(result.remainingMs > 0
            ? t('lock.pinLocked', { n: Math.ceil(result.remainingMs / 1000) })
            : t('security.pin.wrong'));
          return;
        }
      }
      if (!current()) return;
      const bundle = await exportUserBundle();
      if (!current()) return;
      if (!bundle) {
        setBackupMsg(t('backup2.failed'));
        return;
      }
      const text = await encryptBackupToMfzFast(
        JSON.stringify(bundle),
        secret,
        {
          profileId: bundle.user.id,
          profileName: bundle.user.name,
        },
        new Date(),
        { kind: useAppLockPin ? 'app-pin' : 'strong' }
      );
      if (!current() || await hasPinSet() !== useAppLockPin || !current()) return;
      const name = buildMfzFileName(bundle.user.name);

      if (pinPanel === 'share') {
        const ok = await shareTextFile(text, name, 'application/octet-stream');
        setBackupMsg(ok ? t('backup2.shareSheetOpened') : t('backup.exportFailed'));
      } else {
        const destination = folderPerm;
        const saved = await saveBackupQuiet(name, text, destination);
        setBackupMsg(saveDestinationMessage(saved, destination, 'backup2.failed'));
        if (saved.internal || saved.external) {
          await refreshFolderList();
        }
      }
      setBackupPin('');
      setPinPanel('none');
    } catch {
      setBackupMsg(t('backup2.failed'));
    } finally {
      setBackupBusy(false);
    }
  };


  // الاسترجاع: النسخة المختارة + رمزها — كل النموذج يعيش داخل نافذة منبثقة
  const [pendingRestore, setPendingRestore] = useState<FolderEntry | null>(null);
  const [restorePin, setRestorePin] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [applyRestoreBusy, setApplyRestoreBusy] = useState(false);
  const [internalRestoreBusy, setInternalRestoreBusy] = useState(false);
  const [externalPickBusy, setExternalPickBusy] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState('');
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const restoreActive = restoreBusy || applyRestoreBusy || internalRestoreBusy || externalPickBusy;
  const expireSession = React.useCallback(() => { backupEpoch.current++; }, []);
  const invalidateBackup = React.useCallback(() => {
    expireSession();
    setBackupPin('');
    setPinPanel('none');
    setRestorePin('');
  }, [expireSession]);
  useCloseOnAppStateLoss(invalidateBackup);
  useEffect(() => {
    invalidateBackup();
    const unsubscribe = subscribeAppLocked(invalidateBackup);
    return () => {
      expireSession();
      unsubscribe();
    };
  }, [backupScope, invalidateBackup, expireSession]);

  /**
   * نافذة الاسترجاع الوحيدة: تُفتح فارغة من زر «استرجاع نسخة»، أو مباشرة على
   * النسخة المختارة من القائمة. اختيار جديد يفرّغ رمز النسخة السابق دائماً.
   * (كان هنا مسارَان متكرران — دُمجا في دالة واحدة بلا تغيير في السلوك.)
   */
  const openRestoreModal = (entry?: FolderEntry) => {
    if (restoreActive) return;
    if (entry) setPendingRestore(entry);
    setRestoreMsg('');
    setRestorePin('');
    setRestoreModalOpen(true);
  };

  const applyRestore = async (bundle: UserBundle, name: string) => {
    if (applyRestoreBusy) return;
    setApplyRestoreBusy(true);
    try {
      const result = await importUserBundle(bundle);
      if (!result.firstSpaceId || result.spaces !== bundle.spaces.length) throw Error('restore-incomplete');
      await reloadActiveProfile();
      setRestorePin('');
      setPendingRestore(null);
      setRestoreModalOpen(false);
      setBackupMsg(t('folder.restored', { name }));
      await refreshFolderList();
    } finally {
      setApplyRestoreBusy(false);
    }
  };

  const runRestore = async () => {
    if (restoreActive || !pendingRestore) return;
    const entry = pendingRestore;
    const current = captureSession();
    setRestoreBusy(true);
    setRestoreMsg('');
    try {
      const text = await readAnyText(entry.uri);
      if (!current()) return;
      if (!text) {
        setRestoreMsg(t('folder.restoreFailed'));
        return;
      }
      // البوابة تعتمد على نوع العبارة المعلن في الترويسة، لا على شكل الرمز وحده
      const header = parseMfzHeader(text);
      if (!header) {
        setRestoreMsg(t('folder.restoreFailed'));
        return;
      }
      const secret = restorePin;
      const kind = header.passphraseKind;
      const secretValid =
        kind === 'app-pin'
          ? validatePinFormat(secret)
          : kind === 'strong'
            ? secret.trim().length > 0
            : validatePinFormat(secret) || secret.trim().length > 0;
      if (!secretValid) {
        setRestoreMsg(t('security.pin.invalid'));
        return;
      }
      let decrypted: { dbJson: string };
      try {
        decrypted = await decryptBackupFromMfzFast(text, secret);
      } catch (error) {
        setRestoreMsg(
          error instanceof Error && error.message === 'mfz-wrong-pin'
            ? t('folder.wrongPin')
            : t('folder.restoreFailed')
        );
        return;
      }
      if (!current()) return;
      const bundle = parseUserBundle(decrypted.dbJson);
      if (!bundle) {
        setRestoreMsg(t('folder.restoreFailed'));
        return;
      }
      const name = entry.name;
      // 🪟 v3.9.1: تأكيد استعادة نسخة كاملة — زر تحذيري في نافذة التطبيق
      const ok = await requestConfirm({
        title: t('backup2.restoreTitle'),
        message: t('folder.restoreConfirm'),
        confirmLabel: t('common.confirm'),
        cancelLabel: t('common.cancel'),
        danger: true,
        icon: '♻️',
      });
      if (!ok || !current()) return;
      await applyRestore(bundle, name);
    } catch (error) {
      setRestoreMsg(error instanceof BundleValidationError
        ? t(error.reason === 'too-many-spaces' ? 'backup.tooManySpaces' : 'backup.invalidLedger')
        : t('backup.restoreWriteFailed'));
    } finally {
      setRestoreBusy(false);
    }
  };

  /** استرجاع من ملف .mfz خارجي عبر منتقي النظام */
  const pickExternalBackup = async () => {
    if (restoreActive) return;
    setRestoreMsg('');
    setExternalPickBusy(true);
    try {
      const picker = require('expo-document-picker') as typeof import('expo-document-picker');
      const picked = await picker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      const asset = picked.assets[0];
      if (asset.size !== undefined && !validBackupSize(asset.size)) {
        setRestoreMsg(t('folder.restoreFailed'));
        return;
      }
      setPendingRestore({ uri: asset.uri, name: asset.name ?? 'backup.mfz' });
    } catch {
      setRestoreMsg(t('folder.restoreFailed'));
    } finally {
      setExternalPickBusy(false);
    }
  };

  /**
   * استيراد نسخة .json قديمة (توافق خلفي فقط): نتحقق أولاً ثم نحفظ نسخة أمان
   * من الوضع الحالي قبل الاستبدال، مع حارس الخصوصية.
   */
  const legacyImport = async () => {
    if (restoreActive) return;
    setBackupMsg('');
    setInternalRestoreBusy(true);
    try {
      const picker = require('expo-document-picker') as typeof import('expo-document-picker');
      const picked = await picker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;

      const fileSystem = require('expo-file-system') as typeof import('expo-file-system');
      const file = new fileSystem.File(picked.assets[0].uri);
      if (!validBackupSize(file.size, MAX_BACKUP_BYTES)) throw Error('backup-size');
      const parsed = parseExternalLedger(await file.text());
      if (!preservesPayments(db, parsed)) {
        setBackupMsg(t('backup.paymentConflict'));
        return;
      }
      const snapshotSaved = await saveRestoreSnapshot(db);
      if (!snapshotSaved) {
        setBackupMsg(t('backup.snapshotFailed'));
        return;
      }
      // حارس الخصوصية: ملف مستورد لا يُطفئ القفل ولا يُظهر المبالغ المخفية
      replaceDB({
        ...parsed,
        settings: preservePrivacySettings(db.settings, parsed.settings),
      });
      loadBackups().then(setBackups);
      setPreRestore(await loadRestoreSnapshot());
      setBackupMsg(t('backup.imported'));
    } catch {
      setBackupMsg(t('backup.importFailed', { msg: t('backup.invalidFile') }));
    } finally {
      setInternalRestoreBusy(false);
    }
  };

  const restoreBackup = async (target: StoredBackup) => {
    if (restoreActive) return;
    setInternalRestoreBusy(true);
    try {
      // نسخة أمان من الوضع الحالي قبل الاستبدال — تسمح بالتراجع
      if (!preservesPayments(db, target.data)) {
        setBackupMsg(t('backup.paymentConflict'));
        return;
      }
      const snapshotSaved = await saveRestoreSnapshot(db);
      if (!snapshotSaved) {
        setBackupMsg(t('backup.snapshotFailed'));
        return;
      }
      // حارس الخصوصية: نسخة قديمة لا تُطفئ القفل ولا تُظهر المبالغ المخفية
      replaceDB({
        ...target.data,
        settings: preservePrivacySettings(db.settings, target.data.settings),
      });
      loadBackups().then(setBackups);
      setRestoreArmed(null);
      setBackupMsg(t('backup.restored', { target: backupLabel(target) }));
      setPreRestore(await loadRestoreSnapshot());
    } catch {
      setBackupMsg(t('backup2.failed'));
    } finally {
      setInternalRestoreBusy(false);
    }
  };

  const undoRestore = () => {
    if (!preRestore || restoreActive) return;
    // حارس الخصوصية: التراجع أيضاً لا يُطفئ القفل ولا يُظهر المبالغ المخفية
    if (!preservesPayments(db, preRestore.data)) {
      setBackupMsg(t('backup.paymentConflict'));
      return;
    }
    replaceDB({
      ...preRestore.data,
      settings: preservePrivacySettings(db.settings, preRestore.data.settings),
    });
    setBackupMsg(t('backup.undone'));
    setPreRestore(null);
  };

  /* ================= رمز القفل (PIN) — القفل المزدوج ================= */
  const [pinSet, setPinSet] = useState<boolean | null>(null);
  /**
   * 🔐 v3.9.2 — نموذج الرمز لم يبقَ مضمَّناً في الصفحة الطويلة، بل في نافذة مركّزة
   * (`PINSetupModal`) تبقى فوق لوحة الأرقام. هذه الحالة تقول أي نافذة مفتوحة فقط.
   */
  const [pinModal, setPinModal] = useState<'none' | 'set' | 'change' | 'remove'>('none');
  /** مشغول طالما النافذة مفتوحة — يمنع أي إجراء آخر يتعارض مع تعديل الرمز */
  const pinBusy = pinModal !== 'none';
  const [pinMsg, setPinMsg] = useState('');

  useEffect(() => {
    hasPinSet()
      .then(setPinSet)
      .catch(() => setPinSet(false));
  }, []);

  /**
   * عقد توفّر القفل الوحيد (من `lock-guard`): رمز PIN متاح على **كل** جهاز،
   * والبصمة طبقة إضافية اختيارية تُعرض فقط عندما تكون متاحة ومسجّلة معاً.
   * لا شرط يدوي على `biometric.enrolled` ولا على `pinSet` بعد هذا الموضع — كل القرار
   * يأتي من هذه الدالة النقية وحدها.
   */
  const lockAvailability = computeLockAvailability({
    biometricAvailable: biometric.available,
    biometricEnrolled: biometric.enrolled,
    pinSet: pinSet === true,
  });

  /** رسالة حالة القفل المفعّل: البصمة إن كانت متاحة، وإلا رمز PIN (المتاح دائماً) */
  const pinOn = db.settings.lockEnabled === true && db.settings.pinLockEnabled !== false;
  const bioOn = db.settings.lockEnabled === true && db.settings.biometricEnabled === true;
  const biometricPreference = normalizeBiometricPreference(db.settings.biometricPreference);
  const biometricTypes = biometric.supportedTypes ?? [];
  const supportsFingerprint = biometricPrefersFingerprint({ supportedTypes: biometricTypes });
  const supportsFace = biometricPrefersFace({ supportedTypes: biometricTypes });
  const biometricPreferenceEnabled =
    pinSet === true && pinOn && bioOn && lockAvailability.biometricOffered;
  const displayedBiometricPreference = effectiveBiometricPreference(
    { supportedTypes: biometricTypes },
    biometricPreference
  );
  const supportedBiometricMethods = [
    supportsFingerprint ? t('security.biometricPref.fingerprint') : null,
    supportsFace ? t('security.biometricPref.face') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const [savingLock,setSavingLock] = useState(false);
  const saveModes = async (pin:boolean,bio:boolean) => {
    setSavingLock(true);
    try {
      await updateSettingsNow({lockEnabled:pin || bio,pinLockEnabled:pin,biometricEnabled:bio});
      // The preference is only meaningful for the PIN + biometric combination.
      if (!pin || !bio) await updateSettingsNow({ biometricPreference: 'auto' });
      setSecurityMsg(t(pin || bio ? 'security.lockState.on':'security.lockState.off'));
    } catch { setSecurityMsg(t('security.pin.failed')); }
    finally { setSavingLock(false); }
  };
  const changeBiometricPreference = async (next: BiometricPreference) => {
    if (!biometricPreferenceEnabled || savingLock) return;
    if (next === 'fingerprint' && !supportsFingerprint) return;
    if (next === 'face' && !supportsFace) return;
    setSavingLock(true);
    try {
      await updateSettingsNow({ biometricPreference: next });
      setSecurityMsg(t('security.biometricPref.saved'));
    } catch {
      setSecurityMsg(t('security.biometricPref.saveFailed'));
    } finally {
      setSavingLock(false);
    }
  };
  const setLockEnabled = async (kind:'pin'|'bio',on:boolean) => {
    if (savingLock || pinBusy) return;
    if (kind==='bio' && on && !lockAvailability.biometricOffered) return;
    if (on && !await hasPinSet().catch(()=>false)) {
      setLockPinPending(kind);
      setPinMsg('');
      setPinModal('set');
      return;
    }
    await saveModes(kind==='pin'?on:pinOn,kind==='bio'?on:bioOn);
  };
  const openPinModal = (mode:'set'|'change'|'remove') => {
    setPinMsg('');
    setPinModal(mode);
  };
  const closePinModal = () => {
    setPinModal('none');
    setPinMsg('');
    setLockPinPending(null);
  };
  const notifyTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (notifyTimer.current) clearTimeout(notifyTimer.current); }, []);
  const finishPinModal = (mode:'set'|'change'|'remove') => {
    setPinModal('none');
    setPinSet(mode !== 'remove');
    setPinMsg(t(mode === 'set' ? 'security.pin.saved' : mode === 'change' ? 'security.pin.changed' : 'security.pin.removed'));
    const pending = lockPinPending;
    setLockPinPending(null);
    const scope = getProfileScope();
    if (mode === 'set') void saveModes(true, pending === 'bio' || bioOn);
    else if (mode === 'remove') void saveModes(false,false);
    if (notifyTimer.current) clearTimeout(notifyTimer.current);
    notifyTimer.current = setTimeout(() => {
      notifyTimer.current = null;
      if (scope === getProfileScope()) notifyPinChanged();
    },300);
  };
  const modeSwitch = (kind:'pin'|'bio',on:boolean,label:string,unavailable=false) => {
    const disabled = unavailable || savingLock || pinBusy;
    return (
    <JadePressable accessibilityRole="switch" accessibilityState={{checked:on,disabled}}
      disabled={disabled} onPress={()=>void setLockEnabled(kind,!on)}
      style={[rowStyle,{alignItems:'center',minHeight:52,gap:12},disabled?{opacity:0.45}:null]}>
      <AppIcon name={kind==='pin'?'lock-keyhole':biometricIconName({supportedTypes:biometricTypes},biometricPreference)} size={21} color={theme.primary}/>
      <Text style={{flex:1,color:theme.text,fontWeight:'600',fontSize:15,textAlign:alignText}}>{label}</Text>
      <View style={{width:46,height:26,borderRadius:14,backgroundColor:on?theme.primary:theme.muted,padding:3,
        alignItems:on?'flex-end':'flex-start'}}>
        <View style={{width:20,height:20,borderRadius:10,backgroundColor:theme.card}}/>
      </View>
    </JadePressable>
    );
  };
  const rateRequest = React.useRef(false);
  const refreshRates = async () => {
    if (rateRequest.current) return;
    rateRequest.current = true;
    setBusy(true);
    setRateMsg('');
    try {
      // آخر أسعار السوق المحفوظة — أساس حارس «القفزة الشاذة» قبل تطبيق أي سعر جديد
      const previous: Partial<Record<Currency, RateQuote>> = {};
      for (const code of Object.keys(db.settings.rates) as Currency[]) {
        const quote = db.settings.rates[code]?.parallel;
        if (quote) previous[code] = quote;
      }
      const result: FetchedRates = await fetchRatesSafe(previous);
      // فشل الشبكة لا يُفرّغ شيئاً: الأسعار المحفوظة تبقى بتاريخها ونقول ذلك صراحةً
      if (result.sourceUnavailable) {
        setRateMsg(t('rates.sourceUnavailable'));
        return;
      }
      const nextRates = { ...db.settings.rates };
      for (const code of result.found) {
        const quote = result.quotes[code];
        if (!quote) continue;
        const before = nextRates[code];
        nextRates[code] = {
          parallel: quote,
          official: before?.official ?? { buy: 0, sell: 0, manual: true },
        };
      }
      updateSettings({ rates: nextRates });
      const summary = result.found
        .map((code) => `${CURRENCIES[code].short} ${result.quotes[code]?.buy}`)
        .filter(Boolean)
        .join(' · ');
      const lines = [
        t('settings.rates.fetched', { n: result.found.length, src: locale === 'en' ? 'SP Today' : result.source, summary }),
      ];
      // أسعار قُفزت فوق الحدّ لم تُعتمد — نُبلّغ بعددها بدل تمريرها بصمت
      if (result.rejected && result.rejected.length) {
        lines.push(t('rates.rejectedJump', { n: result.rejected.length }));
      }
      setRateMsg(lines.join('\n'));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('settings.rates.errUnknown');
      setRateMsg(t('settings.rates.fetchFailed', { msg: message }));
    } finally {
      rateRequest.current = false;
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
      emoji: catEmoji.trim() || catSymbol,
      color: catKind === 'income' ? theme.income : theme.transfer,
    });
    setCatName('');
    setCatEmoji('');
    setCatSymbol('🏷️');
    setCatMsg(t('cats.added'));
  };

  const expenseCats = db.categories.filter((c) => c.kind === 'expense');
  const incomeCats = db.categories.filter((c) => c.kind === 'income');
  const usdParallel = rateQuote(db.settings, 'USD');
  const [rateTime, setRateTime] = useState(() => Date.now());
  useFocusEffect(React.useCallback(() => {
    setRateTime(Date.now());
    const timer = setInterval(() => setRateTime(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []));
  const stale =
    usdParallel.updatedAt &&
    rateTime - new Date(usdParallel.updatedAt).getTime() > 24 * 60 * 60 * 1000;

  /**
   * 🔷 Phase 4B-8 — سطر الملخّص الوحيد لقسم الأسعار (وهو مطويّ).
   *
   * كان يظهر «$ · غير متوفر»: رمز دولار لاتيني ثم نقطة ثم كلمة عربية، فيُقرأ
   * مقلوباً ومبهماً في السطر العربي («غير متوفر · $» أو ملتصقاً). الآن:
   *   - توجد أسعار  ⇒ «سعر السوق المعتد: شراء 15,000 · بيع 15,200» بعربية صافية.
   *   - لا توجد أسعار ⇒ «لم تُحدَّد أسعار الصرف بعد» (حالة صريحة لا رمز مبهم).
   * ولا تُكرَّر زر «تحديث»: الزر داخل القسم، وحالته (جاري الجلب/قديم) تُكتب هنا.
   */
  const ratesSummary = (['USD','EUR','TRY'] as const).flatMap(code => {
    const quote = db.settings.rates[code]?.parallel;
    if (!quote?.buy || !quote.sell) return [];
    return ['\u2066' + code + '\u2069  ' + t('settings.rates.buySell', {buy:quote.buy, sell:quote.sell})];
  }).join('\n') || t('settings.rates.noneYet');

  /** شرائح التصنيفات القابلة للحذف — نفس الشكل للمصروف والدخل */
  const renderCategoryChips = (categories: typeof db.categories) => (
    <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 6 }}>
      {categories.map((category) => (
        <View
          key={category.id}
          style={{
            ...rowStyle,
            alignItems: 'center',
            gap: 6,
            paddingVertical: 6,
            paddingHorizontal: 10,
            ...jadePill(theme.name, false),
          }}
        >
          <AppIcon name={resolveAppIconName(category.emoji)} color={theme.primary} size={18} />
          <Text style={{ color: theme.text, fontSize: 13, flexShrink:1 }}>
            {category.name}
          </Text>
          <Pressable onPress={() => {
            const result = removeCategory(category.id);
            if (!result.ok && result.reason === 'used-in-splits') {
              void requestNotice(t('settings.categories.usedInSplitsMsg'), {
                title: t('settings.categories.usedInSplitsTitle'),
                closeLabel: t('common.close'),
              });
            }
          }} accessibilityRole="button"
            accessibilityLabel={t('common.delete')+' · '+category.name}
              hitSlop={4} style={{...jadeHeader,...roseAction}}>
            <AppIcon name="trash2" color={theme.expense} size={19} />
          </Pressable>
        </View>
      ))}
    </View>
  );

  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1 }}>
      <ScreenTransition style={{ flex: 1 }} variant="verticalDepth" rtl={isRTL}>
      {/*
        تمرير واعٍ بلوحة المفاتيح بدل ScrollView العادي: حقول الرمز/الأسعار
        تبقى ظاهرة فوق اللوحة. الإطار الآمن والخلفية من `Screen` بلا تمرير داخلي
        (scroll={false}) حتى لا يتراكب تمريران.
      */}
      <Screen scroll={false} padded={false}>
        {/*
          📏 v3.9.2: الهامش السفلي (`extraBottom`) = ارتفاع شريط التبويبات + المنطقة
          الآمنة + 40dp، فلا يغطي الشريط خيار «تصدير الحركات CSV» ولا تذييل
          «محفظتي · الإصدار». الحساب في `screenBottomPadding` (نقي ومُختبَر).
        */}
        <AppKeyboardContainer
        bottomOverlay={width < 600 ? phoneTabOverlay(insets.bottom) : 0}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: width >= 600 ? 24 : 20,
            gap: 18,
            width: '100%',
            // حدّ عرض المحتوى على التابلت (0 = بلا سقف على الهاتف) — لا فراغ ميت
            maxWidth: contentMaxWidth > 0 ? contentMaxWidth + 48 : undefined,
            alignSelf: 'center',
          }}
          extraBottom={screenBottomPadding(insets.bottom)}
        >
          <Header title={t('settings.title')} showSettings={false} />
          {migrationStatus === 'done' && noticeFor === upgradeKey ? (
            <Card style={[rowStyle, { gap: 10, padding: 12, alignItems: 'center' }]}>
              <Text style={[textStyle, { flex: 1, color: theme.income, fontSize: 13 }]}>
                {t('crypto.banner.done')}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={5}
                style={jadeHeader} onPress={() => {
                  setNoticeFor(null);
                  void AsyncStorage.setItem(upgradeKey, 'dismissed').catch(() => setNoticeFor(upgradeKey));
                }}>
                <AppIcon name="close" size={18} color={theme.text} />
              </Pressable>
            </Card>
          ) : migrationStatus === 'failed' ? (
            <Card style={{ gap: 8 }}>
              <Text style={{ color: theme.expense, fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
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

          {/*
            🔷 v4.0.0 / Phase 4A-4 — «True Inline Accordion Cards».
            خمس بطاقات `Accordion` فعلية بترتيب ثابت: المظهر واللغة · الأمان
            والخصوصية · العملات وأسعار الصرف · النسخ الاحتياطي والبيانات · حول
            التطبيق والخيارات التقنية. المحتوى يتمدّد **داخل بطاقة رأسه** وتنزاح
            البطاقات التالية، والجميع مغلق افتراضياً.
          */}
          <SettingsPanels>
          <SettingsGroupCard
            icon="palette"
            title={t('settings.group.appearance')}
            summary={t('settings.group.appearanceSummary')}
            expanded={settingsGroup === 'appearance'}
            onPress={() => toggleGroup('appearance')}
          >
          {settingsGroup === 'appearance' ? (
            <>
          <SectionTitle>{t('settings.appearance')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <Segmented
              value={db.settings.theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: t('settings.theme.light'), emoji: '☀️' },
                { value: 'dark', label: t('settings.theme.dark'), emoji: '🌙' },
                // 🎨 v3.9.2: الخيار الثالث — يتبع وضع الجهاز ويتلوّن معه مباشرة
                { value: 'system', label: t('settings.theme.system'), emoji: '⚙️' },
              ]}
            />
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.theme.note')}
            </Text>
          </Card>

          <SectionTitle>{t('settings.language')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <LanguageSwitcher />
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.language.note')}
            </Text>
          </Card>

          {/* 👁️ إخفاء المبالغ — انتقل إلى «المظهر واللغة» (Modal Phase 4A-3) */}
          <SectionTitle>{t('security.hideAmounts')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.hideAmounts.note')}
            </Text>
            <Segmented
              value={String(db.settings.hideAmounts === true)}
              onChange={(value) => updateSettings({ hideAmounts: value === 'true' })}
              options={[
                { value: 'false', label: t('security.visible'), emoji: '👁️' },
                { value: 'true', label: t('security.hidden'), emoji: '🙈' },
              ]}
            />
          </Card>
            </>
          ) : null}
          </SettingsGroupCard>

          <SettingsGroupCard
            icon="coins"
            title={t('settings.group.currencies')}
            summary={t('settings.group.currenciesSummary')}
            expanded={settingsGroup === 'currencies'}
            onPress={() => toggleGroup('currencies')}
          >
          {settingsGroup === 'currencies' ? (
            <>
          {/*
            💱 العملة الأساسية — ثابتة على الليرة السورية بقرار المشروع
            (`docs/03-decisions.md`: الأرصدة المجمّعة والتقارير تُحتسب بالليرة).
            لذلك تُعرض هنا قراءةً صريحة مع سطر شرح، لا مبدّل عملة يفتح باباً
            لتجميع غير متسق. المبدّل الوحيد هنا هو **السوق المعتد** للتحويل، وهو
            الإعداد الذي يستهلكه `rateQuote` في كل الشاشات.
          */}
          <SectionTitle>{t('settings.baseCurrency.title')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <Text
              style={{
                color: theme.text,
                fontWeight: '900',
                fontSize: 14,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {t('settings.baseCurrency.value')}
            </Text>
            <Text
              style={{
                color: theme.muted,
                fontSize: 11.5,
                lineHeight: 18,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {t('settings.baseCurrency.note')}
            </Text>
            <Divider />
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.market.title')}
            </Text>
            <Segmented
              value={db.settings.preferredMarket}
              onChange={(value) =>
                updateSettings({ preferredMarket: value === 'official' ? 'official' : 'parallel' })
              }
              options={[
                { value: 'parallel', label: t('settings.market.parallel'), emoji: '💵' },
                { value: 'official', label: t('settings.market.official'), emoji: '🏦' },
              ]}
            />
            <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.market.note')}
            </Text>
          </Card>

          <SectionTitle>{t('settings.rates.title')}</SectionTitle>
          <Card form style={{ gap: 12 }}>
            {/* أكورديون: سطر ملخّص واحد، وكل عناصر التحكم موجودة داخل الطيّ */}
            <Pressable
              onPress={() => setRatesOpen((open) => !open)}
              accessibilityRole="button" accessibilityState={{expanded:ratesOpen}}
              style={{ minHeight:48, ...rowStyle, alignItems: 'center', gap: 8, paddingVertical: 2 }}
            >
              <Text style={{ flex: 1, color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection: writingDir }}>
                {db.settings.hideAmounts ? HIDDEN_AMOUNT : ratesSummary}
              </Text>
              {stale ? (
                <AppIcon name="triangle-alert" color={theme.expense} size={20} />
              ) : null}
              <AppIcon name={ratesOpen ? "chevron-up" : "chevron-down"} color={theme.muted} size={20} />
            </Pressable>

            {ratesOpen && db.settings.hideAmounts ? <Text style={[textStyle,{color:theme.muted}]}>{t('rates.hideHint')}</Text> : ratesOpen ? (
              <>
                <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                  {t('settings.rates.note')}
                </Text>

                <Btn
                  label={busy ? t('settings.rates.refreshing') : t('settings.rates.refreshBtn')}
                  icon="refresh-cw"
                  variant="soft"
                  disabled={busy}
                  onPress={refreshRates}
                />
                {stale ? (
                  <Text style={{ color: theme.expense, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                    {t('settings.rates.stale')}
                  </Text>
                ) : null}

                {EDITABLE.map((code) => {
                  const parallel = db.settings.rates[code]?.parallel;
                  const official = db.settings.rates[code]?.official;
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
                      <View style={{ ...rowStyle, alignItems: 'center' }}>
                        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14, flex: 1, textAlign: alignText, writingDirection: writingDir }}>
                          {currencyLabel(code)}
                        </Text>
                        {isEditing ? (
                          <Btn
                            label={t('settings.rates.cancel')}
                            variant="soft"
                            small
                            onPress={() => setEditing(null)}
                          />
                        ) : (
                          <Btn
                            label={t('settings.rates.editManual')}
                            variant="soft"
                            small
                            onPress={() => startEdit(code)}
                          />
                        )}
                      </View>

                      <View style={{ ...rowStyle, flexWrap:'wrap', gap:4, justifyContent: 'space-between' }}>
                        <Text style={{ color: theme.muted, fontSize: 12, flexShrink:1 }}>
                          {t('settings.rates.market')}: {parallel?.buy ? t('settings.rates.buySell', { buy: parallel.buy, sell: parallel.sell }) : t('settings.rates.na')}
                        </Text>
                        <Text style={{ color: theme.muted, fontSize: 10.5 }}>{formatDate(parallel?.updatedAt, t)}</Text>
                      </View>
                      <View style={{ ...rowStyle, flexWrap:'wrap', gap:4, justifyContent: 'space-between' }}>
                        <Text style={{ color: theme.muted, fontSize: 12, flexShrink:1 }}>
                          {t('settings.rates.official')}: {official?.buy ? t('settings.rates.buySell', { buy: official.buy, sell: official.sell }) : t('settings.rates.naEntered')}
                        </Text>
                        <Text style={{ color: theme.muted, fontSize: 10.5 }}>{formatDate(official?.updatedAt, t)}</Text>
                      </View>

                      {isEditing ? (
                        <View style={{ gap: 8, marginTop: 4 }}>
                          <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
                            {t('settings.rates.keepAuto')}
                          </Text>
                          <View style={{ ...rowStyle, gap: 8 }}>
                            <Field keyboardGroup="rates"
                              label={t('settings.rates.marketBuy')}
                              value={editParallelBuy}
                              onChangeText={setEditParallelBuy}
                              keyboardType="decimal-pad"
                              style={{ flex: 1 }}
                            />
                            <Field keyboardGroup="rates"
                              label={t('settings.rates.marketSell')}
                              value={editParallelSell}
                              onChangeText={setEditParallelSell}
                              keyboardType="decimal-pad"
                              style={{ flex: 1 }}
                            />
                          </View>
                          <View style={{ ...rowStyle, gap: 8 }}>
                            <Field keyboardGroup="rates"
                              label={t('settings.rates.officialBuy')}
                              value={editOfficialBuy}
                              onChangeText={setEditOfficialBuy}
                              keyboardType="decimal-pad"
                              style={{ flex: 1 }}
                            />
                            <Field keyboardGroup="rates"
                              label={t('settings.rates.officialSell')}
                              value={editOfficialSell}
                              onChangeText={setEditOfficialSell}
                              keyboardType="decimal-pad"
                              style={{ flex: 1 }}
                            />
                          </View>
                          <KeyboardActions group="rates">
                            <Btn label={t('settings.rates.save')} onPress={saveManual} />
                          </KeyboardActions>
                        </View>
                      ) : null}
                    </View>
                  );
                })}

                {rateMsg ? (
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{rateMsg}</Text>
                ) : null}
              </>
            ) : null}
          </Card>

            </>
          ) : null}
          </SettingsGroupCard>

          <SettingsGroupCard
            icon="shield-check"
            title={t('settings.group.security')}
            summary={t('settings.group.securitySummary')}
            expanded={settingsGroup === 'security'}
            onPress={() => toggleGroup('security')}
          >
          {settingsGroup === 'security' ? (
            <>
          <SectionTitle>{t('security.title')}</SectionTitle>
          <Card form style={{ gap: 10 }}>
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>{t('security.lock')}</Text>
            {modeSwitch('pin',pinOn,t('lock.pinToggle'))}
            {modeSwitch('bio',bioOn,t('lock.bioToggle'),!lockAvailability.biometricOffered)}
            <Text style={{color:theme.muted,fontSize:13,textAlign:alignText}}>
              {t(
                !lockAvailability.biometricOffered
                  ? 'lock.bioUnsupported'
                  : biometric.level === 'BIOMETRIC_WEAK'
                    ? 'lock.bioWeak'
                    : 'lock.bioFallback'
              )}
            </Text>
            {lockAvailability.biometricOffered ? (
              <>
                <Divider />
                <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
                  {t('security.biometricPref.title')}
                </Text>
                <Segmented
                  value={displayedBiometricPreference}
                  onChange={(value) => void changeBiometricPreference(value as BiometricPreference)}
                  disabled={!biometricPreferenceEnabled || savingLock}
                  options={[
                    { value: 'auto', label: t('security.biometricPref.auto'), icon: 'shield-check' },
                    {
                      value: 'fingerprint',
                      label: t('security.biometricPref.fingerprint'),
                      icon: 'fingerprint',
                      disabled: !supportsFingerprint,
                    },
                    {
                      value: 'face',
                      label: t('security.biometricPref.face'),
                      icon: 'scan-face',
                      disabled: !supportsFace,
                    },
                  ]}
                />
                {supportedBiometricMethods ? (
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                    {t('security.biometricPref.supported', { methods: supportedBiometricMethods })}
                  </Text>
                ) : null}
                {!biometricPreferenceEnabled ? (
                  <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
                    {t('security.biometricPref.requiresPinAndBiometric')}
                  </Text>
                ) : null}
              </>
            ) : null}
            {securityMsg ? <Text accessibilityLiveRegion="polite" style={{color:theme.text}}>{securityMsg}</Text> : null}
            {/*
              🔒 v3.9.2 — مهلة القفل التلقائي: «فوري عند الخلفية» هو الافتراضي الآمن
              (الغياب في الإعدادات = فوري). كل القيم من `AUTO_LOCK_MODES` وكل النصوص من
              مفاتيح الترجمة، فلا رقم مكتوب هنا ولا حالة تُحسب يدوياً.
            */}
            <Divider />
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
              {t('security.autoLock.title')}
            </Text>
            <Segmented
              value={normalizeAutoLockMode(db.settings.autoLockMode)}
              onChange={(value) => updateSettings({ autoLockMode: normalizeAutoLockMode(value) })}
              options={AUTO_LOCK_MODES.map((mode) => ({
                value: mode,
                label: t(AUTO_LOCK_LABEL_KEYS[mode]),
                emoji: mode === 'immediate' ? '⚡' : '⏱️',
              }))}
            />
            <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
              {t('security.autoLock.note')}
            </Text>

            <Divider />
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection: writingDir }}>
              {/*
                🔷 4B-8: النصّ صار عربياً صافياً («رمز القفل») بعد إزالة «(PIN)»
                من الكتالوج، فلا حاجة إلى عزل اتجاهي ولا يوجد أي محرف غير مرئي.
              */}
              {t('security.pin.title')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('security.pin.note')}
            </Text>
            <Text style={{ color: pinSet ? theme.primary : theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {pinSet === null
                ? '…'
                : pinSet
                  ? t('security.pin.enabled')
                  : t('security.pin.disabled')}
            </Text>
            {/*
              🔐 v3.9.2: لا حقول رمز داخل هذه الصفحة الطويلة. الضغط على «تعيين/تغيير/إزالة»
              يفتح نافذة `PINSetupModal` متمركزة في النصف العلوي فوق لوحة الأرقام، فتبقى
              حقول «الرمز الجديد» و«تأكيد الرمز» وزر «حفظ الرمز» مكشوفة 100% دائماً
              (كانت اللوحة تغطيها كاملة في لقطتي الميدان 27.png و28.png).
            */}
            <View style={{ ...rowStyle, gap: 8 }}>
              <Btn
                label={pinSet ? t('security.pin.change') : t('security.pin.set')}
                variant="soft"
                style={{ flex: 1, minWidth: 48, minHeight: 48 }}
                disabled={pinBusy}
                onPress={() => openPinModal(pinSet ? 'change' : 'set')}
              />
              {pinSet ? (
                <Btn
                  label={t('security.pin.remove')}
                  variant="ghost"
                  style={{ flex: 1, minWidth: 48, minHeight: 48 }}
                  disabled={pinBusy || bioOn || savingLock}
                  onPress={() => openPinModal('remove')}
                />
              ) : null}
            </View>
            <Text style={{ color: theme.muted, fontSize: 10.5, lineHeight: 16, textAlign: alignText, writingDirection: writingDir }}>
              {t('security.pin.modalHint')}
            </Text>
            {pinMsg ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{pinMsg}</Text>
            ) : null}

            <Divider />
            {/*
              🗝️ بطاقة مفتاح استرداد الطوارئ (WS-H2):
              - الحالة من البيانات الوصفية وحدها (بلا فكّ أي مفتاح)؛
              - الإنشاء والتدوير يمرّان عبر بوابة `PIN` داخل شاشة الإعداد نفسها،
                والإلغاء عبر `runPinGatedRecoveryAction` قبل أي حذف؛
              - التذكير السنوي اختياري ومعطّل افتراضياً (القرار ٢).
            */}
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection: writingDir }}>
              {t('recovery.title')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11.5, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
              {t('recovery.card.note')}
            </Text>
            <Text
              style={{
                color: recoveryHasKey ? theme.primary : theme.muted,
                fontSize: 12,
                fontWeight: '800',
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {recoveryHasKey ? t('recovery.status.enabled') : t('recovery.status.disabled')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
              {recoveryHasKey
                ? recoveryMeta?.lastVerifiedAt
                  ? t('recovery.status.lastVerified', { date: formatDate(recoveryMeta.lastVerifiedAt, t) })
                  : t('recovery.status.neverVerified')
                : t('recovery.status.neverVerified')}
            </Text>

            {recoveryPanel === 'none' ? (
              <View style={{ ...rowStyle, gap: 8, flexWrap: 'wrap' }}>
                <Btn
                  label={recoveryHasKey ? t('recovery.action.rotate') : t('recovery.action.create')}
                  variant="soft"
                  style={{ flex: 1 }}
                  disabled={recoveryBusy || pinBusy}
                  onPress={() => void openRecoverySetup(recoveryHasKey ? 'rotate' : 'provision')}
                />
                {recoveryHasKey ? (
                  <>
                    <Btn
                      label={t('recovery.action.verify')}
                      variant="ghost"
                      style={{ flex: 1 }}
                      disabled={recoveryBusy}
                      onPress={() => {
                        setRecoveryTestKey('');
                        setRecoveryTestMsg('');
                        setRecoveryPanel('test');
                      }}
                    />
                    <Btn
                      label={t('recovery.action.revoke')}
                      variant="ghost"
                      style={{ flex: 1 }}
                      disabled={recoveryBusy}
                      onPress={() => {
                        // تأكيد صريح أولاً، ثم بوابة `PIN` فقط — لا حذف بضغطة واحدة
                        void requestConfirm({
                          title: t('recovery.revoke.warnTitle'),
                          message: t('recovery.revoke.warnBody'),
                          confirmLabel: t('common.confirm'),
                          cancelLabel: t('common.cancel'),
                          danger: true,
                          icon: '🗝️',
                        }).then((ok) => {
                          if (!ok) return;
                          setRecoveryPin('');
                          setRecoveryPinMsg('');
                          setRecoveryPanel('revoke');
                        });
                      }}
                    />
                  </>
                ) : null}
              </View>
            ) : recoveryPanel === 'revoke' || recoveryPanel === 'reminder' ? (
              <View style={{ gap: 8 }}>
                <Field keyboardGroup="gate"
                  label={t('recovery.gate.pinLabel', { min: PIN_MIN_LENGTH, max: PIN_MAX_LENGTH })}
                  value={recoveryPin}
                  onChangeText={(text) => {
                    setRecoveryPin(normalizeDigits(text).replace(/[^0-9]/g, ''));
                    setRecoveryPinMsg('');
                  }}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={PIN_MAX_LENGTH}
                  placeholder={t('recovery.pin.placeholder')}
                />
                {recoveryPinMsg ? (
                  <Text style={{ color: theme.expense, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                    {recoveryPinMsg}
                  </Text>
                ) : null}
                <KeyboardActions group="gate">
                  <View style={{ ...rowStyle, gap: 8 }}>
                    <Btn
                      label={recoveryPanel === 'reminder' ? t('common.save') : t('recovery.gate.confirm')}
                      variant={recoveryPanel === 'reminder' ? 'primary' : 'danger'}
                      style={{ flex: 1 }}
                      disabled={recoveryBusy}
                      onPress={() => void submitRecoveryGate()}
                    />
                    <Btn
                      label={t('common.cancel')}
                      variant="soft"
                      style={{ flex: 1 }}
                      onPress={() => {
                        setRecoveryPin('');
                        setRecoveryPinMsg('');
                        setRecoveryPanel('none');
                      }}
                    />
                  </View>
                </KeyboardActions>
              </View>
            ) : recoveryPanel === 'test' ? (
              <View style={{ gap: 8 }}>
                <Field keyboardGroup="recovery"
                  label={t('recovery.forgot.paste')}
                  value={recoveryTestKey}
                  onChangeText={(text) => {
                    setRecoveryTestKey(text);
                    setRecoveryTestMsg('');
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  placeholder="XXXXX XXXXX XXXXX …"
                />
                {recoveryTestMsg ? (
                  <Text style={{ color: theme.expense, fontSize: 11.5, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
                    {recoveryTestMsg}
                  </Text>
                ) : null}
                <KeyboardActions group="recovery">
                  <View style={{ ...rowStyle, gap: 8 }}>
                    <Btn
                      label={t('recovery.action.verify')}
                      style={{ flex: 1 }}
                      disabled={recoveryBusy || recoveryTestKey.trim().length === 0}
                      onPress={() => void submitRecoveryTest()}
                    />
                    <Btn
                      label={t('common.cancel')}
                      variant="soft"
                      style={{ flex: 1 }}
                      onPress={() => {
                        setRecoveryTestKey('');
                        setRecoveryTestMsg('');
                        setRecoveryPanel('none');
                      }}
                    />
                  </View>
                </KeyboardActions>
              </View>
            ) : (
              // provision/rotate: الشاشة الكاملة نفسها تتولى بوابة `PIN` وتحقق الحفظ
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                {recoveryBusy ? t('recovery.busy') : t('recovery.setup.pinNote')}
              </Text>
            )}

            {recoveryHasKey ? (
              <>
                <Divider />
                <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
                  {t('recovery.reminder.title')}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 11, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
                  {t('recovery.reminder.note')}
                </Text>
                <Segmented
                  value={recoveryReminder.reminderEnabled ? 'true' : 'false'}
                  onChange={(value) => void toggleRecoveryReminder(value === 'true')}
                  options={[
                    { value: 'false', label: t('recovery.reminder.off'), emoji: '🔕' },
                    { value: 'true', label: t('recovery.reminder.on'), emoji: '🔔' },
                  ]}
                />
              </>
            ) : null}

            {recoveryMsg ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
                {recoveryMsg}
              </Text>
            ) : null}



            <Divider />
            {/* وضع تشفير البيانات: عرض للقراءة فقط — لا نعرض زراً يغيّر مفتاحاً قائماً */}
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
              {t('security.crypt.mode')}
            </Text>
            <Text
              style={{
                color: cryptMode === 'locked' ? theme.expense : theme.primary,
                fontSize: 12,
                fontWeight: '800',
                textAlign: alignText, writingDirection: writingDir,
              }}
            >
              {t(`security.crypt.${cryptMode}`)}
            </Text>

            {Platform.OS !== 'web' && <>
            <Divider />
            {/* وضع توافق الأجهزة: كان صامتاً سابقاً — صار اختياراً صريحاً بتحذير */}
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
              {/* 🔷 4A-4: «وضع توافق الأجهزة (Xiaomi / MIUI)» معزول اتجاهياً */}
              {isolateBidi(t('security.fallback.title'))}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
              {t('security.fallback.note')}
            </Text>
            <Segmented
              value={String(fallbackCompat)}
              onChange={(value) => {
                const wantsCompat = value === 'true';
                if (!wantsCompat) {
                  setFallbackCompat(false);
                  void setFallbackCompatEnabled(false);
                  setSecurityMsg(t('security.fallback.off'));
                  return;
                }
                void requestConfirm({
                  title: t('security.fallback.warnTitle'),
                  message: t('security.fallback.warnBody'),
                  confirmLabel: t('common.confirm'),
                  cancelLabel: t('common.cancel'),
                  danger: true,
                  icon: '🛡️',
                }).then((ok) => {
                  if (!ok) {
                    setFallbackCompat(false);
                    return;
                  }
                  setFallbackCompat(true);
                  void setFallbackCompatEnabled(true);
                  setSecurityMsg(t('security.fallback.on'));
                });
              }}
              options={[
                { value: 'false', label: t('security.fallback.off'), emoji: '🛡️' },
                { value: 'true', label: t('security.fallback.on'), emoji: '⚠️' },
              ]}
            />
            {fallbackCompat ? (
              <Text style={{ color: theme.expense, fontSize: 10.5, textAlign: alignText, writingDirection: writingDir }}>
                {t('security.fallback.warnBody')}
              </Text>
            ) : null}
            </>}
          </Card>

          {/*
            🔔 التنبيهات المحلية — مكانها «الأمان والخصوصية»: كلها تنبيهات
            محلية على الجهاز للديون والمتكررة، بلا شبكة وبلا حساب. أصبحت الآن
            **داخل بطاقة الأمان نفسها** (Inline Expansion) لا قسماً منفصلاً تحتها.
          */}
          <SectionTitle>{t('settings.notifyTitle')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.notifyHint')}
            </Text>
            <Btn
              label={t('settings.notifyRefresh')}
              icon="bell"
              variant="soft"
              onPress={rescheduleNotifications}
            />
            {notifyMsg ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{notifyMsg}</Text>
            ) : null}
          </Card>

            </>
          ) : null}
          </SettingsGroupCard>

          <SettingsGroupCard
            icon="list"
            title={t('settings.group.categories')}
            summary={t('settings.group.categoriesSummary')}
            expanded={settingsGroup === 'categories'}
            onPress={() => toggleGroup('categories')}
          >
          {settingsGroup === 'categories' ? (
            <>
          <SectionTitle>{t('cats.title')}</SectionTitle>
          <Card form style={{ gap: 10 }}>
            {/* صف واحد مطوي — يفتح الأكورديون عند الضغط */}
            <Pressable
              onPress={() => setCatsOpen((open) => !open)}
              accessibilityRole="button" accessibilityState={{expanded:catsOpen}}
              style={{ minHeight:48, ...rowStyle, alignItems: 'center', gap: 8, paddingVertical: 2 }}
            >
              <Text style={{ flex: 1, color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection: writingDir }}>
                {t('cats.summary', { n: db.categories.length })}
              </Text>
              <AppIcon name={catsOpen ? "chevron-up" : "chevron-down"} color={theme.muted} size={20} />
            </Pressable>

            {catsOpen ? (
              <>
                <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
                  {t('cats.expenseCount', { n: expenseCats.length })}
                </Text>
                {renderCategoryChips(expenseCats)}

                <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
                  {t('cats.incomeCount', { n: incomeCats.length })}
                </Text>
                {renderCategoryChips(incomeCats)}

                <Segmented
                  value={catKind}
                  onChange={setCatKind}
                  options={[
                    { value: 'expense', label: t('cats.kindExpense') },
                    { value: 'income', label: t('cats.kindIncome') },
                  ]}
                />
                <Field keyboardGroup="category" label={t('cats.newName')} value={catName} onChangeText={setCatName} placeholder={t('cats.namePh')} />
                <Text style={[textStyle, { color: theme.text, fontSize: 14 }]}>{t('cats.chooseIcon')}</Text>
                <View style={[rowStyle, { flexWrap:'wrap', gap:6 }]}>
                  {([['🏷️','category.cat-other'], ['🍽️','category.cat-food'], ['🚗','category.cat-transport'],
                    ['🏠','category.cat-home'], ['💊','category.cat-health'], ['🎓','category.cat-study'],
                    ['🛒','category.cat-shopping'], ['☕','cats.coffeeIcon'], ['💼','category.cat-freelance'],
                    ['⚡','category.cat-bills'], ['🎵','category.cat-fun']] as const).map(([symbol,key]) => {
                    const chosen = !catEmoji.trim() && symbol === catSymbol;
                    return <Pressable key={symbol} accessibilityRole="button" accessibilityLabel={t(key)}
                      accessibilityState={{selected:chosen}} onPress={() => {setCatSymbol(symbol);setCatEmoji('');}}
                    style={{ width:48,height:48,alignItems:'center',justifyContent:'center', ...jadePill(theme.name, chosen) }}>
                      <AppIcon name={resolveAppIconName(symbol)} color={chosen ? theme.onActiveSurface ?? theme.primary : theme.muted} />
                    </Pressable>;
                  })}
                </View>
                <Field keyboardGroup="category" label={t('cats.emoji')} value={catEmoji} onChangeText={setCatEmoji} />
                <KeyboardActions group="category">
                  <Btn label={t('cats.add')} variant="soft" onPress={submitCategory} />
                </KeyboardActions>
                {catMsg ? (
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{catMsg}</Text>
                ) : null}
              </>
            ) : null}
          </Card>
            </>
          ) : null}
          </SettingsGroupCard>

          <SettingsGroupCard
            icon="archive"
            title={t('settings.group.backup')}
            summary={t('settings.group.backupSummary')}
            expanded={settingsGroup === 'backup'}
            onPress={() => toggleGroup('backup')}
          >
          {settingsGroup === 'backup' ? (
            <>
          <SectionTitle>{t('backup2.title')}</SectionTitle>
          <Card form style={{ gap: 10 }}>
            <View style={[rowStyle,{alignItems:'center',gap:10}]}>
              <AppIcon name="archive" color={theme.primary} />
              <Text style={[textStyle,{flex:1,fontSize:16,fontWeight:'600',color:theme.text}]}>{t('backup2.encryptedFile')}</Text>
              <Text style={{color:theme.primary,backgroundColor:theme.cardAlt,paddingHorizontal:10,paddingVertical:5,borderRadius:8,writingDirection:'ltr'}}>.mfz</Text>
            </View>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('backup2.note')}
            </Text>

            {/*
              Android-only system folder permission and actual destination.
            */}
            {Platform.OS === 'android' ? (
              <>
                <Text
                  style={{
                    color: folderPerm ? theme.primary : theme.muted,
                    fontSize: 12,
                    fontWeight: '800',
                    textAlign: alignText, writingDirection: writingDir,
                  }}
                >
                  {folderPerm ? t('folder.connectedDestination', { folder: folderLabel(folderPerm) }) : t('folder.missing')}
                </Text>
                <View style={{ ...rowStyle, gap: 8 }}>
                  <Btn
                    label={folderPerm ? t('folder.change') : t('folder.choose')}
                    variant="soft"
                    style={{ flex: 1 }}
                    disabled={folderBusy}
                    onPress={chooseFolder}
                  />
                </View>
              </>
            ) : null}
            {folderMsg ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{folderMsg}</Text>
            ) : null}

            <Divider />

            {/* إنشاء نسخة مشفّرة */}
            <Btn
              label={t('backup2.now')}
              icon="lock-keyhole"
              disabled={backupBusy || restoreActive}
              onPress={() => void startBackup('save')}
            />
            <Btn
              label={t('backup2.share')}
              icon="share2"
              variant="soft"
              disabled={backupBusy || restoreActive}
              onPress={() => void startBackup('share')}
            />

            {pinPanel !== 'none' ? (
              <View
                style={{
                  gap: 8,
                  padding: 10,
                  borderRadius: 14,
                  backgroundColor: theme.cardAlt,
                  borderWidth: 1,
                  borderColor: theme.border,
                }}
              >
                <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
                  {useAppLockPin ? t('backup2.pinTitle') : t('backup2.passTitle')}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
                  {useAppLockPin ? t('backup2.pinBody') : t('backup2.passBody')}
                </Text>
                <Field keyboardGroup="backup"
                  label={useAppLockPin ? t('backup2.pinField') : t('backup2.passField')}
                  value={backupPin}
                  onChangeText={(next) => {
                    setBackupPin(next);
                    setPinError('');
                  }}
                  keyboardType={useAppLockPin ? 'number-pad' : 'default'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  maxLength={useAppLockPin ? 6 : 64}
                  placeholder={useAppLockPin ? t('lock.pinHint') : t('backup2.passField')}
                />
                {/* مؤشر قوة كلمة المرور — لون فقط، بلا زحمة نصية */}
                {!useAppLockPin && backupPin ? (
                  <Text
                    style={{
                      color:
                        passphraseStrength(backupPin) === 'strong'
                          ? theme.primary
                          : passphraseStrength(backupPin) === 'fair'
                            ? theme.muted
                            : theme.expense,
                      fontSize: 11,
                      fontWeight: '700',
                      textAlign: alignText, writingDirection: writingDir,
                    }}
                  >
                    {passphraseStrength(backupPin) === 'strong'
                      ? t('backup2.passStrong')
                      : passphraseStrength(backupPin) === 'fair'
                        ? t('backup2.passFair')
                        : t('backup2.passWeak', {
                            why: passReasonText(validateBackupPassphrase(backupPin).reasons, t),
                          })}
                  </Text>
                ) : null}
                <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>
                  {t('backup2.passIterations', { n: MFZ_KDF_ITERATIONS.toLocaleString('en-US') })}
                </Text>
                {/* الخيار القديم: رمز التطبيق — صريح، لا يُفعَّل صامتاً، ومصحوب بتحذير */}
                <Btn
                  label={useAppLockPin ? t('backup2.passTitle') : t('backup2.passUsePin')}
                  variant="ghost"
                  small
                  onPress={() => {
                    setUseAppLockPin(!useAppLockPin);
                    setBackupPin('');
                    setPinError('');
                  }}
                />
                {useAppLockPin ? (
                  <Text style={{ color: theme.expense, fontSize: 10.5, textAlign: alignText, writingDirection: writingDir }}>
                    {t('backup2.passUsePinWarn')}
                  </Text>
                ) : null}
                <KeyboardActions group="backup">
                  <View style={{ ...rowStyle, gap: 8 }}>
                    <Btn
                      label={backupBusy ? t('backup2.working') : t('backup2.encrypt')}
                      style={{ flex: 1 }}
                      disabled={backupBusy}
                      onPress={() => void runBackup()}
                    />
                    <Btn
                      label={t('common.cancel')}
                      variant="soft"
                      style={{ flex: 1 }}
                      disabled={backupBusy}
                      onPress={() => {
                        setPinPanel('none');
                        setBackupPin('');
                        setPinError('');
                        setUseAppLockPin(false);
                      }}
                    />
                  </View>
                </KeyboardActions>
                {pinError ? (
                  <Text style={{ color: theme.expense, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{pinError}</Text>
                ) : null}
              </View>
            ) : null}

            {backupBusy ? (
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <ActivityIndicator color={theme.primary} />
                <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                  {t('backup2.working')}
                </Text>
              </View>
            ) : null}
            {backupMsg ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{backupMsg}</Text>
            ) : null}

            <Divider />

            {/* قائمة النسخ: الداخلية + مجلد محفظتي */}
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('folder.importFolder')}
            </Text>
            {folderFiles.length === 0 ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                {t('backup2.noBackups')}
              </Text>
            ) : (
              folderFiles.map((entry) => {
                const selected = pendingRestore?.uri === entry.uri;
                return (
                  <Pressable
                    key={entry.uri}

                    style={{
                      paddingVertical: 6,
                      paddingHorizontal: 8,
                          ...jadePill(theme.name, selected),
                    }}
                  >
                    <Text
                      style={{
                        color: selected ? theme.primary : theme.text,
                        fontSize: 12.5,
                        fontWeight: selected ? '900' : '700',
                        textAlign: alignText, writingDirection: writingDir,
                      }}
                    >
                      📄 {entry.name}
                    </Text>
                  </Pressable>
                );
              })
            )}
            <Btn
              label={t('backup2.refresh')}
              variant="ghost"
              small
              disabled={folderBusy || restoreActive}
              onPress={() => {
                setFolderMsg('');
                void refreshFolderList();
              }}
            />

            <Divider />

            {/*
              استرجاع نسخة مشفّرة — الرمز والاختيار والاستيراد الخارجي والنسخة
              القديمة كلها داخل النافذة المنبثقة، فلا نكرّر الشرح هنا (كان
              العنوان والشرح ومعاينة الملف مكرّرة في البطاقة وفي النافذة معاً).
            */}
            <Btn
              label={t('backup2.restoreTitle')}
              icon="import"
              variant="soft"
              disabled={restoreActive || folderBusy}
              onPress={() => openRestoreModal()}
            />
            {restoreMsg ? (
              <Text style={{ color: theme.expense, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{restoreMsg}</Text>
            ) : null}

            <Divider />

            {/* النسخ الداخلية اليومية — مدمجة ومصغّرة */}
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('backup2.daily')}
            </Text>
            {backups.length === 0 ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                {t('backups.empty')}
              </Text>
            ) : (
              backups.map((item) => (
                <View
                  key={item.day}
                  style={{ ...rowStyle, alignItems: 'center', gap: 8, paddingVertical: 2 }}
                >
                  <Text style={{ color: theme.text, fontSize: 11.5, flex: 1, textAlign: alignText, writingDirection: writingDir }}>
                    {backupLabel(item)}
                  </Text>
                  {restoreArmed === item.day ? (
                    <View style={{ ...rowStyle, gap: 6 }}>
                      <Text
                        onPress={() => void restoreBackup(item)}
                        style={{ color: theme.expense, fontWeight: '900', fontSize: 11.5 }}
                      >
                        {t('backups.confirmRestore')}
                      </Text>
                      <Text
                        onPress={() => setRestoreArmed(null)}
                        style={{ color: theme.muted, fontWeight: '800', fontSize: 11.5 }}
                      >
                        {t('settings.rates.cancel')}
                      </Text>
                    </View>
                  ) : (
                    <Text
                      onPress={() => {
                        if (!restoreActive) setRestoreArmed(item.day);
                      }}
                      style={{ color: theme.primary, fontWeight: '800', fontSize: 11.5 }}
                    >
                      {t('backups.restore')}
                    </Text>
                  )}
                </View>
              ))
            )}
            {preRestore ? (
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text style={{ color: theme.muted, fontSize: 11, flex: 1, textAlign: alignText, writingDirection: writingDir }}>
                  {t('backups.safetyCopy')}
                </Text>
                <Text
                  onPress={undoRestore}
                  style={{ color: theme.primary, fontWeight: '800', fontSize: 11.5 }}
                >
                  {t('backups.undo')}
                </Text>
              </View>
            ) : null}
          </Card>

          <SectionTitle>{t('export.title')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
              {t('export.note')}
            </Text>
            {/* v3.9.2: المعاينة أولاً — لا ملف يُكتب قبل قرار المستخدم */}
            <Btn label={t('export.pdfMonth')} onPress={openMonthlyPdfPreview} />
            <Btn
              label={t('export.csvAll')}
              variant="soft"
              onPress={openCsvPreview}
            />
            {exportMsg ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                {exportMsg}
              </Text>
            ) : null}
          </Card>

          <SectionTitle>{t('csv.title')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{t('csv.hint')}</Text>
            <Btn
              label={t('settings.importCsv')}
              icon="import"
              variant="soft"
              onPress={() => router.push('/import-csv')}
            />
          </Card>

          {/* مستخدمو الجهاز: بطاقة إدارة للمدير، وزر خروج فقط لبقية المستخدمين */}
          <SectionTitle>{t('users.title')}</SectionTitle>
          <Card form style={{ gap: 10 }}>
            {usersAdmin ? (
              <>
                <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection: writingDir }}>
                  {t('users.adminCardTitle')}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                  {t('users.adminCardNote')}
                </Text>
                <Field keyboardGroup="user"
                  label={t('users.newName')}
                  value={newUserName}
                  onChangeText={setNewUserName}
                  placeholder={t('profiles.namePlaceholder')}
                  maxLength={40}
                />
                <KeyboardActions group="user">
                  <Btn
                    label={t('users.add')}
                    icon="plus"
                    variant="soft"
                    disabled={usersBusy || !newUserName.trim()}
                    onPress={() => void addDeviceUser()}
                  />
                </KeyboardActions>
                <Divider />
                {deviceUsers.length === 0 ? (
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                    {t('users.adminOnly')}
                  </Text>
                ) : (
                  deviceUsers.map((user) => {
                    const isActive = user.id === activeUserId;
                    // شارة «مدير» للعلم الصريح؛ وإن غاب العلم فالمستخدم النشِط مدير بالضرورة هنا
                    const isAdminUser = user.isAdmin === true || isActive;
                    return (
                      <Pressable
                        key={user.id}
                        onPress={() => void switchDeviceUser(user)}
                        disabled={usersBusy || isActive}
                        style={{
                          ...rowStyle,
                          alignItems: 'center',
                          gap: 8,
                          paddingVertical: 6,
                          paddingHorizontal: 8,
                        ...jadePill(theme.name, isActive),
                        }}
                      >
                        <AppIcon name="user-round" size={20} color={isActive ? theme.primary : theme.muted} />
                        <Text
                          style={{
                            flex: 1,
                            color: isActive ? theme.primary : theme.text,
                            fontSize: 12.5,
                            fontWeight: isActive ? '900' : '700',
                            textAlign: alignText, writingDirection: writingDir,
                          }}
                        >
                          {localizeLegacyName(user.name, locale)}
                        </Text>
                        {isActive ? (
                          <Tag label={t('users.current')} color={theme.primary} bg={theme.cardAlt} />
                        ) : null}
                        {isAdminUser ? (
                          <Tag label={t('users.adminBadge')} color={theme.muted} bg={theme.cardAlt} />
                        ) : null}
                      </Pressable>
                    );
                  })
                )}
              </>
            ) : null}

            <Btn
              label={t('users.logout')}
              icon="log-out"
              variant={usersAdmin ? 'ghost' : 'soft'}
              disabled={usersBusy}
              onPress={() => void logoutDeviceUser()}
            />
            {usersMsg ? (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{usersMsg}</Text>
            ) : null}
          </Card>

          <LiveLedgerCard />

          {/*
            ⚠️ منطقة الخطر — آخر محتوى بطاقة «النسخ الاحتياطي والبيانات»، وأبعد ما
            يكون عن أزرار النسخ والاستيراد (فاصل 10dp إضافي فوقها).
          */}
          <SectionTitle>{t('danger.title')}</SectionTitle>
          <Card style={{ gap: 10, marginTop: 10 }}>
            {/* نطاق المسح صريح: المساحة الحالية فقط، لا بقية مساحات المستخدم */}
            <Text style={{ color: theme.expense, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('danger.scopeNote')}
            </Text>
            {confirmReset ? (
              <View style={{ ...rowStyle, gap: 8 }}>
                <Btn
                  label={t('danger.confirmWipe')}
                  variant="danger"
                  style={{ flex: 1 }}
                  onPress={async () => {
                    // `resetAll` لا يرمي: يعيد نتيجة صريحة، فنعرض نجاحاً أو فشلاً بدل رسالة كاذبة
                    const result = await resetAll();
                    setConfirmReset(false);
                    setBackupMsg(t(result.ok ? 'danger.wiped' : 'danger.wipeFailed'));
                  }}
                />
                <Btn label={t('danger.cancel')} variant="soft" style={{ flex: 1 }} onPress={() => setConfirmReset(false)} />
              </View>
            ) : (
              <Btn
                label={t('danger.wipeAll')}
                icon="trash2"
                variant="danger"
                onPress={() => setConfirmReset(true)}
              />
            )}
          </Card>

            </>
          ) : null}
          </SettingsGroupCard>

          <SettingsGroupCard
            icon="info"
            title={t('settings.group.about')}
            summary={t('settings.group.aboutSummary')}
            expanded={settingsGroup === 'about'}
            onPress={() => toggleGroup('about')}
          >
          {/*
            ℹ️ «حول التطبيق والخيارات التقنية» — البطاقة الخامسة.
            سطر إصدار واحد فقط هنا (حُذف السطر المكرر من أسفل منطقة الخطر)،
            والحقوق ظاهرة، وداخلها قسم فرعي مغلق افتراضياً «خيارات تقنية متقدمة»
            يضم SQLite/WAL/AES-256/PBKDF2 ومعلومات البناء وفحص السلامة وأقسام
            المزايا المسجّلة في النواة. فحص التحديثات اختياري.
          */}
          {settingsGroup === 'about' ? (
            <>
          <SectionTitle>{t('settings.about.title')}</SectionTitle>
          <Card style={{ gap: 10 }}>
            <View style={{ ...rowStyle, alignItems: 'center', gap: 10 }}>
              <AppIcon name="lock-keyhole" color={theme.primary} size={20} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.text, fontWeight: '900', fontSize: 16, textAlign: alignText, writingDirection: writingDir }}>
                  {t('home.title')}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                  {t('settings.about.tagline')}
                </Text>
              </View>
              {currentVersion ? (
                <Tag label={`v${currentVersion}`} color={theme.muted} bg={theme.cardAlt} />
              ) : null}
            </View>
            <Divider />
            <UpdateControls />
            <Divider />
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {/* 🔷 4A-4: سطر الحقوق لاتيني بالكامل — يُعزل كي يُقرأ من اليسار لليمين */}
            {isolateBidi(t('settings.about.copyright'))}
            </Text>
          </Card>

          <CollapsibleSection
            id="settings-advanced"
            title={t('settings.advanced.title')}
            icon="activity"
            summary={t('settings.advanced.summary')}
            collapsed={!advancedOpen}
            onToggle={() => setAdvancedOpen((open) => !open)}
          >
            <Text style={{ color: theme.muted, fontSize: 11.5, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.advanced.sqlite')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11.5, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.advanced.crypto')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11.5, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
              {buildCode
                ? t('settings.advanced.build', { v: currentVersion || '—', code: buildCode })
                : t('settings.advanced.buildVersion', { v: currentVersion || '—' })}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11.5, lineHeight: 18, textAlign: alignText, writingDirection: writingDir }}>
              {t('settings.advanced.engine')}
            </Text>
            <Divider />
            {/* فحص السلامة: قراءة فقط، بلا «إصلاح» تلقائي وبلا أي إجراء تدميري */}
            <Text
              style={{
                color: integrity.ok ? theme.primary : theme.expense,
                fontSize: 11.5,
                textAlign: alignText,
                writingDirection: writingDir,
              }}
            >
              {integrity.ok
                ? t('settings.integrityOk')
                : t('settings.integrityWarn', { n: integrity.issues.length })}
            </Text>
            {/*
              أقسام المزايا المسجّلة في النواة — تفاصيل تقنية لا تُزاحم الإعدادات
              اليومية، فمكانها الطبيعي داخل «خيارات تقنية متقدمة» المغلقة افتراضياً.
            */}
            {featureSections.length > 0 ? (
              <>
                <Divider />
                <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
                  {t('settings.featureSections.title')}
                </Text>
                {featureSections.map((section) => {
                  const FeatureComponent = section.component;
                  const titleKey = `settings.sections.${section.id}.title`;
                  const descKey = `settings.sections.${section.id}.description`;
                  const title = t(titleKey);
                  const desc = t(descKey);
                  return (
                    <View key={featureSpaceId + section.id} style={{ gap: 4 }}>
                      <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
                        {title === titleKey ? section.label : title}
                      </Text>
                      {desc !== descKey ? (
                        <Text style={{ color: theme.muted, fontSize: 11, lineHeight: 17, textAlign: alignText, writingDirection: writingDir }}>
                          {desc}
                        </Text>
                      ) : null}
                      <FeatureSectionBoundary fallback={t('settings.featureSections.loadFailed')} color={theme.muted}>
                        {db.settings.hideAmounts && (section.id === 'fx' || section.id === 'insights') ? (
                          <Text style={[textStyle,{color:theme.muted}]}>{t('rates.hideHint')}</Text>
                        ) : <FeatureComponent spaceId={featureSpaceId} requestBackup={() => startBackup('save')} />}
                      </FeatureSectionBoundary>
                    </View>
                  );
                })}
              </>
            ) : null}
          </CollapsibleSection>

          {/* 📏 سطر الإصدار الوحيد — تذييل أنيق أسفل الإعدادات (بلا تكرار) */}
          <Text
            style={{
              color: theme.muted,
              fontSize: 10.5,
              textAlign: 'center',
              writingDirection: writingDir,
              marginTop: 4,
            }}
          >
            {t('settings.footer', { ver: currentVersion || '—' })}
          </Text>
            </>
          ) : null}
          </SettingsGroupCard>
          </SettingsPanels>

          {/*
            نافذة الاسترجاع: حقل رمز النسخة + الاسترجاع + الاسترجاع من ملف خارجي
            + استيراد النسخة القديمة .json — كلها هنا حتى لا يأخذ النموذج مساحة ثابتة.
          */}
          <KeyboardAwareModal
            visible={restoreModalOpen}
            onClose={() => {
              if (restoreActive) return;
              setRestoreModalOpen(false);
            }}
            title={t('backup2.restoreTitle')}
            footer={
              <View style={{ ...rowStyle, gap: 8 }}>
                <Btn
                  label={restoreBusy ? t('settings.workingDecrypt') : t('backups.restore')}
                  style={{ flex: 1 }}
                  disabled={restoreActive || !pendingRestore}
                  onPress={() => void runRestore()}
                />
                <Btn
                  label={t('common.close')}
                  variant="soft"
                  style={{ flex: 1 }}
                  disabled={restoreActive}
                  onPress={() => setRestoreModalOpen(false)}
                />
              </View>
            }
          >
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('backup2.restoreNote')}
            </Text>
            {pendingRestore ? (
              <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '800', textAlign: alignText, writingDirection: writingDir }}>
                📄 {pendingRestore.name}
              </Text>
            ) : (
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                {t('backup2.noBackups')}
              </Text>
            )}
            {/* خانة واحدة تقبل كلمة مرور النسخة الجديدة أو رمز التطبيق القديم (توافق خلفي) */}
            <Field
              label={t('backup2.passField')}
              value={restorePin}
              onChangeText={setRestorePin}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              maxLength={64}
              placeholder={t('backup2.passField')}
            />
            <Btn
              label={t('folder.importExternal')}
              variant="soft"
              disabled={restoreActive || folderBusy}
              onPress={() => void pickExternalBackup()}
            />
            {restoreBusy ? (
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <ActivityIndicator color={theme.primary} />
                <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                  {t('settings.workingDecrypt')}
                </Text>
              </View>
            ) : null}
            {restoreMsg ? (
              <Text style={{ color: theme.expense, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>{restoreMsg}</Text>
            ) : null}

            <Divider />
            {/* توافق خلفي: نسخة .json القديمة */}
            <Btn
              label={t('backup2.legacyImport')}
              variant="ghost"
              small
              onPress={() => {
                setRestoreModalOpen(false);
                void legacyImport();
              }}
            />
            <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('backup2.legacyNote')}
            </Text>
          </KeyboardAwareModal>
        </AppKeyboardContainer>
      </Screen>
      </ScreenTransition>
      <TabBar />
      {/*
        🗝️ شاشة إنشاء/تدوير مفتاح الطوارئ — ملء الشاشة، تُركّب فقط بعد قراءة
        الـ`KeyRing` الحي وبضغطة صريحة. الشاشة نفسها تفرض بوابة `PIN` فقط داخلها
        (`runPinGatedRecoveryAction`) ولا تكتب شيئاً قبل نجاحها.
      */}
      {recoveryKeyRing !== null && (recoveryPanel === 'provision' || recoveryPanel === 'rotate') ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.bg, zIndex: 90, elevation: 90 }}>
          <EmergencyRecoverySetupScreen
            spaceId={recoverySpaceId}
            keyRing={recoveryKeyRing}
            mode={recoveryPanel}
            onClose={() => {
              setRecoveryKeyRing(null);
              setRecoveryPanel('none');
              void refreshRecoveryState();
            }}
            onSuccess={() => {
              setRecoveryMsg('');
              void refreshRecoveryState();
            }}
          />
        </View>
      ) : null}
      {/*
        🔐 نافذة الرمز المركّزة (v3.9.2) — الحقول وزر الحفظ فوق لوحة الأرقام دائماً.
        تُركَّب مرة واحدة هنا، وتُفتح من أزرار «تعيين/تغيير/إزالة» أو من تفعيل القفل
        بلا رمز. النجاح يمرّ إلى `finishPinModal`، والإغلاق عبر `closePinModal`.
      */}
      <PINSetupModal
        visible={pinModal !== 'none'}
        mode={pinModal === 'none' ? 'set' : pinModal}
        onClose={closePinModal}
        onDone={(mode) => void finishPinModal(mode)}
      />
      {/*
        👁️ v3.9.2 — معاينة التصدير قبل أي كتابة: تقرير الشهر وCSV كل الحركات يمرّان
        من هذه النافذة وحدها. زر الإجراء يقول «حفظ» لأن المسار هادئ (مجلد محفظتي)،
        ولا يُنشأ ملف قبل الضغط عليه.
      */}
      <ReportPreviewModal
        visible={exportPreview !== null}
        title={exportPreview?.title ?? ''}
        html={exportPreview?.html ?? ''}
        previewText={exportPreview?.text}
        summary={exportPreview?.summary}
        hideAmounts={db.settings.hideAmounts === true}
        actionLabel={t('reportPreview.save')}
        actionIcon="save"
        onShare={saveExportPreview}
        onClose={() => setExportPreview(null)}
      />
      </View>
    </ResponsiveNavigation>
  );
}
