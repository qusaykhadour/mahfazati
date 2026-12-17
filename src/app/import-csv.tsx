import { AppIcon } from '../components/AppIcon';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/AppText';
import { useRouter } from 'expo-router';
import { BackBar, Btn, Card, Chip, Empty, Screen, SectionTitle, useAppLayout, useTheme } from '../components/ui';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { moneyText } from '../lib/money';
import {
  buildCandidates,
  candidatesToTxs,
  guessColumnMap,
  parseCsv,
  type CsvColumnMap,
  type ImportCandidate,
  type ParsedCsv,
} from '../lib/csv-import';

/** حقول الخريطة القابلة للربط بعمود من الملف */
const FIELDS: { key: keyof CsvColumnMap; labelKey: string; required?: boolean }[] = [
  { key: 'date', labelKey: 'csv.fieldDate', required: true },
  { key: 'amount', labelKey: 'csv.fieldAmount', required: true },
  { key: 'kind', labelKey: 'csv.fieldKind' },
  { key: 'currency', labelKey: 'csv.fieldCurrency' },
  { key: 'account', labelKey: 'csv.fieldAccount' },
  { key: 'category', labelKey: 'csv.fieldCategory' },
  { key: 'note', labelKey: 'csv.fieldNote' },
];

/**
 * معالج استيراد حركات من ملف CSV خارجي:
 * اختيار الملف ← اكتشاف الفاصل والأعمدة ← ربط الأعمدة يدوياً إن لزم ← معاينة كل سطر
 * (جاهز / مكرّر / مرفوض مع السبب) ← حفظ الحركات المقبولة فقط.
 * كل شيء محلي: الملف يُقرأ في الذاكرة، ولا يُرفع ولا يُنسخ إلى أي مكان.
 */
