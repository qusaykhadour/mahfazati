// ============================================================================
// إضافة إعدادات (Config Plugin) إجبارية لتطبيق «محفظتي» المالي:
// نمنع لقطات الشاشة وتسجيل الشاشة عبر تفعيل FLAG_SECURE على نافذة النشاط
// الرئيسي، حتى لا تتسرّب الأرصدة والبيانات المالية إلى معرض الصور، أو إلى
// تسجيلات الشاشة، أو إلى صورة التطبيق في قائمة «التطبيقات الأخيرة».
//
// تعمل هذه الإضافة تلقائياً عند `npx expo prebuild` فتحقن السطر في
// MainActivity.kt أو MainActivity.java المولّدين — لأن مجلد android/ مُولّد
// (CNG) ويُعاد إنشاؤه في كل بناء، فأي تعديل يدوي عليه يضيع.
//
// ملاحظات تقنية:
// - نستخدم الاسم الكامل android.view.WindowManager.LayoutParams.FLAG_SECURE
//   فلا حاجة لإضافة import.
// - الحقن في بداية onCreate وبعد super.onCreate(savedInstanceState) إن وُجد،
//   أي قبل رسم أي محتوى.
// - العملية آمنة للتكرار (idempotent): إن وُجد العلامة أو FLAG_SECURE لا نضيف شيئاً.
// - السطر محاط بشرط `if (!BuildConfig.ALLOW_SCREENSHOTS)`: القيمة تُحقن في
//   `android/app/build.gradle` وتُقرأ من متغيّر البيئة MAHFAZATI_ALLOW_SCREENSHOTS
//   وقت تشغيل Gradle. الافتراضي `false` (الحماية مفعّلة دائماً)، ولا تكون `true`
//   إلا في خطوة بناء APK الاختباري على CI — فتسمح بلقطات شاشة نظيفة لنسخة
//   الاختبار، بينما تبقى حزمة المتجر (AAB) والـAPK المرفق بصفحة Releases محميين.
// - `BuildConfig` مولّد في نفس حزمة النشاط الرئيسي، فلا حاجة إلى import.
// - إن كان الملف قد حُقن سابقاً بصيغة قديمة (بلا شرط، أو بشرط BuildConfig.DEBUG)
//   نُرقّي الحقن إلى الصيغة الحالية.
// ============================================================================

const { withMainActivity, withAppBuildGradle } = require('@expo/config-plugins');

// علامة تدل على أن الحقن تم — تُستخدم لكشف التكرار
const MARKER = '// mahfazati: flag_secure';

// السطر المحقون (Kotlin و Java كلاهما يقبل هذه الصيغة)
const FLAG_SECURE_LINE =
  'getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)';

// شرط الحماية: نمنع لقطات الشاشة إلا إذا كانت نسخة الاختبار قد بُنيت مع
// MAHFAZATI_ALLOW_SCREENSHOTS=true. أي نسخة أخرى (AAB / APK منشور) تبقى محمية.
const SCREENSHOT_GUARD = 'if (!BuildConfig.ALLOW_SCREENSHOTS) {';

// الشرط القديم (إصدارات سابقة من هذه الإضافة) — يُرقّى إلى SCREENSHOT_GUARD
const LEGACY_DEBUG_GUARD = 'if (!BuildConfig.DEBUG) {';

// حقن buildConfigField في android/app/build.gradle داخل defaultConfig (مصدر قيمة
// ALLOW_SCREENSHOTS لكل الأنواع — كي يُترجم MainActivity في debug و release معاً)
const GRADLE_MARKER = '// mahfazati: allow_screenshots';
const ALLOW_SCREENSHOTS_ENV = 'MAHFAZATI_ALLOW_SCREENSHOTS';

/**
 * يهرّب محارف regex الخاصة لاستخدام نص حرفي داخل تعبير نمطي.
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * يُرقّي حقناً قديماً (بلا شرط) إلى الحقن المشروط بـ BuildConfig.ALLOW_SCREENSHOTS.
 * ضروري لأن expo prebuild لا يعيد توليد MainActivity إذا كان مجلد android موجوداً،
 * فيبقى السطر القديم ويُعطّل حارس التكرار.
 * @param {string} contents محتوى الملف
 * @param {string} language 'kt' أو 'java'
 * @returns {string|null} المحتوى بعد الترقية، أو null إن لم يكن هناك حقن قديم
 */
function upgradeLegacyInjection(contents, language) {
  const markerRe = new RegExp(`^([ \\t]*)${escapeRegExp(MARKER)}[ \\t]*\\r?$`, 'm');
  const markerMatch = markerRe.exec(contents);
  if (!markerMatch) return null;

  const indent = markerMatch[1];
  const after = contents.slice(markerMatch.index + markerMatch[0].length);
  const callRe = new RegExp(
    `^\\r?\\n[ \\t]*${escapeRegExp(FLAG_SECURE_LINE)}[ \\t]*;?[ \\t]*\\r?$`,
    'm'
  );
  if (!callRe.test(after)) return null; // مُرقّى مسبقاً أو لا يوجد سطر مباشر

  const eol = contents.includes('\r\n') ? '\r\n' : '\n';
  const call = language === 'java' ? `${FLAG_SECURE_LINE};` : FLAG_SECURE_LINE;
  const block = [
    `${indent}${MARKER}`,
    `${indent}${SCREENSHOT_GUARD}`,
    `${indent}  ${call}`,
    `${indent}}`,
  ].join(eol);

  return contents.slice(0, markerMatch.index) + block + after.slice(callRe.exec(after)[0].length);
}

