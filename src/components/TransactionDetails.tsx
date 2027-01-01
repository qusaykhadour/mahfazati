import { ProtectedNotice } from './ui';
import { isDebtPayment } from '../lib/payment-integrity';
import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './AppText';
import { Btn, Card, MoneyText, SectionTitle, Tag, useAppLayout, useTheme } from './ui';
import { KeyboardAwareModal } from './KeyboardAwareModal';
import { ReportPreviewModal } from './ReportPreviewModal';
import { requestExportProof } from './ExportProof';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { singleTxHtml } from '../lib/export';
import { localDate, localDayKey } from '../lib/date-time';
import { reportPreviewTitle } from '../lib/report-preview';
import { guardPlaintextExport } from '../lib/pdf-guard';
import { loadReceiptDataUri } from '../lib/receipts';
import { subscribeAppLocked } from '../lib/lock-signal';
import { accountById, categoryById } from '../lib/selectors';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import type { DB, Tx } from '../lib/types';

export function useTransactionSelection() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => subscribeAppLocked(() => setSelectedId(null)), []);
  return [selectedId, setSelectedId] as const;
}

export function TransactionDetails({ id, onClose, inline = false }: {
  id: string | null; onClose: () => void; inline?: boolean;
}) {
  const { db } = useStore();
  const tx = id && db.txs.find(item => item.id === id);
  if (!tx) return null;
  return <Entry key={tx.id} tx={tx} inline={inline} onClose={onClose} />;
}

