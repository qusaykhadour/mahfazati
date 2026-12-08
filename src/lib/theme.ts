// src/lib/theme.ts
// ============================================================
// واجهة الثيم التي تقرأها الشاشات والمخزن (useStore().theme).
// المصدر البصري هو src/theme/design-tokens.ts — هذا الملف يعيد تركيب
// نفس القيم في الحقول التي تتوقّعها الشاشات، ولا يبتكر ألواناً جديدة.
//
// قواعد:
// - أسماء حقول `Theme` ثابتة تماماً (المخزن والشاشات تقرأها).
// - إشارة `themeOf()` لا تتغيّر.
// - الوضع الداكن (dark) هو الأساس: Royal Emerald Banking.
// - الوضع الفاتح (light) بقي كما هو تقريباً، وضُبطت فقط قيم كانت ترسب AA.
// ============================================================

import { colors, palette } from '../theme/design-tokens';

export interface Theme {
  name: 'light' | 'dark';
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  gradient: readonly [string, string];
  income: string;
  expense: string;
  transfer: string;
  danger: string;
  incomeSoft: string;
  expenseSoft: string;
  shadow: string;
  /** luxury banking accents */
  gold: string;
  goldSoft: string;
  onHeader: string;
  headerCard: string;
  headerCardAlt: string;
  onHeaderMuted: string;
}

/**
 * الوضع الفاتح: ورقي دافئ، أُبقي كما هو.
 * القيم التي عُدّلت ولماذا (نسب التباين على bg #F7F4EE / card #FFFFFF / cardAlt #F1EDE3):
 *   gold      #B08A2E -> #856419  (كان 2.93 / 3.22 / 2.75 = رسوب كامل كنص ذهبي)
 *                                  الآن 4.99 / 5.48 / 4.68
 *   goldSoft  #F3E9CF -> #FAF4E4  (حتى يبقى نص `gold` فوق وسادة ذهبية 4.99:1)
 *   income    #128A52 -> #0F7A49  (كان 4.00 / 4.39 / 3.76 = تحت 4.5 على السطحين)
 *                                  الآن 4.90 / 5.38 / 4.61
 *   transfer  #8A6D1F -> #80601A  (كان 4.46 / 4.90 / 4.19 — حدّي أو راسب على cardAlt)
 *                                  الآن 5.31 / 5.82 / 4.98
 */
const light: Theme = {
  name: 'light',
  bg: '#F7F4EE',
  card: '#FFFFFF',
  cardAlt: '#F1EDE3',
  text: '#17130B',
  muted: '#6E6553',
  border: '#E7E0D2',
  primary: '#0F766E',
  primarySoft: '#DCEFEA',
  onPrimary: '#FFFFFF',
  gradient: ['#0B5F57', '#12806F'],
  income: '#0F7A49',
  expense: '#C22E2E',
  transfer: '#80601A',
  danger: '#B42318',
  incomeSoft: '#E3F7EC',
  expenseSoft: '#FBE7E7',
  shadow: 'rgba(60, 50, 20, 0.10)',
  gold: '#856419',
  goldSoft: '#FAF4E4',
  onHeader: '#FFFFFF',
  headerCard: 'rgba(255,255,255,0.10)',
  headerCardAlt: 'rgba(255,255,255,0.07)',
  onHeaderMuted: 'rgba(255,255,255,0.85)',
};

/**
 * الوضع الداكن: Royal Emerald Banking، مبنيّ حرفياً من Design Tokens.
 * نِسَب التباين (bg #0B1914 / card #0E211A / cardAlt #11261E):
 *   text 16.78/15.60/14.79 — muted 7.72/7.18/6.81 — gold(#D4AF37) 8.58/7.98/7.57
 *   gold(#F5D061 كما primary) 12.10/11.25/10.67 — onPrimary(#07120E) على primary 12.78
 *   income 9.39/8.73/8.28 — expense 6.85/6.37/6.03 — transfer(#E3C456) 10.66/9.92/9.40
 *   onHeader #F5F7F6 على تدرّج الترويسة (#152E25) 13.47
 */
const dark: Theme = {
  name: 'dark',
  bg: colors.bg,
  card: colors.card,
  cardAlt: colors.cardAlt,
  text: colors.text,
  muted: colors.muted,
  border: colors.border,
  // الذهب هو `primary` في الداكن: نصه دائماً onPrimary (زمردي عميق) لا الأبيض
  primary: colors.gold,
  primarySoft: colors.goldSoft,
  onPrimary: colors.onPrimary,
  // تدرّج الترويسة يبقى نقطتين لأن نوع `Theme.gradient` زوج ثابت
  gradient: [palette.emerald[750], palette.emerald[900]] as const,
  income: colors.income,
  expense: colors.expense,
  transfer: palette.gold[400],
  danger: colors.danger,
  incomeSoft: colors.incomeSurface,
  expenseSoft: colors.expenseSurface,
  shadow: colors.shadow,
  gold: colors.goldAccent,
  goldSoft: colors.goldSoft,
  onHeader: colors.onHeader,
  headerCard: colors.headerCard,
  headerCardAlt: colors.headerCardAlt,
  onHeaderMuted: colors.onHeaderMuted,
};

export const themes = { light, dark };

export function themeOf(name: 'light' | 'dark'): Theme {
  return name === 'dark' ? dark : light;
}