/**
 * يبحث عن أول قوس فتح في النص ويُرجع موضع قوس الإغلاق المطابق له، مع تجاهل
 * الأقواس الموجودة داخل النصوص والتعليقات حتى لا يختل العدّ.
 * @param {string} text
 * @param {number} openIndex موضع '{'
 * @returns {number} موضع '}' المطابق أو -1
 */
function findMatchingBrace(text, openIndex) {
  let depth = 0;
  let i = openIndex;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    // تعليق سطري
    if (ch === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    // تعليق كتلي
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) return -1;
      i = end + 2;
      continue;
    }
    // نص ثلاثي (Kotlin)
    if ((ch === '"' && text.startsWith('"""', i)) || (ch === "'" && text.startsWith("'''", i))) {
      const triple = text.slice(i, i + 3);
      const end = text.indexOf(triple, i + 3);
      if (end === -1) return -1;
      i = end + 3;
      continue;
    }
    // نص عادي أو حرف
    if (ch === '"' || ch === "'") {
      i += 1;
      while (i < text.length) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === ch) {
          i += 1;
          break;
        }
        if (text[i] === '\n') break; // نص غير مغلق — نتوقف عند نهاية السطر
        i += 1;
      }
      continue;
    }

    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

/**
 * يحقن سطر FLAG_SECURE داخل onCreate في محتوى MainActivity.
 * @param {string} contents محتوى الملف (Kotlin أو Java)
 * @returns {string} المحتوى بعد الحقن، أو نفس المحتوى إن لم نجد onCreate
 */
function injectFlagSecure(contents, language) {
  if (typeof contents !== 'string' || contents.length === 0) return contents;

  // ترقية أي حقن قديم غير مشروط إلى الصيغة المشروطة الحالية
  const upgraded = upgradeLegacyInjection(contents, language);
  if (upgraded !== null) return upgraded;

  // ترقية شرط قديم على BuildConfig.DEBUG إلى BuildConfig.ALLOW_SCREENSHOTS
  if (contents.includes(MARKER)) {
    if (contents.includes(LEGACY_DEBUG_GUARD)) {
      return contents.split(LEGACY_DEBUG_GUARD).join(SCREENSHOT_GUARD);
    }
    return contents;
  }

  // آمن للتكرار: FLAG_SECURE مفعّل أصلاً بلا علامتنا
  if (contents.includes('FLAG_SECURE')) return contents;

  // 1) نحدّد توقيع onCreate (يدعم Kotlin و Java)
  const signature = /onCreate\s*\(\s*(?:savedInstanceState\s*:\s*Bundle\??|Bundle\s+[A-Za-z_$][\w$]*)\s*\)/;
  const sigMatch = signature.exec(contents);
  if (!sigMatch) return contents;

  // لغة الملف: من الوسيط إن مُرِّرت، وإلا من شكل التوقيع (`: Bundle` = Kotlin)
  const isJava = language === 'java' || (language !== 'kt' && !sigMatch[0].includes(':'));
  // Java تحتاج فاصلة منقوطة في نهاية الجملة
  const flagLine = isJava ? `${FLAG_SECURE_LINE};` : FLAG_SECURE_LINE;
  // نحترم نوع نهاية السطر الموجود في الملف المولّد
  const eol = contents.includes('\r\n') ? '\r\n' : '\n';

  // 2) نجد قوس بداية جسم الدالة بعد التوقيع
  let cursor = sigMatch.index + sigMatch[0].length;
  // نتجاوز أي `: Unit` أو `throws ...` قبل القوس
  const braceRel = contents.slice(cursor).search(/[{}]/);
  if (braceRel === -1) return contents;
  const bodyOpen = cursor + braceRel;
  if (contents[bodyOpen] !== '{') return contents;

  const bodyClose = findMatchingBrace(contents, bodyOpen);
  if (bodyClose === -1) return contents;

  const body = contents.slice(bodyOpen + 1, bodyClose);

  // 3) نفضّل الإدراج بعد super.onCreate(savedInstanceState) مباشرة
  let insertAt = bodyOpen + 1; // الافتراضي: أول جملة في الدالة
  let baseIndent = null;

  // `[ \t]*;?` مقصودة: لا نسمح لـ `\s` بابتلاع نهاية السطر (كان يوقعنا خارج الدالة)
  const superMatch = /super\.onCreate\s*\([^)]*\)[ \t]*;?/.exec(body);
  if (superMatch) {
    const superStart = bodyOpen + 1 + superMatch.index;

    // إزاحة السطر الذي يحوي super.onCreate
    const lineStart = contents.lastIndexOf('\n', superStart) + 1;
    const indentMatch = /^[ \t]*/.exec(contents.slice(lineStart));
    baseIndent = indentMatch ? indentMatch[0] : '';

    // ننتقل إلى ما بعد الجملة ونهاية سطرها
    const after = superStart + superMatch[0].length;
    const nl = contents.indexOf('\n', after);
    insertAt = nl === -1 ? after : nl + 1;
  } else {
    // لا يوجد super.onCreate — ندرج كأول جملة داخل الدالة
    const firstLine = contents.indexOf('\n', bodyOpen);
    if (firstLine !== -1 && firstLine < bodyClose) {
      insertAt = firstLine + 1;
      const indentMatch = /^[ \t]*/.exec(contents.slice(firstLine + 1));
      baseIndent = indentMatch ? indentMatch[0] : '    ';
    } else {
      baseIndent = '    ';
      insertAt = bodyOpen + 1;
    }
  }

  if (baseIndent == null) baseIndent = '    ';

  const injected =
    `${baseIndent}${MARKER}${eol}` +
    `${baseIndent}${SCREENSHOT_GUARD}${eol}` +
    `${baseIndent}  ${flagLine}${eol}` +
    `${baseIndent}}${eol}`;

  return contents.slice(0, insertAt) + injected + contents.slice(insertAt);
}

