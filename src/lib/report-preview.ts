// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 👁️ تحويل تقرير HTML إلى معاينة نصية منظّمة (v3.9.1).
 *
 * الغرض: `ReportPreviewModal` يعرض ما سيُشارك **قبل** فتح نافذة المشاركة النظامية.
 * لا نُصيّر HTML داخل التطبيق (لا `WebView` ولا تبعية جديدة) — نستخرج أسطراً نظيفة
 * من نفس الـHTML الذي يُكتب في PDF، فيرى المستخدم العناوين والأرقام كما ستظهر.
 *
 * الدوال نقية تماماً وقابلة للاختبار بلا React:
 *  - `stripHtml`: تنظيف الوسوم والأنماط وكيانات HTML.
 *  - `maskAmountsInText`: يستبدل قيمة رقمية كاملة بقناع ثابت.
 *  - `htmlToPreviewLines`: قائمة أسطر غير فارغة بسقف أعلى.
 */
import type { Locale } from './i18n';
import { HIDDEN_AMOUNT } from './privacy';

/** سقف أسطر المعاينة — تقرير ضخم لا يُغرق النافذة ولا الذاكرة */
export const MAX_PREVIEW_LINES = 240;

const ENTITIES: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&middot;': '·',
  '&mdash;': '—',
  '&ndash;': '–',
};

/** يزيل كيانات HTML الشائعة (يكفي ما يولّده `export.ts` وهي بضعة رموز) */
export function decodeEntities(text: string): string {
  return text.replace(/&[a-zA-Z#0-9]+;/g, (entity) => ENTITIES[entity] ?? ' ');
}

/**
 * HTML → نص عادي: تُحذف `style`/`script` أولاً، ثم الوسوم تُستبدل بفاصل أسطر
 * (كل `</p>`, `</div>`, `</tr>`, `<br>` سطر جديد)، ثم تُضغط الفراغات.
 */
export function stripHtml(html: string): string {
  if (typeof html !== 'string' || !html) return '';
  return decodeEntities(
    html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<head[\s\S]*?<\/head>/gi, ' ')
      .replace(/<\/(?:p|div|tr|h[1-6]|li|table|section)>/gi, '\n')
      .replace(/<(?:br|hr)\s*\/?>/gi, '\n')
      .replace(/<\/t[dh]>/gi, ' · ')
      .replace(/<[^>]+>/g, ' ')
  );
}

const digit = '[0-9٠-٩۰-۹]';
const grouping = "[,.٬ '\u00a0\u202f’]";
const decimal = '[.,٫]';
const symbol = '[$€¥₺]';
const space = '[ \u00a0\u202f]';
const integer = `(?:${digit}{1,3}(?:${grouping}${digit}{3})+(?!${digit})|${digit}+)`;
const numericToken = new RegExp(
  `[-+−]?(?:${symbol}${space}*)?(?:${integer}(?:${decimal}${digit}+)?|${decimal}${digit}+)(?:${space}*${symbol})?`, 'gu',
);

/** Consume the whole signed number, including decimal/group separators, before formatting. */
export function maskAmountsInText(text: string): string {
  return text.replace(numericToken, HIDDEN_AMOUNT);
}

/**
 * أسطر المعاينة: إخراج النص من HTML وتقنيعه قبل تنسيق الفراغات.
 */
export function htmlToPreviewLines(
  html: string,
  opts?: { hideAmounts?: boolean; maxLines?: number }
): string[] {
  const limit = Math.max(1, Math.min(opts?.maxLines ?? MAX_PREVIEW_LINES, 1000));
  const plain = stripHtml(html);
  const text = opts?.hideAmounts ? maskAmountsInText(plain) : plain;
  const lines = text
    .split(/\n+/)
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((line) => line.length > 0);
  return lines.slice(0, limit);
}

/** ترويسة المعاينة: عنوان التقرير الحالي (شهر/كشف) بلغة الواجهة */
export function reportPreviewTitle(
  kind: 'monthly' | 'receipt' | 'debts' | 'selected',
  locale: Locale,
  details?: string
): string {
  const titles: Record<typeof kind, { ar: string; en: string }> = {
    monthly: { ar: 'كشف حساب الشهر', en: 'Monthly statement' },
    receipt: { ar: 'سند الحركة', en: 'Transaction receipt' },
    debts: { ar: 'كشف الديون', en: 'Debts statement' },
    selected: { ar: 'الحركات المحددة', en: 'Selected movements' },
  };
  const base = titles[kind][locale === 'en' ? 'en' : 'ar'];
  return details ? `${base} · ${details}` : base;
}

/* ---------- 🔁 v3.9.2: معاينة النص الخام (CSV) كما هي معاينة HTML ---------- */

/**
 * نص خام (CSV) → أسطر معاينة منظّمة.
 *
 * الغرض: كل مسارات التصدير تمرّ بـ`ReportPreviewModal`، ومنها CSV الذي لا HTML له.
 * القواعد:
 *  - كل سطر مصدر = سطر معاينة. تبقى فواصل CSV خارج الحقول، بينما يُقنّع
 *    المبلغ داخل الحقل المقتبس كاملاً حتى إن احتوى فاصلة تجميع.
 *  - الأسطر الفارغة تُسقط (ملف CSV كثيراً ما ينتهي بسطر فارغ).
 *  - سقف أعلى `maxLines` يحمي الذاكرة والتمرير (افتراضياً `MAX_PREVIEW_LINES`).
 *  - `hideAmounts` يستعمل القناع نفسه كما في مسار HTML.
 */
export function textToPreviewLines(
  text: string,
  opts?: { hideAmounts?: boolean; maxLines?: number }
): string[] {
  const limit = Math.max(1, Math.min(opts?.maxLines ?? MAX_PREVIEW_LINES, 1000));
  const raw = typeof text === 'string' ? text : '';
  const lines = raw
    .split(/\r?\n/)
    .map((line) => opts?.hideAmounts
      ? line.replace(/"(?:[^"]|"")*"|[^",]+/g, maskAmountsInText)
      : line)
    .map((line) => line.replace(/\t/g, ' · ').replace(/ {2,}/g, ' ').trim())
    .filter((line) => line.length > 0)
    .slice(0, limit);
  return lines;
}
