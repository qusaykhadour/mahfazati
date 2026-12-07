// ============================================================================
// إضافة إعدادات (Config Plugin) لتوافق «محفظتي» مع الأجهزة اللوحية ومتاجر
// التطبيقات: تُعلن عتاد الهاتف (بصمة، حساسات بيومترية، كاميرا، هاتف، تركيز
// تلقائي) **اختيارياً** داخل AndroidManifest.xml عبر `android:required="false"`.
//
// لماذا؟
// - عند إعلان أي `uses-feature` بـ `required="true"` (وهو الافتراضي عند إعلانه
//   بلا خاصية required) يستبعد Google Play كل جهاز لا يملك هذا العتاد من قائمة
//   الأجهزة المتوافقة. التطبيق لا يحتاج هذه القطع للعمل: الكاميرا محجوبة أصلاً
//   (منتقي النظام للصور)، والبصمة بديل اختياري إلى جانب رمز الدخول، والهاتف
//   غير مستخدم. فإعلانها اختيارياً يفتح التطبيق على الأجهزة اللوحية ويمنع
//   «جهازك غير متوافق» بلا سبب.
// - عدم إعلانها إطلاقاً خطر آخر: بعض الوحدات الأصلية تضيف `uses-feature`
//   تلقائياً بـ `required="true"` عند الدمج. إعلاننا الصريح بـ false يحسم الأمر.
//
// تعمل تلقائياً عند `npx expo prebuild`، وآمنة للتكرار (idempotent):
// - إن كان العنصر موجوداً بالاسم نفسه لا نضيف نسخة ثانية أبداً، بل نُصلح قيمته
//   إلى `android:required="false"` فقط.
// - العلامة `mahfazati: tablet_features` تُكتب كتعليق XML قبل وسم `<application`
//   عبر موديفاير الملف الخام (best-effort)، وتظهر في سجل prebuild. ملاحظة صدق:
//   أدوات Expo تقرأ المانيفست بـ xml2js وتُسقط تعليقات XML عند إعادة الكتابة،
//   لذلك **الضمانة الحقيقية للتكرار ليست التعليق** بل فحص اسم كل عنصر قبل
//   إضافته — التعليق أثر للقراءة البشرية حيث يبقى.
//
// 🔴 سياسة التخزين: هذه الإضافة لا تضيف أي `uses-permission` إطلاقاً. وتتحقق
// أيضاً من عدم وجود `android.permission.MANAGE_EXTERNAL_STORAGE` (الوصول
// الشامل لذاكرة الجهاز) — وهو مرفوض في المشروع لأنه يفتح مراجعة إضافية في
// Google Play؛ ولو ظهر من مكتبة ما يُفشل البناء بصوت عالٍ بدل المرور صامتاً.
// ============================================================================

const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  AndroidConfig,
} = require('@expo/config-plugins');

// علامة الحقن: تُستخدم في السجل وكعلامة تعليق في المانيفست حيث يبقى التعليق
const MARKER = 'mahfazati: tablet_features';

// تعليق XML يوضع قبل <application (حسب مكانه في المانيفست المولّد)
const MARKER_COMMENT = `<!-- ${MARKER} -->`;

// العتاد الذي نعلنه اختيارياً — لا قطعة منها شرط لتشغيل التطبيق
const OPTIONAL_FEATURES = [
  'android.hardware.fingerprint',
  'android.hardware.biometrics',
  'android.hardware.camera',
  'android.hardware.telephony',
  'android.hardware.camera.autofocus',
];

// صلاحية الوصول الشامل للملفات — ممنوعة في هذا المشروع نهائياً
const FORBIDDEN_PERMISSION = 'android.permission.MANAGE_EXTERNAL_STORAGE';

/**
 * يُرجع مصفوفة عناصر `uses-feature` في جذر المانيفست، وينشئها إن غابت.
 * xml2js يُرجع دائماً مصفوفة، لكن قد تُحقن إضافة أخرى عنصراً مفرداً — نتحمّل الحالتين.
 * @param {object} root عقدة manifest
 * @returns {Array<object>}
 */
function getUsesFeatureEntries(root) {
  const current = root['uses-feature'];
  if (Array.isArray(current)) return current;
  const entries = current ? [current] : [];
  root['uses-feature'] = entries;
  return entries;
}

/**
 * يقرأ اسم العنصر من بنية xml2js (`{ $: { 'android:name': ... } }`) بأمان.
 * @param {object} entry
 * @returns {string|null}
 */
function entryName(entry) {
  if (!entry || typeof entry !== 'object' || !entry.$) return null;
  const name = entry.$['android:name'];
  return typeof name === 'string' ? name : null;
}

/**
 * يطبّق إعلان العتاد الاختياري على كائن المانيفست (نفس بنية modResults).
 * دالة نقية بلا قرص — قابلة للاختبار وللتكرار.
 * @param {object} androidManifest
 * @returns {{ added: string[], normalized: string[] }}
 */
function applyTabletFeatures(androidManifest) {
  const added = [];
  const normalized = [];

  if (!androidManifest || typeof androidManifest !== 'object' || !androidManifest.manifest) {
    console.warn(`[${MARKER}] manifest is missing — skipped`);
    return { added, normalized };
  }

  // تأكيد أن المانيفست سليم وبنيته متوقعة قبل أي حقن (يرمي برسالة واضحة إن اختلّ)
  AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);

  const root = androidManifest.manifest;
  const entries = getUsesFeatureEntries(root);

  for (const name of OPTIONAL_FEATURES) {
    const existing = entries.find((entry) => entryName(entry) === name);
    if (!existing) {
      entries.push({ $: { 'android:name': name, 'android:required': 'false' } });
      added.push(name);
      continue;
    }
    // موجود بالفعل: لا نكرّره، فقط نضمن أنه اختياري
    if (existing.$['android:required'] !== 'false') {
      existing.$['android:required'] = 'false';
      normalized.push(name);
    }
  }

  return { added, normalized };
}