/**
 * يحقن `buildConfigField "boolean", "ALLOW_SCREENSHOTS", ...` داخل defaultConfig
 * في android/app/build.gradle. القيمة تُقرأ من متغيّر البيئة وقت تشغيل Gradle،
 * فالافتراضي false (حماية كاملة) ولا تُفعّل إلا ببناء نسخة الاختبار.
 * موضعها defaultConfig لأنها تُطبَّق على كل الأنواع (debug و release)، فيُترجم
 * MainActivity في أي نسخة، بينما نسخ AAB و APK المنشور تبقى false دائماً.
 * آمن للتكرار: وجود GRADLE_MARKER يمنع الحقن مرة ثانية.
 * @param {string} contents محتوى android/app/build.gradle
 * @returns {string} المحتوى بعد الحقن، أو نفسه إن لم نجد defaultConfig
 */
function injectAllowScreenshotsField(contents) {
  if (typeof contents !== 'string' || contents.length === 0) return contents;
  if (contents.includes(GRADLE_MARKER)) return contents;

  const dcMatch = /\bdefaultConfig\s*\{/.exec(contents);
  if (!dcMatch) return contents;
  const dcOpen = dcMatch.index + dcMatch[0].length - 1;
  if (contents[dcOpen] !== '{' || findMatchingBrace(contents, dcOpen) === -1) return contents;

  const lineStart = contents.lastIndexOf('\n', dcMatch.index) + 1;
  const indentMatch = /^[ \t]*/.exec(contents.slice(lineStart));
  const indent = `${indentMatch ? indentMatch[0] : ''}    `;
  const eol = contents.includes('\r\n') ? '\r\n' : '\n';
  const lineEnd = contents.indexOf('\n', dcOpen);
  const insertAt = lineEnd === -1 ? dcOpen + 1 : lineEnd + 1;

  const block =
    [
      `${indent}${GRADLE_MARKER}`,
      `${indent}def mahfazatiAllowScreenshots = System.getenv("${ALLOW_SCREENSHOTS_ENV}") ?: "false"`,
      `${indent}buildConfigField "boolean", "ALLOW_SCREENSHOTS", mahfazatiAllowScreenshots`,
    ].join(eol) + eol;

  return contents.slice(0, insertAt) + block + contents.slice(insertAt);
}

/**
 * الإضافة نفسها: تسجّل موديفاير MainActivity (حقن FLAG_SECURE المشروط)
 * وموديفاير build.gradle (إعلان ALLOW_SCREENSHOTS) عند expo prebuild.
 * @param {object} config إعدادات Expo
 * @returns {object} الإعدادات بعد التعديل
 */
module.exports = function withFlagSecure(config) {
  const withActivity = withMainActivity(config, (cfg) => {
    const mod = cfg.modResults;
    if (!mod || typeof mod.contents !== 'string') return cfg;

    // نتجاهل أي ملف غير Kotlin/Java
    if (mod.language !== 'kt' && mod.language !== 'java') return cfg;

    const patched = injectFlagSecure(mod.contents, mod.language);
    if (patched !== mod.contents) {
      mod.contents = patched;
    }
    return cfg;
  });

  return withAppBuildGradle(withActivity, (cfg) => {
    const mod = cfg.modResults;
    if (!mod || typeof mod.contents !== 'string') return cfg;

    const patched = injectAllowScreenshotsField(mod.contents);
    if (patched !== mod.contents) {
      mod.contents = patched;
    }
    return cfg;
  });
};

// تُصدَّر للاختبار المحلي فقط (لا تؤثر على استدعاء Expo للإضافة)
module.exports.injectFlagSecure = injectFlagSecure;
module.exports.injectAllowScreenshotsField = injectAllowScreenshotsField;
