import { JadeCard } from './JadeMotion';
import { AppIcon } from './AppIcon';
// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 💰 بطاقة «إجمالي الثروة» (Net Worth) — v4.0.0 / Phase 4A-3.
 *
 * كانت كتلةً داخل بطاقة الرصيد الملكية، فكانت الرئيسية تعرض رقمين ثقيلين فوق
 * بعضهما في أول شاشة. الآن صارت بطاقة مستقلة **داخل قسم قابل للطيّ مغلق
 * افتراضياً** في الرئيسية: الصفّ العلوي يبقى مركّزاً على رصيد المساحة الحالية
 * وحده، والثروة الإجمالية تظهر عند الطلب.
 *
 * القيم كلها بالعملة الأساس (`primaryCurrency`)، والمال أعداد صحيحة بأصغر وحدة،
 * والتحويل يتم مرة واحدة عبر `fromSypMinor` كما كان. `hideAmounts` يحجب كل رقم
 * (••••) بلا أي تسريب إلى شجرة الوصول، والاتجاه من `useAppLayout` وحده.
 */
import React from 'react';
import { View } from 'react-native';
import { Text } from './AppText';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { Divider, MoneyText, useAppLayout, useTheme } from './ui';
import { fromSypMinor } from '../lib/money';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { loadUserWealth, type UserWealthSummary } from '../lib/user-wealth';


export function NetWorthCard() {
  const { db, profileCount } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const hidden = db.settings.hideAmounts === true;
  const primaryCurrency = db.settings.baseCurrency;

  /** ملخّص ثروة المستخدم عبر كل مساحاته + صافي ديونه — يُعاد عند أي تغيير */
  const [summary, setSummary] = React.useState<UserWealthSummary | null>(null);
  React.useEffect(() => {
    let alive = true;
    void loadUserWealth()
      .then((next) => {
        if (alive) setSummary(next);
      })
      .catch(() => {
        // قراءة فاشلة: تبقى البطاقة بلا صفوف ولا تسقط الشاشة
      });
    return () => {
      alive = false;
    };
  }, [db, profileCount]);

  const totalMinor = summary?.totalSyp == null ? null : fromSypMinor(summary.totalSyp, primaryCurrency, db.settings);
  const debtsMinor = summary?.debtsNetSyp == null ? null : fromSypMinor(summary.debtsNetSyp, primaryCurrency, db.settings);
  const unavailable = hidden ? HIDDEN_AMOUNT : summary ? t('rates.totalUnavailable') : '—';

  return (
    <JadeCard mode={theme.name} style={{ gap: 10 }}>
      <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
        <AppIcon name="landmark" color={theme.primary} size={20} />
        <Text
          style={{ flex: 1, color: theme.text, fontWeight: '900', fontSize: 14, textAlign: alignText, writingDirection: writingDir }}
        >
          {t('home.wealth.title')}
        </Text>

      </View>

      {/*
        🔷 Phase 4B-8 — «إجمالي الثروة» عبر `<MoneyText>` لا عبر نصّ `moneyText`
        داخل فقرة عربية. السبب: تكرار الرمز/انعكاسه («ل.س 0») في Chrome حين
        يجمع `<Text>` واحد رقمٌ عربي ورمزُ عملة. `MoneyText` يضع الرقم والرمز في
        كتلتين فيرسم Flexbox الترتيب الصحيح دائماً، وعند الإخفاء يُرسم القناع وحده.
      */}
      {hidden || totalMinor === null ? <Text style={[textStyle, { color: theme.text }]}>{unavailable}</Text> : <MoneyText
        amount={totalMinor}
        animate
        currency={primaryCurrency}
        hidden={hidden}
        color={theme.text}
        fitNumber
        textStyle={{ fontWeight: '900', fontSize: 22 }}
      />}

      <Divider />

      <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
        {t('home.wealth.userTotal')}
      </Text>
      {/* «صافي الديون»: تسميةٌ في `<Text>` ومبلغٌ في `MoneyText` — لا نصّ مختلط */}
      <View style={[rowStyle, { alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }]}>
        <Text
          style={{
            color: theme.text,
            fontWeight: '800',
            fontSize: 13.5,
            textAlign: alignText,
            writingDirection: writingDir,
          }}
        >
          {`${t('home.wealth.debtsNet')}:`}
        </Text>
        {hidden || debtsMinor === null ? <Text style={[textStyle, { color: theme.text }]}>{unavailable}</Text> : <MoneyText
          amount={debtsMinor}
          currency={primaryCurrency}
          hidden={hidden}
          forceSign={(summary?.debtsNetSyp ?? 0) > 0 ? '+' : undefined}
          color={theme.text}
          textStyle={{ fontWeight: '800', fontSize: 13.5 }}
        />}
      </View>
      <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection: writingDir }}>
        {t('home.wealth.debtsOnce')}
      </Text>
    </JadeCard>
  );
}

export default NetWorthCard;
