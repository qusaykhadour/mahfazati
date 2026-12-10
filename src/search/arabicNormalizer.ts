/**
 * المُطبِّع العربي النقي للبحث — WS-D
 *
 * دوال نقية وحتمية (بلا حالة، بلا وقت، بلا عشوائية) تُستخدم **للفهرس والبحث فقط**:
 * لا يُعدَّل أي بيانات مخزّنة إطلاقاً — التطبيع يُحسب عند تعبئة الكاش/الفهرس
 * وعند كل استعلام قصير (المفتاح)، والبيانات الأصلية في SQLite تبقى كما هي.
 *
 * خطوات التطبيع (بالترتيب):
 *  ١) NFC لتوحيد الأشكال المركّبة.
 *  ٢) إزالة التشكيل U+064B–U+0652 + الألف الخنجرية/فوقية U+0670 + التطويل U+0640.
 *  ٣) توحيد الحروف: أ إ آ ٱ → ا ؛ ى → ي ؛ ة → ه ؛ ؤ → و ؛ ئ → ي.
 *  ٤) تحويل الأرقام العربية-الهندية U+0660–U+0669 والفارسية U+06F0–U+06F9 إلى ASCII.
 *  ٥) توحيد الفواصل (القرار الموثّق أدناه).
 *  ٦) lowercase للأحرف اللاتينية فقط (ASCII + Latin-1/Latin Extended؛
 *     العربية بلا حالة فلا تمسها القاعدة).
 *  ٧) طيّ المسافات: أي سلسلة \s (تشمل \u00A0) → مسافة واحدة، مع trim.
 *
 * قرار الفواصل العشرية (قاعدة واحدة موثّقة):
 *  - U+066B (٫ الفاصلة العشرية العربية) → '.' ASCII.
 *  - U+066C (٬ فاصل الآلاف العربي) → يُحذف (١٬٠٠٠ ⇒ 1000).
 *  - U+060C (، الفاصلة العربية للجمل) → ',' ASCII (فاصل جمل لا عشري،
 *    ويُبقي التوكنز منفصلة عند التقطيع).
 *  - ',' و'.'ASCII يبقىان كما هما.
 */

/** التشكيل الكامل + التطويل + الألف فوقية — تُحذف كلها */
const DIACRITICS_RE = /[\u064B-\u0652\u0670\u0640]/g;

/** خريطة توحيد الحروف العربية (مفاتيح/قيم حرف واحد) */
const CHAR_UNIFICATION: Readonly<Record<string, string>> = Object.freeze({
  '\u0623': '\u0627', // أ → ا
  '\u0625': '\u0627', // إ → ا
  '\u0622': '\u0627', // آ → ا
  '\u0671': '\u0627', // ٱ → ا
  '\u0649': '\u064A', // ى → ي
  '\u0629': '\u0647', // ة → ه
  '\u0624': '\u0648', // ؤ → و
  '\u0626': '\u064A', // ئ → ي
});

const CHAR_UNIFICATION_RE = /[أإآٱىةؤئ]/g;

/** فاصل العشر العربي ⇒ '.' ASCII */
const ARABIC_DECIMAL_RE = /\u066B/g;
/** فاصل الآلاف العربي ⇒ حذف */
const ARABIC_THOUSANDS_RE = /\u066C/g;
/** الفاصلة العربية للجمل ⇒ ',' ASCII */
const ARABIC_COMMA_RE = /\u060C/g;

/**
 * الأحرف الكبيرة اللاتينية: ASCII + كتلة Latin-1 Supplement + Latin Extended-A
 * (العربية وغيرها لا حالة لها فلا تتأثر — القاعدة «لاتينية فقط» محققة).
 */
const LATIN_UPPER_RE = /[A-Z\u00C0-\u00CF\u00D1-\u00D6\u00D8-\u00DE\u0100-\u017F]/g;

/** سلسلة المسافات (يشمل \u00A0 والتab والسطور الجديدة) */
const WHITESPACE_RUN_RE = /\s+/g;

/**
 * يحوّل رقماً عربياً-هندياً أو فارسياً إلى ASCII؛ يعيد الرقم نفسه إن لم يكن رقماً.
 * حتمية: دالة خالصة على charCode.
 */
export function toAsciiDigit(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660); // ٠١٢٣٤٥٦٧٨٩
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0); // ۰۱۲۳۴۵۶۷۸۹
  return ch;
}

/**
 * التطبيع الكامل الموحّد للبحث — نقية وحتمية.
 * نفس المدخل ⇒ نفس المخرج دائماً؛ لا ترمي أبداً (المدخل غير السلسلة ⇒ '').
 */
export function normalizeForSearch(text: string): string {
  if (typeof text !== 'string') return '';
  let out = text.normalize('NFC');
  out = out.replace(DIACRITICS_RE, '');
  out = out.replace(CHAR_UNIFICATION_RE, (ch) => CHAR_UNIFICATION[ch] ?? ch);
  // تحويل الأرقام في مرّ واحد (أرخص من استبدال لكل حرف)
  out = out.replace(/[٠-٩۰-۹]/g, toAsciiDigit);
  out = out
    .replace(ARABIC_DECIMAL_RE, '.')
    .replace(ARABIC_THOUSANDS_RE, '')
    .replace(ARABIC_COMMA_RE, ',');
  out = out.replace(LATIN_UPPER_RE, (ch) => ch.toLowerCase());
  out = out.replace(WHITESPACE_RUN_RE, ' ').trim();
  return out;
}

/**
 * يقسّم نصاً **مطبّعاً مسبقاً** إلى توكنز الفهرس:
 * سلاسل من أحرف/أرقام فقط؛ أي فاصل آخر (مسافة/ترقيم/رموز) حدّ بين التوكنز.
 * النطاقات: ASCII + الكتل العربية (أساسية/توسعية/عرض تقديمي) — وكل ما يخرج
 * من `normalizeForSearch` يقع ضمنها بحكم تحويل الأرقام واللاتينية.
 */
const TOKEN_SPLIT_RE = /[^0-9a-z\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g;

export function tokenizeNormalized(normalizedText: string): string[] {
  if (typeof normalizedText !== 'string') return [];
  return normalizedText.split(TOKEN_SPLIT_RE).filter((token) => token.length > 0);
}

/**
 * التقطيع المباشر: يطبّع ثم يقسّم. مناسب لاستعلامات البحث القصيرة.
 * (توكنز المخرجات مطبَّعة دائماً — أساس مطابقة الفهرس.)
 */
export function tokenize(text: string): string[] {
  return tokenizeNormalized(normalizeForSearch(text));
}

/**
 * يبني `searchBlob` لسجل واحد أو عدة حقول نصية — **يُستدعى مرة واحدة عند
 * تعبئة الكاش/الفهرس** (وليس لكل ضغطة مفتاح). الحقل الفارغ/غير السلسلة يُتجاهل.
 */
export function buildSearchBlob(...texts: Array<string | null | undefined>): string {
  const parts: string[] = [];
  for (const text of texts) {
    if (typeof text !== 'string') continue;
    const normalized = normalizeForSearch(text);
    if (normalized) parts.push(normalized);
  }
  return parts.join(' ');
}