export default function ImportCsvScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { t, locale } = useI18n();
  const { db, addTx } = useStore();

  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [map, setMap] = useState<CsvColumnMap | null>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<number | null>(null);

  const candidates: ImportCandidate[] = useMemo(() => {
    if (!parsed || !map) return [];
    return buildCandidates(parsed, map, {
      accounts: db.accounts,
      categories: db.categories,
      settings: db.settings,
      txs: db.txs,
      locale,
    });
  }, [parsed, map, db.accounts, db.categories, db.settings, db.txs, locale]);

  const ready = candidates.filter((item) => item.ok && !item.duplicate);
  const duplicates = candidates.filter((item) => item.duplicate).length;
  const rejected = candidates.filter((item) => !item.ok).length;

  const pickFile = async () => {
    setError('');
    setBusy(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const picker = require('expo-document-picker') as typeof import('expo-document-picker');
      const picked = await picker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/csv'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      const asset = picked.assets[0];
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const fileSystem = require('expo-file-system') as typeof import('expo-file-system');
      const file = new fileSystem.File(asset.uri);
      const text = await file.text();
      const result = parseCsv(text);
      if (result.header.length === 0) {
        setError(t('csv.parseError'));
        setParsed(null);
        setMap(null);
        return;
      }
      setParsed(result);
      setMap(guessColumnMap(result.header));
      setFileName(asset.name ?? '');
      setImported(null);
    } catch {
      setError(t('csv.parseError'));
    } finally {
      setBusy(false);
    }
  };

  const patchMap = (key: keyof CsvColumnMap, value: number | null) =>
    setMap((current) => ({ ...(current ?? { date: 0, amount: 1 }), [key]: value }));

  const runImport = () => {
    const txs = candidatesToTxs(candidates);
    if (txs.length === 0) return;
    for (const tx of txs) addTx(tx);
    setImported(txs.length);
    setParsed(null);
    setMap(null);
  };

  return (
    <Screen>
      <BackBar title={t('csv.title')} onBack={() => router.back()} />
      <Text style={{color:theme.muted,fontSize:13,writingDirection:'ltr',textAlign:'center',fontVariant:['tabular-nums']}}>
        {imported !== null ? 4 : !parsed ? 1 : !map || !candidates.length ? 2 : 3} / 4
      </Text>

      <Text style={{ color: theme.muted, fontSize: 12, ...textStyle, lineHeight: 19 }}>
        {t('csv.hint')}
      </Text>

      <Card style={{ gap: 10 }}>
        <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
          <AppIcon name="file-spreadsheet" color={theme.primary} size={22} />
          <Text style={{ flex: 1, color: theme.text, fontWeight: '800', fontSize: 13, ...textStyle }} numberOfLines={1}>
            {db.settings.hideAmounts && fileName ? '••••' : fileName || t('csv.noFile')}
          </Text>
        </View>
        <Btn
          label={busy ? t('receipt.loading') : t('csv.pick')}
          variant="soft"
          icon="folder-open"
          onPress={pickFile}
          disabled={busy}
        />
        {error ? (
          <Text style={{ color: theme.expense, fontSize: 12, ...textStyle }}>{error}</Text>
        ) : null}
        {imported != null ? (
          <Text style={{ color: theme.income, fontSize: 12.5, fontWeight: '800', ...textStyle }}>
            {t('csv.imported', { n: imported })}
          </Text>
        ) : null}
      </Card>

      {parsed ? (
        <>
          <SectionTitle
            right={
              <Text style={{ color: theme.muted, fontSize: 11, ...textStyle }}>
                {`${parsed.header.length} · ${parsed.delimiter === '\t' ? 'TAB' : parsed.delimiter}`}
              </Text>
            }
          >
            {t('csv.mapping')}
          </SectionTitle>
          <Card style={{ gap: 10 }}>
            {FIELDS.map((field) => (
              <View key={field.key} style={{ gap: 5 }}>
                <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
                  {t(field.labelKey)}
                  {field.required ? ' *' : ''}
                </Text>
                <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 6 }}>
                  <Chip
                    label={t('csv.none')}
                    active={(map?.[field.key] ?? null) == null}
                    onPress={() => patchMap(field.key, null)}
                  />
                  {parsed.header.map((title, index) => (
                    <Chip
                      key={`${field.key}-${index}`}
                      label={title || `${index + 1}`}
                      active={map?.[field.key] === index}
                      onPress={() => patchMap(field.key, index)}
                    />
                  ))}
                </View>
              </View>
            ))}
          </Card>

          <SectionTitle
            right={
              <Text style={{ color: theme.muted, fontSize: 11, ...textStyle }}>
                {`${t('csv.rowsOk', { n: ready.length })} · ${t('csv.rowsDuplicate', { n: duplicates })} · ${t(
                  'csv.rowsRejected',
                  { n: rejected }
                )}`}
              </Text>
            }
          >
            {t('csv.preview')}
          </SectionTitle>

          {candidates.length === 0 ? (
            <Card>
              <Empty emoji="file-text" text={t('csv.noFile')} />
            </Card>
          ) : (
            <Card style={{ gap: 8 }}>
              {candidates.slice(0, 25).map((item) => {
                const tone = !item.ok ? theme.expense : item.duplicate ? theme.transfer : theme.income;
                const badge = !item.ok
                  ? t('csv.rejectedBadge')
                  : item.duplicate
                    ? t('csv.duplicateBadge')
                    : '';
                return (
                  <View key={`${item.row}-${item.fingerprint}`} style={{ gap: 2 }}>
                    <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                      <Text style={{ color: theme.muted, fontSize: 10.5, ...textStyle }}>
                        {t('csv.rowLabel', { n: item.row })}
                      </Text>
                      <Text style={{ flex: 1, color: theme.text, fontSize: 12.5, ...textStyle }} numberOfLines={1}>
                        {item.date ?? '—'}
                        {!db.settings.hideAmounts && item.note ? ` · ${item.note}` : ''}
                      </Text>
                      {item.ok && item.amountMinor != null && item.currency ? (
                        <Text
                          style={{
                            color: db.settings.hideAmounts ? theme.muted : item.kind === 'income' ? theme.income : theme.expense,
                            fontSize: 11.5,
                            fontWeight: '800',
                            ...textStyle,
                          }}
                        >
                          {!db.settings.hideAmounts && (item.kind === 'income' ? '+' : '-')}
                          {moneyText(item.amountMinor, item.currency, { hidden: db.settings.hideAmounts === true })}
                        </Text>
                      ) : null}
                      {badge ? (
                        <Text style={{ color: tone, fontSize: 11, fontWeight: '800', ...textStyle }}>{badge}</Text>
                      ) : null}
                    </View>
                    {!db.settings.hideAmounts && !item.ok && item.reason ? (
                      <Text style={{ color: theme.muted, fontSize: 10.5, ...textStyle }}>{item.reason}</Text>
                    ) : null}
                  </View>
                );
              })}
            </Card>
          )}

          {db.accounts.length === 0 ? (
            <Card style={{ backgroundColor: theme.expenseSoft, borderColor: theme.expense }}>
              <Text style={{ color: theme.expense, fontSize: 12.5, ...textStyle, fontWeight: '700' }}>
                {t('csv.noAccounts')}
              </Text>
            </Card>
          ) : (
            <Btn
              label={t('csv.importBtn', { n: ready.length })}
              onPress={runImport}
              disabled={ready.length === 0}
            />
          )}
        </>
      ) : null}
    </Screen>
  );
}