/**
 * يتحقق أن المانيفست لا يطلب الوصول الشامل للملفات. يتجاهل الإدخالات
 * المعلَّمة بـ `tools:node="remove"` لأنها إزالة لا طلب.
 * @param {object} androidManifest
 * @returns {boolean} true إن وُجدت الصلاحية الممنوعة فعلاً
 */
function hasForbiddenStoragePermission(androidManifest) {
  if (!androidManifest || typeof androidManifest !== 'object' || !androidManifest.manifest) {
    return false;
  }
  const root = androidManifest.manifest;
  const lists = [root['uses-permission'], root['uses-permission-sdk-23']];

  for (const list of lists) {
    const entries = Array.isArray(list) ? list : list ? [list] : [];
    for (const entry of entries) {
      if (entryName(entry) !== FORBIDDEN_PERMISSION) continue;
      // tools:node="remove" ⇒ الصلاحية محجوبة وقت الدمج، وليست مطلوبة
      if (entry.$['tools:node'] === 'remove') continue;
      return true;
    }
  }
  return false;
}

/**
 * يُفشل البناء برسالة صريحة عند وجود الصلاحية الممنوعة. الهدف: لا تمرّ
 * MANAGE_EXTERNAL_STORAGE إلى أي حزمة دون أن يراها إنسان.
 * @param {object} androidManifest
 */
function assertNoBroadStorage(androidManifest) {
  if (!hasForbiddenStoragePermission(androidManifest)) return;
  console.error(
    `[${MARKER}] ❌ forbidden permission: ${FORBIDDEN_PERMISSION}\n` +
      '  الوصول الشامل للملفات مرفوض في «محفظتي»: مجلد محفظتي يعمل عبر SAF بلا أي صلاحية،\n' +
      '  وهذه الصلاحية تفتح مراجعة إضافية في Google Play. أزل مصدرها من الإضافة/المكتبة المسؤولة.\n' +
      '  All-files access is forbidden: the Mahfazati folder uses SAF only. Remove the source.'
  );
  throw new Error(
    `[${MARKER}] ${FORBIDDEN_PERMISSION} must never be requested by com.mahfazati.app`
  );
}

/**
 * يكتب تعليق العلامة قبل <application في المانيفست الخام (best-effort).
 * آمن: أي فشل (ملف غير موجود، صلاحية قراءة) يُتجاهل بلا إفشال البناء،
 * ولا يُكتب التعليق مرتين.
 * @param {object} config
 * @returns {object}
 */
function injectMarkerComment(config) {
  const platformProjectRoot = config.modRequest && config.modRequest.platformProjectRoot;
  if (!platformProjectRoot) return config;

  const manifestPath = path.join(platformProjectRoot, 'app/src/main/AndroidManifest.xml');
  try {
    if (!fs.existsSync(manifestPath)) return config;
    const xml = fs.readFileSync(manifestPath, 'utf8');
    if (xml.includes(MARKER) || !xml.includes('<application')) return config;

    // التعليق يسبق وسم التطبيق — موضع صالح في أي مانيفست أندرويد
    const patched = xml.replace('<application', `${MARKER_COMMENT}\n  <application`);
    if (patched === xml) return config;

    fs.writeFileSync(manifestPath, patched, 'utf8');
    console.log(`[${MARKER}] marker comment injected`);
  } catch (error) {
    // لا نُفشل البناء: المانيفست سيُعاد كتابته عبر xml2js وقد يُسقط التعليق أصلاً
    console.warn(`[${MARKER}] marker comment skipped: ${error && error.message}`);
  }
  return config;
}

/**
 * الإضافة نفسها: تسجّل موديفاير المانيفست (إعلان العتاد الاختياري + حارس
 * الصلاحية الممنوعة) ثم أثر العلامة في الملف الخام.
 * @param {object} config إعدادات Expo
 * @returns {object} الإعدادات بعد التعديل
 */
module.exports = function withTabletFeatures(config) {
  const withManifest = withAndroidManifest(config, (cfg) => {
    const mod = cfg.modResults;
    if (!mod || typeof mod !== 'object') return cfg;

    // 1) الحارس أولاً: لا نُعدّل شيئاً قبل التأكد من غياب الصلاحية الممنوعة
    assertNoBroadStorage(mod);

    // 2) إعلان العتاد اختيارياً (بلا تكرار)
    const { added, normalized } = applyTabletFeatures(mod);
    if (added.length > 0) {
      console.log(`[${MARKER}] optional features added: ${added.join(', ')}`);
    }
    if (normalized.length > 0) {
      console.log(`[${MARKER}] features set to required=false: ${normalized.join(', ')}`);
    }
    return cfg;
  });

  return withDangerousMod(withManifest, ['android', injectMarkerComment]);
};

// تُصدَّر للاختبار المحلي فقط (لا تؤثر على استدعاء Expo للإضافة)
module.exports.MARKER = MARKER;
module.exports.OPTIONAL_FEATURES = OPTIONAL_FEATURES;
module.exports.FORBIDDEN_PERMISSION = FORBIDDEN_PERMISSION;
module.exports.applyTabletFeatures = applyTabletFeatures;
module.exports.hasForbiddenStoragePermission = hasForbiddenStoragePermission;
module.exports.assertNoBroadStorage = assertNoBroadStorage;
