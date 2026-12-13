import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Card, cardShadow, useAppLayout, useTheme } from './ui';
import { useStore } from '../lib/store';
import { requestConfirm } from '../lib/confirm-queue';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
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

  useEffect(() => {
    void reload();
  }, [reload]);

  // تبديل المساحة يعيد تحميل قاعدة بيانات كاملة (مرجع accounts جديد) → نعيد قراءة قوالب المساحة
  useEffect(() => {
    void reload();
  }, [reload, db.accounts]);

  // إعادة القراءة عند العودة إلى الرئيسية (حُفظ قالب من شاشة أخرى مثلاً)
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  // رسالة التأكيد تختفي وحدها — لا نُبقي حالة عالقة
  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => setFlash(''), 2500);
    return () => clearTimeout(timer);
  }, [flash]);

  // قوالب حسابها محذوف/مؤرشف لا يمكن تسجيلها — نخفيها بدل بطاقة ميتة
  const visible = items.filter((item) => db.accounts.some((account) => account.id === item.accountId));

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
      message: template.name,
      confirmLabel: t('templates.delete'),
      cancelLabel: t('tx.cancel'),
      danger: true,
      icon: '🗑️',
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
        <Text style={{ color: theme.text, fontWeight: '900', fontSize: 13.5, flex: 1, ...textStyle }}>
          ⚡ {t('templates.title')}
        </Text>
        {flash ? (
          <Text style={{ color: theme.income, fontSize: 11, fontWeight: '800', ...textStyle }}>
            {flash}
          </Text>
        ) : null}
      </View>

      {visible.length === 0 ? (
        <Card style={{ paddingVertical: 12 }}>
          <Text style={{ color: theme.muted, fontSize: 12, ...textStyle }}>
            {t('templates.empty')}
          </Text>
        </Card>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ ...rowStyle, gap: 8, paddingVertical: 2 }}
        >
          {visible.map((template) => {
            const category = template.categoryId ? categoryById(db, template.categoryId) : undefined;
            const amountText = hideAmounts
              ? formatMoney(template.amountMinor, template.currency, { hidden: true })
              : `${template.kind === 'income' ? '+' : '-'}${formatMoney(template.amountMinor, template.currency)}`;
            return (
              <Pressable
                key={template.id}
                onPress={() => {
                  void record(template);
                }}
                onLongPress={() => askDelete(template)}
                delayLongPress={450}
                accessibilityRole="button"
                accessibilityLabel={`${template.name} · ${t('templates.use')}`}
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
                <Text style={{ fontSize: 17, ...textStyle }}>{template.emoji}</Text>
                <Text
                  numberOfLines={1}
                  style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, ...textStyle }}
                >
                  {template.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    color: template.kind === 'income' ? theme.income : theme.expense,
                    fontWeight: '800',
                    fontSize: 12,
                    ...textStyle,
                  }}
                >
                  {amountText}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: theme.muted, fontSize: 10, ...textStyle }}
                >
                  {category ? `${category.emoji} ${categoryName(category)}` : t('templates.use')}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
