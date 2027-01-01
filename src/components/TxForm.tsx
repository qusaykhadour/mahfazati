import { roseAction } from '../theme/design-tokens';
import { ProtectedNotice } from './ui';
import { isDebtPayment } from '../lib/payment-integrity';
import { KeyboardActions } from './KeyboardScrollView';
import { exchangeDifference } from '../lib/transfer-group';
import { ChoiceSheet } from './ChoiceSheet';
import { KeyboardAwareModal } from './KeyboardAwareModal';
import { MaskedEditAmount, useEditAmountReveal } from './MaskedEditAmount';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { requestConfirm } from '../lib/confirm-queue';
import { AppIcon, resolveAppIconName } from './AppIcon';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Text } from './AppText';
import { useRouter } from 'expo-router';
import {
  BackBar,
  Btn,
  Card,
  Chip,
  Empty,
  Field,
  Screen,
  Segmented,
  useAppLayout,
  useTheme,
} from './ui';
import { referenceRate, receivedAtRate, transferFx } from '../lib/transfer-fx';
import { amountToInput, CURRENCIES, moneyText, parseAmount, normalizeDigits, MAX_AMOUNT_MINOR, minorFactor } from '../lib/money';
import { newId, useStore } from '../lib/store';
import { loadReceiptDataUri, removeReceiptFile, saveReceipt } from '../lib/receipts';
import { singleTxHtml } from '../lib/export';
import { localDate, localDayKey } from '../lib/date-time';
import { savePdfQuietly, sharePdf } from '../lib/share';
import { guardPlaintextExport } from '../lib/pdf-guard';
import { requestExportProof } from './ExportProof';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import { UnifiedDateTimePicker } from './UnifiedDateTimePicker';
import { ReportPreviewModal } from './ReportPreviewModal';
import { reportPreviewTitle } from '../lib/report-preview';
import { useI18n } from '../lib/i18n';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import { splitRemaining, splitsBalanced } from '../lib/selectors';
import type { ReceiptRef, Tx, TxKind, TxSplit } from '../lib/types';

/**
 * اسم معروض لحساب/تصنيف افتراضي: يُترجم فقط إن لم يعدّله المستخدم.
 * المنطق كله في `src/lib/default-names.ts` — استدعاء بلا نسخ.
 */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/**
 * صف مسودة في محرّر التقسيم: المبلغ يبقى **نصاً** كما يكتبه المستخدم إلى أن يُحوَّل
 * بأصغر وحدة وقت الحساب/الحفظ (فلا كسور عائمة ولا فقدان أرقام أثناء الكتابة).
 */
interface SplitDraftRow {
  id: string;
  categoryId: string;
  amount: string;
  note: string;
}

function draftToSplits(rows: SplitDraftRow[], currency: Tx['currency']): TxSplit[] {
  return rows.map((row) => {
    const split: TxSplit = {
      id: row.id,
      categoryId: row.categoryId,
      amount: parseAmount(row.amount, currency),
    };
    const note = row.note.trim();
    if (note) split.note = note;
    return split;
  });
}

