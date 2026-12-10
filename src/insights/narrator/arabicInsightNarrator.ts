/**
 * السارد العربي الحتمي للرؤى — WS-F
 *
 * قوالب عربية واضحة وموجزة (بلا جداول أرقام طويلة) تحوّل `Insight` إلى فقرة
 * مفهومة للمستخدم. الحتمية مضمونة: نفس المدخل ⇒ نفس النص بايت-بايت، ولا يوجد
 * أي وقت أو عشوائية داخل التوليد.
 *
 * الصدق في التقديم: الميزة تُقدَّم دائماً كـ **«تحليل إحصائي محلي»** يُنفَّذ على
 * الجهاز دون إنترنت — لا أي ادعاء أنه ذكاء اصطناعي سحابي أو تنبؤي.
 */

import { Insight } from '../../core/contracts';

/** وسم الشرف الثابت الذي يُعرض مع الميزة في الواجهة */
export const LOCAL_ANALYSIS_BADGE = 'تحليل إحصائي محلي — بدون إنترنت';

const HONESTY_FOOTER = 'حُسب هذا الاستنتاج بإحصاءات محلية على جهازك — تحليل إحصائي محلي بدون إنترنت.';

function severityPrefix(insight: Insight): string {
  switch (insight.severity) {
    case 'critical':
      return 'تنبيه حرج: ';
    case 'warning':
      return 'تنبيه: ';
    case 'info':
    default:
      return '';
  }
}

function windowLabel(insight: Insight): string {
  const w = insight.evidence[0]?.window;
  if (!w || !w.from || !w.to) return '';
  const from = new Date(Number(w.from)).toISOString().slice(0, 10);
  const to = new Date(Number(w.to)).toISOString().slice(0, 10);
  return ` (${from} – ${to})`;
}

/**
 * يروي الرؤيا نصاً عربياً حتمياً.
 * لا يقرأ أي حالة خارجية — كل شيء من الحقول المعطاة.
 */
export function narrate(insight: Insight): string {
  const prefix = severityPrefix(insight);
  const period = windowLabel(insight);
  let body: string;

  switch (insight.kind) {
    case 'savings':
      body = `${prefix}${insight.description}${period} معدل الادخار هذا الشهر إيجابي — استمر على وتيرتك.`;
      break;
    case 'spending':
      body = insight.title.includes('شاذ')
        ? `${prefix}رصدنا حركة إنفاق أكبر بكثير من معتاد فئتها${period} — راجعها إن لم تكن متوقعة.`
        : `${prefix}${insight.description}${period}`;
      break;
    case 'income':
      body = `${prefix}تغيّرات دخلك المسجلة${period} — قارنها بالشهر السابق لتقرر.`;
      break;
    case 'debt':
      body = `${prefix}${insight.description}${period} الفواتير المتكررة التزام شهرية معروفة — خطط لها مسبقاً.`;
      break;
    case 'fx':
      body = `${prefix}تذبذب سعر الصرف أثر على قيم المسجَّل${period} — الحسابات هنا تستخدم سعر كل حركة وقت حدوثها.`;
      break;
    case 'budget':
      body = insight.severity === 'info'
        ? `${prefix}تقدّمك ضمن سقف ميزانية «${insight.title.replace('ميزانية ', '')}»${period} — لا إجراء مطلوب.`
        : `${prefix}تجاوزت سقف ميزانية «${insight.title.replace('ميزانية ', '')}»${period} — عدّل الإنفاق أو ارفع السقف.`;
      break;
    case 'pattern':
      body = `${prefix}${insight.description}${period} بدت كالتزام دوري (فاتورة أو دفع متكرر) — ضعها في خطتك الشهرية.`;
      break;
    default:
      body = `${prefix}${insight.description}${period}`;
      break;
  }

  return `${body} ${HONESTY_FOOTER}`;
}