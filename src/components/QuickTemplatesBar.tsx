import { AppIcon, resolveAppIconName } from './AppIcon';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { useFocusEffect } from 'expo-router';
import { cardShadow, useAppLayout, useTheme } from './ui';
import { useStore } from '../lib/store';
import { requestConfirm } from '../lib/confirm-queue';
import { useI18n } from '../lib/i18n';
import { moneyText } from '../lib/money';
import { categoryById } from '../lib/selectors';
import { applyTemplate, deleteTemplate, listTemplates } from '../lib/templates';
import type { Template } from '../lib/templates';

/**
 * شريط القوالب السريعة للرئيسية: بطاقات أفقية مضغوطة، نقرة واحدة تسجّل الحركة
 * فوراً بتاريخ اليوم (ولقطة سعر الصرف من مسار `addTx` نفسه)، وضغطة مطوّلة تحذف القالب.
 *
 * يعتمد على محرّك `lib/templates` (مشفَّر لكل مساحة) — لا حفظ ولا قراءة مباشرة هنا.
 * الاحترامات: RTL (عناصر مرتّبة من اليمين في العربية) و`hideAmounts` (••••).
 * لا يرمي أبداً: أي فشل تحميل = قائمة فارغة وحالة "لا قوالب".
 */
export function QuickTemplatesBar() {
  const { db, addTx } = useStore();
  const { t, categoryName } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const hideAmounts = db.settings.hideAmounts === true;

  const [items, setItems] = useState<Template[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [flash, setFlash] = useState('');

  const reload = useCallback(async () => {
    // الدالة لا ترمي: ترجع [] عند أي فشل
    setItems(await listTemplates());
  }, []);

  // Refresh once on focus and on space changes. Ignore results from the previous space.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const accounts = db.accounts;
      void listTemplates().then(rows => {
        if (active) setItems(rows.filter(item => accounts.some(a => a.id === item.accountId)));
      });
      return () => { active = false; };
    }, [db.accounts])
  );

  // رسالة التأكيد تختفي وحدها — لا نُبقي حالة عالقة
  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => setFlash(''), 2500);
    return () => clearTimeout(timer);
  }, [flash]);

  // قوالب حسابها محذوف/مؤرشف لا يمكن تسجيلها — نخفيها بدل بطاقة ميتة
  const visible = items.filter((item) => db.accounts.some((account) => account.id === item.accountId));

  /**
   * 🔷 v4.0.0 / Phase 4A-3 — «قوالب سريعة» لا تُعرض إطلاقاً عندما تكون فارغة.
   * قبل هذا التغيير كانت الشاشة الرئيسية تعرض عنواناً + بطاقة فارغة «ما في قوالب»،
   * وهو عنصر يشغل مكاناً في أول شاشة بلا أي قيمة. الآن القسم يظهر فقط عند وجود
   * قالب قابل للاستعمال — والوضع الفارغ يبقى بلا أي أثر بصري.
   */
  if (visible.length === 0) return null;

  const record = async (template: Template) => {
    if (busyId) return;
    setBusyId(template.id);
    const created = await applyTemplate(template.id, addTx);
    setBusyId(null);
    if (created) setFlash(t('templates.recorded'));
  };

  const askDelete = (template: Template) => {
    void requestConfirm({
      title: t('templates.delete'),
      message: hideAmounts ? HIDDEN_AMOUNT : template.name,
      confirmLabel: t('templates.delete'),
      cancelLabel: t('tx.cancel'),
      danger: true,
      icon: 'trash2',
    }).then((ok) => {
      if (!ok) return;
      void (async () => {
        await deleteTemplate(template.id);
        await reload();
      })();
    });
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
        <AppIcon name="zap" color={theme.primary} size={20} />
        <Text style={{ color: theme.text, fontWeight: '600', fontSize: 17, flex: 1, ...textStyle }}>
          {t('templates.title')}
        </Text>
        {flash ? (
          <Text style={{ color: theme.income, fontSize: 11, fontWeight: '600', ...textStyle }}>
            {flash}
          </Text>
        ) : null}
      </View>

      <ScrollView keyboardShouldPersistTaps="handled"
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ ...rowStyle, gap: 8, paddingVertical: 2 }}
      >
        {visible.map((template) => {
            const category = template.categoryId ? categoryById(db, template.categoryId) : undefined;
            const amountText = hideAmounts
              ? moneyText(template.amountMinor, template.currency, { hidden: true })
              : moneyText(template.amountMinor, template.currency, { forceSign: template.kind === 'income' ? '+' : '-' });
            return (
              <Pressable
                key={template.id}
                onPress={() => {
                  void record(template);
                }}
                onLongPress={() => askDelete(template)}
                delayLongPress={450}
                accessibilityActions={[{name:'delete',label:t('templates.delete')}]}
                onAccessibilityAction={({ nativeEvent }) => {
                  if (nativeEvent.actionName === 'delete') askDelete(template);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${hideAmounts ? HIDDEN_AMOUNT : template.name} · ${t('templates.use')}`}
                style={({ pressed }) => [
                  {
                    width: 136,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: theme.border,
                    backgroundColor: theme.card,
                    paddingVertical: 10,
                    paddingHorizontal: 11,
                    gap: 3,
                    opacity: pressed || busyId === template.id ? 0.65 : 1,
                  },
                  cardShadow(theme),
                ]}
              >
                <AppIcon name={hideAmounts ? "zap" : resolveAppIconName(template.emoji)} color={theme.primary} size={20} />
                <Text
                  numberOfLines={1}
                  style={{ color: theme.text, fontWeight: '600', fontSize: 14, ...textStyle }}
                >
                  {hideAmounts ? HIDDEN_AMOUNT : template.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    color: hideAmounts ? theme.muted : template.kind === 'income' ? theme.income : theme.expense,
                    fontWeight: '600',
                    fontSize: 12,
                    ...textStyle,
                  }}
                >
                  {amountText}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: theme.muted, fontSize: 12, ...textStyle }}
                >
                  {hideAmounts ? t('templates.use') : category ? `${categoryName(category)}` : t('templates.use')}
                </Text>
              </Pressable>
            );
        })}
      </ScrollView>
    </View>
  );
}
