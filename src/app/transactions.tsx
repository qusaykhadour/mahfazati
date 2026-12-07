import React, { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useDir } from '../components/rtl';
import { BackBar, Btn, Card, Chip, Divider, Empty, Field, Screen, useTheme } from '../components/ui';
import { CURRENCIES, CURRENCY_ORDER, formatMoney } from '../lib/money';
import { accountName, categoryById, groupByDay } from '../lib/selectors';
import { MAX_MULTI_TX, multiTxHtml } from '../lib/export';
import { sharePdf } from '../lib/share';
import { confirmPdfReveal } from '../lib/pdf-guard';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { EMPTY_FILTER, activeFilterCount, filterTxs, type TxFilter, type TxKindFilter } from '../lib/tx-filter';
import type { Currency, Tx } from '../lib/types';

/**
 * شاشة المعاملات الكاملة: بحث نصي فوري + مرشِّحات (الحساب، التصنيف، العملة، النوع، نطاق التاريخ).
 * كل التصفية في الذاكرة على بيانات محلية مشفّرة — بلا أي شبكة.
 */
function TxRow({
  tx,
  onPress,
  onLongPress,
  selectMode = false,
  selected = false,
}: {
  tx: Tx;
  onPress: () => void;
  onLongPress?: () => void;
  selectMode?: boolean;
  selected?: boolean;
}) {
  const theme = useTheme();
  const { align, row: dirRow } = useDir();
  const { t } = useI18n();
  const db = useStore().db;
  const hidden = db.settings.hideAmounts === true;
  const category = tx.kind === 'transfer' ? undefined : categoryById(db, tx.categoryId);
  const title =
    tx.kind === 'transfer'
      ? t('home.kind.transfer')
      : category?.name ?? (tx.kind === 'income' ? t('home.kind.income') : t('home.kind.expense'));
  const emoji = tx.kind === 'transfer' ? '🔁' : category?.emoji ?? '📦';
  const accent = tx.kind === 'income' ? theme.income : tx.kind === 'expense' ? theme.expense : theme.transfer;
  const soft =
    tx.kind === 'income' ? theme.incomeSoft : tx.kind === 'expense' ? theme.expenseSoft : theme.primarySoft;
  const sign = tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : '';
  const subtitle =
    tx.kind === 'transfer'
      ? `${accountName(db, tx.accountId)} ← ${accountName(db, tx.toAccountId)}`
      : accountName(db, tx.accountId);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        flexDirection: dirRow,
        alignItems: 'center',
        gap: 11,
        paddingVertical: 9,
        opacity: pressed ? 0.65 : 1,
        backgroundColor: selectMode && selected ? theme.primarySoft : 'transparent',
        borderRadius: 10,
      })}
    >
      {selectMode ? <Text style={{ fontSize: 15 }}>{selected ? '✅' : '⬜'}</Text> : null}
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 13,
          backgroundColor: soft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 17 }}>{emoji}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14, textAlign: align }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: align }} numberOfLines={1}>
          {subtitle}
          {tx.note ? ` · ${tx.note}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={{ color: accent, fontWeight: '900', fontSize: 14 }}>
          {sign}
          {formatMoney(tx.amount, tx.currency, { hidden })}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 10 }}>{tx.date.slice(0, 10)}</Text>
      </View>
    </Pressable>
  );
}

export default function TransactionsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { align, row } = useDir();
  const { t, categoryName, locale, currencyLabel } = useI18n();
  const { db } = useStore();

  const [filter, setFilter] = useState<TxFilter>(EMPTY_FILTER);
  const [showFilters, setShowFilters] = useState(false);

  // التحديد المتعدد لتصدير PDF مجمّع — بسقف MAX_MULTI_TX حركة
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const ctx = useMemo(() => ({ accounts: db.accounts, categories: db.categories }), [db.accounts, db.categories]);
  const results = useMemo(() => filterTxs(db.txs, filter, ctx), [db.txs, filter, ctx]);
  const groups = useMemo(() => groupByDay(results, locale), [results, locale]);
  const active = activeFilterCount(filter);

  const patch = (next: Partial<TxFilter>) => setFilter((current) => ({ ...current, ...next }));

  const enterSelect = (id: string) => {
    setSelectMode(true);
    setSelected([id]);
  };

  const toggleSelect = (id: string) => {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_MULTI_TX) return current;
      return [...current, id];
    });
  };

  const selectAllVisible = () => {
    setSelected(results.slice(0, MAX_MULTI_TX).map((tx) => tx.id));
  };

  /** تصدير الحركات المحددة في ملف PDF واحد — عبر sharePdf (مجمد + مجلد محفظتي + تنظيف الكاش) */
  const exportSelected = () => {
    const chosen = results.filter((tx) => selected.includes(tx.id)).slice(0, MAX_MULTI_TX);
    if (chosen.length === 0) {
      Alert.alert(t('pdf.empty'));
      return;
    }
    // حارس الخصوصية: لا أرقام في PDF بلا تأكيد صريح عند تفعيل وضع الإخفاء
    confirmPdfReveal(db.settings.hideAmounts === true, t, () => {
      void (async () => {
        try {
          const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
          const profileName = profiles.find((profile) => profile.id === activeId)?.name;
          const { html } = multiTxHtml(db, chosen, {
            locale,
            profileName,
            reveal: true,
            title: t('pdf.multiTitle'),
          });
          const stamp = new Date().toISOString().slice(0, 10);
          await sharePdf(html, `mahfazati-selected-${stamp}.pdf`);
          setSelected([]);
          setSelectMode(false);
        } catch {
          Alert.alert(t('pdf.failed'));
        }
      })();
    });
  };
  const kindOptions: { value: TxKindFilter | 'all'; label: string; emoji?: string }[] = [
    { value: 'all', label: t('txList.kindAll') },
    { value: 'expense', label: t('tx.kindExpense'), emoji: '➖' },
    { value: 'income', label: t('tx.kindIncome'), emoji: '➕' },
    { value: 'transfer', label: t('tx.kindTransfer'), emoji: '🔁' },
  ];

  return (
    <Screen>
      <BackBar title={t('txList.title')} onBack={() => router.back()} />

      <Field
        value={filter.text ?? ''}
        onChangeText={(text) => patch({ text })}
        placeholder={t('txList.searchPh')}
        autoCorrect={false}
        returnKeyType="search"
      />

      <View style={{ flexDirection: row, gap: 8, flexWrap: 'wrap' }}>
        {kindOptions.map((option) => {
          const isAll = option.value === 'all';
          const selected = isAll ? !filter.kind : filter.kind === option.value;
          return (
            <Chip
              key={option.value}
              label={`${option.emoji ? `${option.emoji} ` : ''}${option.label}`}
              active={selected}
              onPress={() => patch({ kind: option.value === 'all' ? null : option.value })}
            />
          );
        })}
      </View>

      <Pressable onPress={() => setShowFilters((value) => !value)}>
        <Card style={{ paddingVertical: 12 }}>
          <View style={{ flexDirection: row, alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 16 }}>🎛️</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: align }}>
                {t('txList.filters')}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: align }}>
                {active > 0 ? t('txList.activeFilters', { n: `${active}` }) : t('txList.clear')}
              </Text>
            </View>
            <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 15 }}>
              {showFilters ? '⌃' : '⌄'}
            </Text>
          </View>
        </Card>
      </Pressable>

      {showFilters ? (
        <Card style={{ gap: 12 }}>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align }}>{t('tx.account')}</Text>
          <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 8 }}>
            <Chip
              label={t('txList.allAccounts')}
              active={!filter.accountId}
              onPress={() => patch({ accountId: null })}
            />
            {db.accounts.map((account) => (
              <Chip
                key={account.id}
                label={account.name}
                active={filter.accountId === account.id}
                onPress={() => patch({ accountId: account.id })}
              />
            ))}
          </View>

          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align }}>{t('tx.category')}</Text>
          <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 8 }}>
            <Chip
              label={t('txList.allCategories')}
              active={!filter.categoryId}
              onPress={() => patch({ categoryId: null })}
            />
            {db.categories.map((category) => (
              <Chip
                key={category.id}
                label={`${category.emoji} ${categoryName(category)}`}
                color={category.color}
                active={filter.categoryId === category.id}
                onPress={() => patch({ categoryId: category.id })}
              />
            ))}
          </View>

          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align }}>{t('accounts.form.currency')}</Text>
          <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 8 }}>
            <Chip
              label={t('txList.allCurrencies')}
              active={!filter.currency}
              onPress={() => patch({ currency: null })}
            />
            {CURRENCY_ORDER.map((code: Currency) => (
              <Chip
                key={code}
                label={`${CURRENCIES[code].flag} ${currencyLabel(code)}`}
                active={filter.currency === code}
                onPress={() => patch({ currency: code })}
              />
            ))}
          </View>

          <View style={{ flexDirection: row, gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field
                label={t('txList.dateFrom')}
                value={filter.from ?? ''}
                onChangeText={(text) => patch({ from: text.trim() || null })}
                placeholder="2026-01-01"
                autoCapitalize="none"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label={t('txList.dateTo')}
                value={filter.to ?? ''}
                onChangeText={(text) => patch({ to: text.trim() || null })}
                placeholder="2026-12-31"
                autoCapitalize="none"
              />
            </View>
          </View>

          <Pressable onPress={() => setFilter(EMPTY_FILTER)}>
            <Text style={{ color: theme.expense, fontSize: 12.5, fontWeight: '800', textAlign: 'center' }}>
              {t('txList.clear')}
            </Text>
          </Pressable>
        </Card>
      ) : null}

      <View style={{ flexDirection: row, alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
        <Text style={{ color: theme.muted, fontSize: 12, textAlign: align, flex: 1 }}>
          {t('txList.count', { n: `${results.length}` })}
        </Text>
        {!selectMode ? (
          <Text
            onPress={() => setSelectMode(true)}
            style={{ color: theme.primary, fontWeight: '800', fontSize: 12 }}
          >
            ☑️ {t('pdf.select')}
          </Text>
        ) : null}
      </View>

      {selectMode ? (
        <Card style={{ gap: 8 }}>
          <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: align }}>
            {t('pdf.selectedCount', { n: selected.length })}
          </Text>
          <View style={{ flexDirection: row, gap: 8 }}>
            <Btn label={t('pdf.selectAll')} variant="soft" style={{ flex: 1 }} onPress={selectAllVisible} />
            <Btn
              label={t('pdf.multi')}
              style={{ flex: 1 }}
              disabled={selected.length === 0}
              onPress={exportSelected}
            />
          </View>
          <Btn
            label={t('pdf.cancelSelect')}
            variant="ghost"
            onPress={() => {
              setSelectMode(false);
              setSelected([]);
            }}
          />
          <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: align }}>
            {t('pdf.maxNote', { n: MAX_MULTI_TX })}
          </Text>
        </Card>
      ) : null}

      {groups.length === 0 ? (
        <Card>
          <Empty emoji="🔍" text={t('txList.empty')} hint={t('txList.emptyHint')} />
        </Card>
      ) : (
        groups.map((group) => (
          <Card key={group.day} style={{ paddingVertical: 8, paddingHorizontal: 14 }}>
            <Text
              style={{
                color: theme.muted,
                fontSize: 11.5,
                fontWeight: '800',
                textAlign: align,
                paddingVertical: 4,
              }}
            >
              {group.label}
            </Text>
            {group.txs.map((tx, index) => (
              <View key={tx.id}>
                {index > 0 ? <Divider /> : null}
                <TxRow
                  tx={tx}
                  selectMode={selectMode}
                  selected={selected.includes(tx.id)}
                  onLongPress={() => enterSelect(tx.id)}
                  onPress={() => {
                    if (selectMode) toggleSelect(tx.id);
                    else router.push({ pathname: '/tx-edit', params: { id: tx.id } });
                  }}
                />
              </View>
            ))}
          </Card>
        ))
      )}
    </Screen>
  );
}