function Entry({ tx, inline, onClose }: { tx: Tx; inline: boolean; onClose: () => void }) {
  const { db, removeTx } = useStore();
  const { locale, t } = useI18n();
  const { rowStyle, textStyle } = useAppLayout();
  const router = useRouter();
  const theme = useTheme();
  const hidden = db.settings.hideAmounts === true;
  const [mode, setMode] = useState<'view'|'delete'|'attachment'|'preview'>('view');
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const closeChild = () => { setImage(null); setMode('view'); };
  useEffect(() => {
    if (mode !== 'attachment' || hidden || !tx.receipt) return;
    let active = true;
    loadReceiptDataUri(tx.receipt).then(uri => {
      if (active) { setImage(uri); setFailed(!uri); }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [mode, hidden, tx.receipt]);
  const category = categoryById(db, tx.categoryId);
  const kind = t('home.kind.' + tx.kind);
  const date = localDate(tx.date);
  const stamp = Number.isFinite(date.getTime()) ? date.toLocaleString(locale, {
    day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit',
  }) : tx.date;
  const protectedPayment = isDebtPayment(tx);
  const body = (
    <View style={{ gap: 14 }}>
      <SectionTitle right={<Tag label={kind} color={theme.primary} bg={theme.primarySoft} />}>
        {category ? shownName(category.id, category.name, locale) : kind}
      </SectionTitle>
      <MoneyText amount={tx.amount} currency={tx.currency} hidden={hidden} fitNumber
        forceSign={tx.kind === 'expense' ? '-' : tx.kind === 'income' ? '+' : undefined}
        textStyle={{ fontSize: 25, fontWeight: '600' }} />
      <Card style={{ gap: 14 }}>
        <DetailRow label={t('csv.fieldAccount')} value={accountLabel(db,tx.accountId,locale)} />
        {tx.toAccountId ? <DetailRow label={t('tx.toAccount')} value={accountLabel(db,tx.toAccountId,locale)} /> : null}
        {category && <DetailRow label={t('csv.fieldCategory')} value={shownName(category.id,category.name,locale)} />}
        <DetailRow label={t('csv.fieldDate')} value={stamp} />
        {!hidden && tx.note ? <DetailRow label={t('csv.fieldNote')} value={tx.note} /> : null}
        {tx.splits?.map((part,i) => {
          const cat = categoryById(db,part.categoryId);
          return <View style={[rowStyle, { gap: 10, alignItems:'center' }]} key={i}>
            <Text style={[textStyle,{color:theme.muted, flex:1}]}>{cat ? shownName(cat.id,cat.name,locale) : kind}</Text>
            <MoneyText amount={part.amount} currency={tx.currency} hidden={hidden} fitNumber style={{ maxWidth:'55%' }} />
          </View>;
        })}
      </Card>
      {protectedPayment ? <>
        <ProtectedNotice label={t('tx.paymentProtected')} />
        <Btn label={t('tab.debts')} onPress={() => { onClose(); router.push('/debts'); }} />
      </> : <Btn label={t('tx.editTitle')} icon="pencil" onPress={() => {
        onClose();
        router.push({ pathname:'/tx-edit', params:{id:tx.transferGroupId ?? tx.id} });
      }} />}
      <Btn label={t('txList.previewEntry')} icon="file-text" variant="soft" onPress={() => setMode('preview')} />
      {tx.receipt && !hidden ? <Btn label={t('receipt.title')} variant="soft" icon="paperclip"
        onPress={() => { setFailed(false); setMode('attachment'); }} /> : null}
      {!protectedPayment && <Btn label={t('tx.delete')} variant="ghost" icon="trash2" onPress={() => setMode('delete')} />}
    </View>
  );
  if (mode === 'delete' && !protectedPayment) return (
    <KeyboardAwareModal visible interactive presentation="sheet" title={t('tx.delete')} onClose={closeChild}>
      <DetailRow label={kind} value={stamp} />
          {tx.transferGroupId && <Text style={[textStyle,{color:theme.text}]}>{t('tx.deleteGroup')}</Text>}
      <Btn label={t('tx.confirmDelete')} variant="danger" onPress={() => { removeTx(tx.id); onClose(); }} />
      <Btn label={t('tx.cancel')} variant="soft" onPress={closeChild} />
    </KeyboardAwareModal>
  );
  if (mode === 'attachment' && !hidden) return (
    <KeyboardAwareModal visible presentation="full" title={t('receipt.title')} onClose={closeChild}>
      {image ? <Image resizeMode="contain" source={{uri:image}} style={{width:'100%',height:420}} /> :
        <Text style={[textStyle,{color:theme.muted}]}>{t(failed?'receipt.failed':'receipt.loading')}</Text>}
    </KeyboardAwareModal>
  );
  if (mode === 'preview') {
    const html = singleTxHtml(db,tx.id,{locale,reveal:true});
    if (html) return <ReportPreviewModal visible title={reportPreviewTitle('receipt', locale, stamp)}
      html={html} hideAmounts={hidden} onClose={closeChild} onShare={async () => {
        const allowed = await guardPlaintextExport({kind:'pdf',hideAmounts:hidden,t,verify:()=>requestExportProof('pdf')});
        if (!allowed) return false;
        const { sharePdf } = await import('../lib/share');
        return sharePdf(html,'mahfazati-receipt-'+localDayKey(date)+'.pdf');
      }} />;
  }
  return inline ? <Card>{body}</Card> : (
    <KeyboardAwareModal visible presentation="sheet" title={t('txList.detailTitle')} onClose={onClose}>
      {body}
    </KeyboardAwareModal>
  );
}

function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/** اسم الحساب المعروض (افتراضي مترجم أو اسم المستخدم كما هو) — بديل `accountName` */
function accountLabel(db: DB, accountId: string | undefined, locale: string): string {
  const account = accountById(db, accountId);
  return account ? shownName(account.id, account.name, locale) : '—';
}
/** صفّ «عنوان/قيمة» في عمود التفاصيل — محاذاة واتجاه كتابة صريحان من اللغة */
function DetailRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const align = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  return (
    <View style={[rowStyle, { alignItems: 'flex-start', gap: 10 }]}>
      <Text
        style={{ color: theme.muted, fontSize: 12, minWidth: 76, textAlign: align, writingDirection }}
      >
        {label}
      </Text>
      <Text
        style={{
          color: theme.text,
          fontSize: 13.5,
          fontWeight: '700',
          flex: 1,
          textAlign: align,
          writingDirection,
        }}
      >
        {value}
      </Text>
    </View>
  );
}