export function TxForm({
  initial,
  defaultKind = 'expense',
  prefill,
  sheet = false,
  onSheetClose,
}: {
  initial?: Tx;
  defaultKind?: TxKind;
  prefill?: Partial<Tx>;
  /** v4.6.0 / M1 — عرض النموذج داخل صفيحة تفاعلية قابلة للسحب والإغلاق */
  sheet?: boolean;
  onSheetClose?: () => void;
}) {
  const { db, addTx, updateTx, removeTx } = useStore();
  const { locked: amountsLocked, reveal } = useEditAmountReveal(
    db.settings.hideAmounts === true && (!!initial || prefill?.amount != null), initial?.id,
  );
  const lockedTx = amountsLocked ? initial : undefined;
  const protectedPayment = isDebtPayment(initial) ||
    (initial && isDebtPayment(db.txs.find(tx => tx.id === initial.id)));
  const { t, locale } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const router = useRouter();
  const activeAccounts = db.accounts.filter((item) => !item.archived);
  const KIND_OPTIONS: { value: TxKind; label: string; emoji: string }[] = [
    { value: 'expense', label: t('tx.kindExpense'), emoji: 'arrow-up-right' },
    { value: 'income', label: t('tx.kindIncome'), emoji: 'arrow-down-left' },
    { value: 'transfer', label: t('tx.kindTransfer'), emoji: 'arrow-right-left' },
  ];

  const [draftKind, setKind] = useState<TxKind>(initial?.kind ?? prefill?.kind ?? defaultKind);
  const kind = lockedTx?.kind ?? draftKind;
  const [amount, setAmount] = useState(
    initial
      ? amountToInput(initial.amount, initial.currency)
      : prefill?.amount != null
        ? amountToInput(prefill.amount, prefill.currency ?? 'SYP')
        : ''
  );
  const [draftAccountId, setAccountId] = useState(
    initial?.accountId ??
      (prefill?.currency
        ? activeAccounts.find((account) => account.currency === prefill.currency)?.id
        : undefined) ??
      activeAccounts[0]?.id ??
      ''
  );
  const [draftToAccountId, setToAccountId] = useState(initial?.toAccountId ?? '');
  const accountId = lockedTx?.accountId ?? draftAccountId;
  const toAccountId = lockedTx ? lockedTx.toAccountId ?? '' : draftToAccountId;
  const [commission,setCommission]=useState(()=>initial?.transferFx?.commissionMinor
    ? amountToInput(initial.transferFx.commissionMinor,initial.transferFx.currency) : '');
  const [rateInput, setRateInput] = useState('');
  const [toAmount, setToAmount] = useState(() => {
    if (initial?.toAmount == null) return '';
    const target = db.accounts.find((a) => a.id === initial.toAccountId);
    return amountToInput(initial.toAmount, target?.currency ?? initial.currency);
  });
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? prefill?.categoryId ?? '');
  const [note, setNote] = useState(initial?.note ?? prefill?.note ?? '');
  /**
   * 🗓️ v3.9.1: تاريخ ووقت الحركة يُختاران من التقويم الموحّد (`UnifiedDateTimePicker`)
   * بدل تثبيتهما على «الآن». الافتراضي «الآن» — أي أن السلوك القديم هو الحالة الأولى،
   * والتقويم يفتح فقط إذا أراد المستخدم تاريخاً آخر (نقرة واحدة على «الآن» تُعيده).
   */
  const [date, setDate] = useState<string>(initial?.date ?? prefill?.date ?? new Date().toISOString());
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // تقسيم الحركة على عدة تصنيفات: الوضع مطويّ إلا إذا كانت الحركة المحفوظة مقسومة
  const [draftSplitMode, setSplitMode] = useState<boolean>((initial?.splits?.length ?? 0) > 0);
  const splitMode = lockedTx ? !!lockedTx.splits?.length : draftSplitMode;
  const [splitRows, setSplitRows] = useState<SplitDraftRow[]>(() =>
    (initial?.splits ?? []).map((split) => ({
      id: split.id,
      categoryId: split.categoryId,
      amount: amountToInput(split.amount, initial?.currency ?? 'SYP'),
      note: split.note ?? '',
    }))
  );
  // إيصال مشفّر: uri صورة مختارة لم تُحفظ بعد، أو معاينة مفكوكة لحركة موجودة
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [loadedReceipt, setLoadedReceipt] = useState<{ ref: ReceiptRef; uri: string } | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptMsg, setReceiptMsg] = useState('');
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  /** 👁️ معاينة السند قبل المشاركة (v3.9.1) — لا مشاركة تلقائية */
  const [preview, setPreview] = useState<{ html: string; fileName: string; title: string; action: 'save' | 'share' } | null>(null);
  /** رسالة نجاح/فشل داخل الشاشة — بدل النوافذ النظامية السوداء */
  const [reportMsg, setReportMsg] = useState('');
  const existingReceipt: ReceiptRef | undefined = initial?.receipt;
  const hasAttachment = !receiptRemoved && !!(receiptUri || existingReceipt);
  const receiptPreview = receiptRemoved || db.settings.hideAmounts ? null :
    receiptUri ?? (loadedReceipt && loadedReceipt.ref === existingReceipt ? loadedReceipt.uri : null);
  const [beforeSplit, setBeforeSplit] = useState<{active:boolean; rows:SplitDraftRow[]} | null>(null);
  const cancelSplit = () => {
    if (beforeSplit) { setSplitMode(beforeSplit.active); setSplitRows(beforeSplit.rows); }
    setBeforeSplit(null);
  };

  const title = initial ? t('tx.editTitle') : t('tx.newTitle');
  const draftSignature = JSON.stringify({
    draftKind, amount, draftAccountId, draftToAccountId, commission, rateInput, toAmount, categoryId,
    note, date, draftSplitMode, splitRows, receiptRemoved, receiptUri: receiptUri ? true : false,
  });
  const baselineRef = React.useRef<string | null>(null);
  if (baselineRef.current === null) baselineRef.current = draftSignature;
  const draftDirty = draftSignature !== baselineRef.current;
  const askingRef = React.useRef(false);
  const requestClose = React.useCallback(() => {
    if (askingRef.current) return;
    const leave = () => {
      if (onSheetClose) onSheetClose();
      else router.back();
    };
    if (!draftDirty) { leave(); return; }
    askingRef.current = true;
    void requestConfirm({
      title: t('tx.discardTitle'),
      message: t('tx.discardMessage'),
      confirmLabel: t('tx.discardConfirm'),
      cancelLabel: t('tx.cancel'),
      danger: true,
    }).then((confirmed) => {
      askingRef.current = false;
      if (confirmed) leave();
    }).catch(() => { askingRef.current = false; });
  }, [draftDirty, onSheetClose, router, t]);
  const frameView = (content: React.ReactNode, footer: React.ReactNode, heading = title) => {
    if (sheet) {
      return (
        <KeyboardAwareModal visible interactive presentation="sheet" title={heading} onClose={requestClose} footer={footer}>
          {content}
        </KeyboardAwareModal>
      );
    }
    return (
      <Screen form keyboardAvoiding footer={footer}>
        <BackBar title={heading} onBack={() => router.back()} />
        {content}
      </Screen>
    );
  };
  const accountOptions = activeAccounts.map(item => ({
    value:item.id, label:shownName(item.id,item.name,locale)+' · '+CURRENCIES[item.currency].symbol,
    icon:resolveAppIconName(item.kind==='bank'?'landmark':item.kind==='wallet'?'wallet':'banknote'),
  }));

  // فك تشفير الإيصال المحفوظ للعرض — في الذاكرة فقط، ولا ملف صريح على القرص
  useEffect(() => {
    let alive = true;
    if (!existingReceipt || db.settings.hideAmounts) return;
    loadReceiptDataUri(existingReceipt)
      .then((uri) => {
        if (alive && uri) setLoadedReceipt({ref:existingReceipt,uri});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [existingReceipt, db.settings.hideAmounts]);

  const account = db.accounts.find((a) => a.id === accountId);
  const currency = lockedTx?.currency ?? account?.currency ?? 'SYP';
  const targetAccount = db.accounts.find((a) => a.id === toAccountId);
  const targetCurrency = targetAccount?.currency ?? currency;

  const categoryKind = kind === 'income' ? 'income' : 'expense';
  const categories = db.categories.filter((c) => c.kind === categoryKind);
  const activeCategoryId = categories.some((c) => c.id === categoryId)
    ? categoryId
    : (categories[0]?.id ?? '');

  const amountMinor = parseAmount(amount, currency);

  /* ==================== تقسيم الحركة ==================== */
  // التحويل لا يُقسَّم: له حسابان ومبلغ واصل مستقل
  const splitActive = splitMode && kind !== 'transfer';
  const splitDrafts = splitActive ? draftToSplits(splitRows, currency) : [];
  // المتبقي والتطابق بـBigInt داخل selectors — لا جمع عائم ولا «مطابقة» تقريبية
  const splitRest = splitRemaining(amountMinor, splitDrafts);
  const splitSumOk = splitsBalanced(amountMinor, splitDrafts);
  const splitCategoriesOk = splitDrafts.every((split) => split.categoryId.length > 0);
  const splitValid = amountsLocked || !splitActive || (splitSumOk && splitCategoriesOk);
  const splitMetadata = new Map(splitRows.map(({ id, categoryId, note }) => [id, { categoryId, note }]));
  const visibleSplitRows = lockedTx ? (lockedTx.splits ?? []).map(({ id, categoryId, note }) => ({
    id, amount: '', ...(splitMetadata.get(id) ?? { categoryId, note: note ?? '' }),
  })) : splitRows;

  const setSplitRow = (id: string, patch: Partial<SplitDraftRow>) =>
    setSplitRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const addSplitRow = () => {
    // التصنيف الأول غير المستخدم بعد — أسرع من اختيار يدوي مكرر
    const used = new Set(splitRows.map((row) => row.categoryId));
    const next = categories.find((category) => !used.has(category.id)) ?? categories[0];
    setSplitRows((rows) => [
      ...rows,
      { id: newId('spl'), categoryId: next?.id ?? '', amount: '', note: '' },
    ]);
  };

  const removeSplitRow = (id: string) =>
    setSplitRows((rows) => (rows.length <= 1 ? rows : rows.filter((row) => row.id !== id)));

  const toggleSplit = () => {
    if (splitMode) {
      setSplitMode(false);
      return;
    }
    // أول صف يبدأ بكامل المبلغ والتصنيف المختار: التقسيم يبدأ من «مطابق» ثم يُوزَّع
    if (splitRows.length === 0) {
      setSplitRows([{ id: newId('spl'), categoryId: activeCategoryId, amount, note: '' }]);
    }
    setSplitMode(true);
  };

  const samePair = initial?.accountId === accountId && initial?.toAccountId === toAccountId;
  const original = samePair ? initial?.transferFx : undefined;
  const reference = original?.referenceRate ?? referenceRate(db.settings, currency, targetCurrency);
  const foreign=kind==='transfer' && !!targetAccount && currency!==targetCurrency;
  const feeText=foreign ? normalizeDigits(commission.replace(',', '.')) : '';
  const feeValid=!feeText || (/^\d+(?:\.\d+)?$/.test(feeText)
    && (feeText.split('.')[1]?.length??0)<=CURRENCIES[targetCurrency].decimals
    && Number(feeText)*minorFactor(targetCurrency)<=MAX_AMOUNT_MINOR);
  const commissionMinor=feeValid ? parseAmount(feeText,targetCurrency) : 0;
  const gross=foreign ? receivedAtRate(amountMinor,currency,targetCurrency,rateInput || reference.toFixed(8)) : amountMinor;
  const receivedMinor=toAmount ? parseAmount(toAmount,targetCurrency) : gross-commissionMinor;
  const baseFx=!foreign ? undefined :
    original && !rateInput && amountMinor===initial?.amount && receivedMinor===initial.toAmount
      && commissionMinor===(original.commissionMinor??0) ? original :
    transferFx(amountMinor,receivedMinor+commissionMinor,currency,targetCurrency,reference,rateInput);
  const fx=baseFx && {...baseFx,commissionMinor,
    differenceMinor:baseFx.referenceMinor>0 ? baseFx.referenceMinor-receivedMinor : 0};
  const difference=fx ? exchangeDifference(fx) : 0;

  const attachReceipt = async () => {
    setReceiptMsg('');
    try {
      const picker = require('expo-image-picker') as typeof import('expo-image-picker');
      const permission = await picker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setReceiptMsg(t('receipt.denied'));
        return;
      }
      const picked = await picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      const asset = picked.canceled ? undefined : picked.assets?.[0];
      if (!asset?.uri) return;
      setReceiptUri(asset.uri);
      setReceiptRemoved(false);
    } catch {
      setReceiptMsg(t('receipt.failed'));
    }
  };

  const dropReceipt = async () => {
    setReceiptMsg('');
    setReceiptUri(null);
    setLoadedReceipt(null);
    setReceiptRemoved(true);
  };

  const saving = React.useRef(false);
  const onSave = async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      await saveDraft();
    } finally {
      saving.current = false;
      setReceiptBusy(false);
    }
  };
  const saveDraft = async () => {
    if (protectedPayment || (amountsLocked && !lockedTx)) return;
    setError('');
    if (!lockedTx) {
    if (!account) {
      setError(t('tx.errNoAccount'));
      return;
    }
    if (amountMinor <= 0) {
      setError(t('tx.errAmount'));
      return;
    }
    // تقسيم غير مطابق أو بجزء غير موجب → لا حفظ (نفس الشرط الذي يعطّل الزر)
    if (splitActive && !splitValid) {
      setError(t('split.mismatch'));
      return;
    }

    // معرّف معروف مسبقاً حتى يُربط الإيصال المشفّر بالحركة قبل حفظها
    if (kind === 'transfer') {
      if (!targetAccount || targetAccount.id === account.id) {
        setError(t('tx.errSameAccount'));
        return;
      }
      if (!feeValid || receivedMinor+commissionMinor>MAX_AMOUNT_MINOR) {
        setError(t('tx.commissionError'));
        return;
      }
      if (receivedMinor <= 0 || (foreign && !fx?.rate)) {
        setError(t('tx.errInvalidReceived'));
        return;
      }
    }
    }
    const txId = initial?.id ?? newId('tx');

    // الإيصال: يُضغط ويُشفَّر ويُكتب على القرص قبل حفظ الحركة — فشله يمنع الحفظ
    let receiptRef: ReceiptRef | undefined = receiptRemoved ? undefined : existingReceipt;
    if (receiptUri) {
      setReceiptBusy(true);
      const saved = await saveReceipt(txId, receiptUri);
      setReceiptBusy(false);
      if (!saved) {
        setError(t('receipt.tooLarge'));
        return;
      }
      receiptRef = saved;
    }

    const metadata = {
      note: note.trim() || undefined,
      date,
      receipt: receiptRef,
    };
    if (lockedTx) {
      // Merge metadata into the stored movement without recomputing any money or rates.
      const patch: Partial<Tx> = { ...metadata };
      if (lockedTx.kind !== 'transfer') {
        if (lockedTx.splits?.length) {
          const splits = lockedTx.splits.map(split => {
            const draft = splitMetadata.get(split.id);
            return draft ? { ...split, categoryId: draft.categoryId, note: draft.note.trim() || undefined } : split;
          });
          if (splits.some((split, index) => split.categoryId !== lockedTx.splits![index].categoryId ||
            split.note !== lockedTx.splits![index].note)) {
            patch.splits = splits;
            patch.categoryId = splits[0].categoryId;
          }
        } else if (categoryId !== (lockedTx.categoryId ?? '')) {
          patch.categoryId = activeCategoryId || undefined;
        }
      }
      updateTx(lockedTx.id, patch);
    } else {
    const base = { ...metadata, kind, amount: amountMinor, currency, accountId };
    if (kind === 'transfer') {
      if (!targetAccount) return;
      const payload = {
        ...base,
        toAccountId: targetAccount.id,
        toAmount: receivedMinor,
        transferFx: fx,
        categoryId: undefined,
        // التحويل لا يحمل أجزاء تقسيم — نمسح أي أجزاء قديمة عند تعديل حركة مقسومة
        splits: undefined,
      };
      if (initial) updateTx(initial.id, payload);
      else addTx(payload, txId);
    } else {
      const payload = {
        ...base,
        toAccountId: undefined,
        toAmount: undefined,
        transferFx: undefined,
        // التصنيف الأصلي يبقى أول جزء (لسرد الحركات) بينما التوزيع من splits
        categoryId: splitActive
          ? splitDrafts[0]?.categoryId || activeCategoryId || undefined
          : activeCategoryId || undefined,
        // خارج وضع التقسيم يجب ألا يبقى أي أثر لأجزاء قديمة
        splits: splitActive ? splitDrafts : undefined,
      };
      if (initial) updateTx(initial.id, payload);
      else addTx(payload, txId);
    }
    }

    if (receiptRemoved && existingReceipt && !receiptRef) void removeReceiptFile(existingReceipt);
    router.back();
  };

  /**
   * HTML سند الحركة المحفوظة — مصدر واحد لزرّي السند (حفظ صامت + مشاركة صريحة)
   * حتى لا يختلف ملفٌ عن آخر. يعيد null إن غابت الحركة (حُذفت من شاشة أخرى).
   */
  const receiptHtml = async (): Promise<string | null> => {
    const txId = initial?.id;
    if (!txId) return null;
    const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
    const profileName = profiles.find((profile) => profile.id === activeId)?.name;
    return singleTxHtml(db, txId, { locale, profileName, reveal: true });
  };

  const openReceiptPreview = async (action: 'save' | 'share') => {
    setReportMsg('');
    try {
      const html = await receiptHtml();
      if (!html) {
        setReportMsg(t('pdf.failed'));
        return;
      }
      const savedDate = localDate(initial?.date ?? date);
      const prefix = action === 'save' ? 'Mahfazati-Receipt-' : 'mahfazati-receipt-';
      setPreview({
        html, action,
        fileName: prefix + localDayKey(savedDate) + '.pdf',
        title: reportPreviewTitle('receipt', locale, savedDate.toLocaleDateString(locale)),
      });
    } catch {
      setReportMsg(t('pdf.failed'));
    }
  };

  const sharePreview = async (): Promise<boolean> => {
    if (!preview) return false;
    const allowed = await guardPlaintextExport({
      kind: 'pdf',
      hideAmounts: db.settings.hideAmounts === true,
      t,
      verify: () => requestExportProof('pdf'),
    });
    if (!allowed) return false;
    if (preview.action === 'save') {
      const saved = await savePdfQuietly(preview.html, preview.fileName);
      if (saved) setReportMsg(t('pdf.savedFolder', { name: preview.fileName }));
      return Boolean(saved);
    }
    return sharePdf(preview.html, preview.fileName);
  };

  if (protectedPayment) {
    const content = (
      <>
        <Card><ProtectedNotice label={t('tx.paymentProtected')} /></Card>
        <Btn label={t('tab.debts')} onPress={() => router.replace('/debts')} />
      </>
    );
    if (sheet) {
      return (
        <KeyboardAwareModal visible interactive presentation="sheet" title={t('tab.debts')} onClose={requestClose}>
          {content}
        </KeyboardAwareModal>
      );
    }
    return (
      <Screen>
        <BackBar title={t('tab.debts')} onBack={() => router.back()} />
        {content}
      </Screen>
    );
  }

  if (activeAccounts.length === 0 && !initial) {
    const content = (
      <>
        <Card>
          <Empty emoji="wallet" text={t("tx.needAccountFirst")} hint={t("tx.needAccountHint")} />
        </Card>
        <Btn label={t("tx.addAccount")} onPress={() => router.replace('/account-form')} />
      </>
    );
    if (sheet) {
      return (
        <KeyboardAwareModal visible interactive presentation="sheet" title={title} onClose={requestClose}>
          {content}
        </KeyboardAwareModal>
      );
    }
    return (
      <Screen>
        <BackBar title={title} onBack={() => router.back()} />
        {content}
      </Screen>
    );
  }

  // v3.8.1: keyboardAvoiding — زر الحفظ يبقى مرئياً فوق الكيبورد/شريط الإيماءات
  /*
   * 🔒 v3.9.3 — الشريط الثابت: زر الحفظ (وبيان الخطأ) خارج منطقة التمرير.
   * في v3.9.2 كان زر «حفظ الحركة» آخر عنصر داخل المحتوى، فيقع تحت حدّ الشاشة في
   * نموذج التحويل على الهاتف (y≈2399/2400) وعلى التابلت (تحت 1600px)، وكان
   * تمرير النموذج لا ينجح دائماً ⇒ التحويل مستحيل (لقطات 104–110، 186–198).
   * v4.6.0 / M1: النموذج نفسه يُعاد استخدامه داخل الصفيحة التفاعلية عبر `sheet`.
   */
  const footerNode = (
        <>
          {error ? (
            <Text
              style={{
                color: theme.expense,
                fontSize: 12.5,
                fontWeight: '700',
                ...textStyle,
              }}
            >
              {error}
            </Text>
          ) : null}
          {splitActive && !splitValid ? (
            <Text style={{ color: theme.expense, fontSize: 11.5, ...textStyle }}>
              {t('split.mismatch')}
            </Text>
          ) : null}
          <Btn
            label={initial ? t('tx.saveEdit') : t('tx.save')}
            onPress={onSave}
            // تقسيم غير مطابق/بجزء غير موجب يعطّل الحفظ (نفس الشرط مفروض داخل onSave)
            disabled={!splitValid || (amountsLocked && !lockedTx)}
          />
        </>
  );

  const body = (
    <>
      {!lockedTx && <Segmented
        value={kind}
        onChange={(next) => {
          setKind(next);
          // التحويل لا يُقسَّم — إبقاء المحرّر مفتوحاً كان سيحفظ أجزاء بلا معنى
          if (next === 'transfer') setSplitMode(false);
        }}
        options={KIND_OPTIONS}
      />}

      <Card form style={{ gap: 12 }}>
        {amountsLocked ? <>
          <MaskedEditAmount label={t('tx.amount', { sym: CURRENCIES[currency].symbol })} />
          <Btn label={t('common.revealAmountForEdit')} variant="soft" onPress={reveal} />
        </> : <Field
          label={t('tx.amount', { sym: CURRENCIES[currency].symbol })}
          value={amount}
          onChangeText={setAmount}
          placeholder="0"
          keyboardType="decimal-pad"
          inputStyle={{ fontSize: 26, fontWeight: '800', paddingVertical: 14 }}
        />}
        {amountMinor > 0 && !amountsLocked && (!db.settings.hideAmounts || !!initial) ? (
          <Text style={{ color: theme.muted, fontSize: 12, ...textStyle }}>
            {moneyText(amountMinor, currency)}
          </Text>
        ) : null}

        {lockedTx ? <Text style={[textStyle, { color: theme.muted }]}>
          {KIND_OPTIONS.find(option => option.value === kind)?.label}{account ? ` · ${shownName(account.id, account.name, locale)}` : ''}
        </Text> : <ChoiceSheet title={kind === 'transfer' ? t('tx.fromAccount') : t('tx.account')}
          options={accountOptions} value={accountId} onChange={value => { setAccountId(value); setCommission(''); setRateInput(''); setToAmount(''); }} />}

        {kind === 'transfer' ? amountsLocked ? (
          <>
            {targetAccount && <Text style={[textStyle, { color: theme.muted }]}>
              {t('tx.toAccount')} · {shownName(targetAccount.id, targetAccount.name, locale)}
            </Text>}
            <MaskedEditAmount label={t('tx.fxNet')} />
            <MaskedEditAmount label={t('tx.commission')} />
          </>
        ) : (
          <>
            <ChoiceSheet title={t('tx.toAccount')} options={accountOptions.filter(item => item.value !== accountId)}
              value={toAccountId} placeholder={t('tx.chooseTarget')}
              onChange={value => { setToAccountId(value); setCommission(''); setRateInput(''); setToAmount(''); }} />

            {targetAccount && currency !== targetCurrency ? <>
                <Text style={[textStyle,{color:theme.muted,fontSize:14}]}>
                  {reference ? t('tx.fxReference')+' · '+currency+' → '+targetCurrency+'  '+reference : t('tx.fxMissing')}
                </Text>
                <Field label={t('tx.fxActual')+' · '+targetCurrency+' / '+currency}
                  value={rateInput} keyboardType="decimal-pad"
                  onChangeText={value=>{setRateInput(value);setToAmount('');}}
                  placeholder={String(fx?.rate || reference || '—')} />
              </> : null}
              <Field label={t('tx.fxNet')+' · '+targetCurrency} value={toAmount}
                onChangeText={value=>{setToAmount(value);setRateInput('');}}
                placeholder={receivedMinor>0 ? amountToInput(receivedMinor,targetCurrency) : '0'}
                keyboardType="decimal-pad" />
              {foreign && <>
                <Field label={t('tx.commission')+' · '+targetCurrency} value={commission} onChangeText={setCommission}
                  keyboardType="decimal-pad" placeholder="0" />
                <Text style={[textStyle,{color:feeValid?theme.muted:theme.expense,fontSize:13}]}>
                  {t(feeValid?'tx.commissionHint':'tx.commissionError')}
                </Text>
              </>}
              {difference!==0 && !db.settings.hideAmounts ?
                <Text style={[textStyle,{color:theme.text,fontSize:14}]}>
                  {t(difference<0?'tx.fxGain':'tx.fxLoss')} · {moneyText(Math.abs(difference),targetCurrency)}
                </Text> : null}
            <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
              {targetAccount && !db.settings.hideAmounts
                ? t('tx.fxPosted', { amt: moneyText(receivedMinor, targetCurrency) })
                : t('tx.chooseTarget')}
            </Text>
          </>
        ) : (
          <>
            {!splitMode && <ChoiceSheet title={t('tx.category')} value={activeCategoryId} onChange={setCategoryId}
              options={categories.map(c=>({value:c.id,label:shownName(c.id,c.name,locale),icon:resolveAppIconName(c.emoji)}))} />}
            {(!amountsLocked || splitMode) && <Btn label={splitMode ? t('split.summary',{n:visibleSplitRows.length}) : t('split.title')} icon="split" variant="soft"
              onPress={() => {
                setBeforeSplit({active:draftSplitMode,rows:splitRows});
                if (!splitMode) toggleSplit();
              }} />}
            {beforeSplit && (!amountsLocked || splitMode) ? (
              <KeyboardAwareModal visible presentation="sheet" title={t('split.title')} onClose={cancelSplit}>
                {visibleSplitRows.map((splitRow, index) => (
                  <View
                    key={splitRow.id}
                    style={{
                      gap: 9,
                      padding: 11,
                      borderRadius: 15,
                      backgroundColor: theme.cardAlt,
                      borderWidth: 1,
                      borderColor: theme.border,
                    }}
                  >
                    <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                      <Text
                        style={{
                          color: theme.muted,
                          fontSize: 11.5,
                          fontWeight: '800',
                          flex: 1,
                          ...textStyle,
                        }}
                      >
                        #{index + 1}
                      </Text>
                      {/*
                        «حذف الجزء» قرص واضح بإطار وخلفية ناعمة للمصروف:
                        هدف لمس ≥ 40dp، ودور «زر». نفس الوظيفة ونفس التسمية.
                      */}
                       {!amountsLocked && <Pressable
                        onPress={() => removeSplitRow(splitRow.id)}
                        disabled={splitRows.length <= 1}
                        accessibilityRole="button"
                        accessibilityLabel={t('split.remove')}
                        accessibilityState={{ disabled: splitRows.length <= 1 }}
                        style={({ pressed }) => ({
                          minWidth: 48,
                          minHeight: 48,
                          paddingHorizontal: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          ...roseAction,
                          opacity: splitRows.length <= 1 ? 0.35 : pressed ? 0.7 : 1,
                        })}
                      >
                        <AppIcon name="trash2" color={theme.expense} size={20} />
                       </Pressable>}
                    </View>

                    <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 6 }}>
                      {categories.map((category) => (
                        <Chip
                          key={category.id}
                          label={`${shownName(category.id, category.name, locale)}`}
                          active={category.id === splitRow.categoryId}
                          color={category.color}
                          onPress={() => setSplitRow(splitRow.id, { categoryId: category.id })}
                        />
                      ))}
                    </View>

                    {amountsLocked ? <MaskedEditAmount label={t('split.amount')} /> : <Field
                      label={`${t('split.amount')} (${CURRENCIES[currency].symbol})`}
                      value={splitRow.amount}
                      onChangeText={(text) => setSplitRow(splitRow.id, { amount: text })}
                      placeholder="0"
                      keyboardType="decimal-pad"
                    />}
                    <Field
                      label={t('split.note')}
                      value={splitRow.note}
                      onChangeText={(text) => setSplitRow(splitRow.id, { note: text })}
                      placeholder={t('tx.notePh')}
                    />
                  </View>
                ))}

                    {/*
                      🔒 v3.9.3 — «+ جزء» كان زراً صغيراً (هدف لمس ضيّق) فتُفوَّت
                      النقرة ويُظنّ أن الإضافة لا تعمل (لقطات en-phone-dark 142–147).
                      صار بعرض كامل وارتفاع ≥48dp، ويُضيف صفاً فارغاً جاهزاً للكتابة.
                    */}
                    {!amountsLocked && <Btn
                      variant="soft"
                      icon="plus"
                      label={t('split.add')}
                      onPress={addSplitRow}
                      style={{ minHeight: 48, alignSelf: 'stretch' }}
                    />}

                <View style={{ gap: 4 }}>
                  <Text style={{ color: theme.muted, fontSize: 12, ...textStyle }}>
                    {t('split.remaining')}: {amountsLocked ? HIDDEN_AMOUNT : moneyText(splitRest, currency, {hidden:db.settings.hideAmounts})}
                  </Text>
                  {!amountsLocked && <Text
                    style={{
                      color: splitSumOk && splitCategoriesOk ? theme.income : theme.expense,
                      fontSize: 12,
                      fontWeight: '800',
                      ...textStyle,
                    }}
                  >
                    {splitSumOk && splitCategoriesOk ? t('split.match') : t('split.mismatch')}
                  </Text>}
                </View>
                <KeyboardActions>
                  <Btn label={t('split.done')} disabled={!splitValid} onPress={() => setBeforeSplit(null)} />
                </KeyboardActions>
                {!amountsLocked && <Btn label={t('split.disable')} variant="ghost" onPress={() => {setSplitMode(false);setBeforeSplit(null);}} />}
              </KeyboardAwareModal>
            ) : null}
          </>
        )}

        <Field label={t('tx.note')} value={note} onChangeText={setNote} placeholder={t('tx.notePh')} />

        {/*
          🗓️ التقويم الموحّد (v3.9.1): يوم/شهر/سنة من شبكة تفاعلية + ساعة/دقيقة،
          وزر «الآن» محدد افتراضياً. لا كتابة نصية للتاريخ في أي حركة (دخل/صرف/تحويل).
        */}
        <UnifiedDateTimePicker
          mode="datetime"
          value={date}
          onChange={setDate}
          label={t('tx.dateTime')}
          hint={t('datePicker.txHint')}
        />

        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.muted, fontSize: 12.5, ...textStyle }}>
            {t('receipt.title')}
          </Text>
          {receiptPreview ? (
            <Image
              source={{ uri: receiptPreview }}
              style={{
                width: '100%',
                height: 180,
                borderRadius: 14,
                backgroundColor: theme.cardAlt,
              }}
              resizeMode="cover"
            />
          ) : null}
          <View style={{ ...rowStyle, gap: 8 }}>
            <Btn
              small
              variant="soft"
              icon="paperclip"
              style={{ flex: 1 }}
              label={
                receiptBusy
                  ? t('receipt.loading')
                  : hasAttachment
                    ? t('receipt.replace')
                    : t('receipt.attach')
              }
              onPress={attachReceipt}
              disabled={receiptBusy}
            />
            {hasAttachment ? (
              <Btn
                small
                variant="danger"
                style={{ flex: 1 }}
                label={t('receipt.remove')}
                onPress={dropReceipt}
                disabled={receiptBusy}
              />
            ) : null}
          </View>
          <Text style={{ color: theme.muted, fontSize: 10.5, ...textStyle, lineHeight: 16 }}>
            {receiptMsg || t('receipt.encryptedHint')}
          </Text>
        </View>
      </Card>

      {initial ? (
        <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
          {t('tx.dated', { date: localDate(date).toLocaleDateString(locale) })}
        </Text>
      ) : null}

      {initial ? (
        <View style={{ gap: 8 }}>
          <Btn
            label={t('pdf.saveReceipt')}
            icon="receipt-text"
            onPress={() => void openReceiptPreview('save')}
          />
          <Btn label={t('pdf.share')} icon="share2" variant="soft"
            onPress={() => void openReceiptPreview('share')} />
          {preview && (
            <ReportPreviewModal visible title={preview.title} html={preview.html}
              hideAmounts={db.settings.hideAmounts === true}
              actionLabel={preview.action === 'save' ? t('reportPreview.save') : t('reportPreview.share')}
              actionIcon={preview.action === 'save' ? 'save' : 'share2'}
              onShare={sharePreview} onClose={() => setPreview(null)} />
          )}
          {reportMsg ? (
            <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>{reportMsg}</Text>
          ) : null}
        </View>
      ) : null}

      {initial ? (
        confirmDelete ? (
          <KeyboardAwareModal visible presentation="dialog" title={t('tx.delete')} onClose={() => setConfirmDelete(false)}>
            <Text style={[textStyle,{color:theme.muted}]}>{new Date(initial.date).toLocaleDateString(locale)}</Text>
              {initial.transferGroupId && <Text style={[textStyle,{color:theme.text}]}>{t('tx.deleteGroup')}</Text>}
            <View style={{ ...rowStyle, gap: 8 }}>
            <Btn
              label={t("tx.confirmDelete")}
              variant="danger"
              style={{ flex: 1 }}
              onPress={() => {
                removeTx(initial.id);
                router.back();
              }}
            />
            <Btn label={t("tx.cancel")} variant="soft" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} />
            </View>
          </KeyboardAwareModal>
        ) : (
          <Btn icon="trash2" label={t("tx.delete")} variant="ghost" onPress={() => setConfirmDelete(true)} />
        )
      ) : null}
    </>
  );

  return frameView(body, footerNode);
}
