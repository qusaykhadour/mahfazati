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
  withGradleProperties,
  withAppBuildGradle,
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

/* ----------------------------------------------------------------------------
 * المعماريات (ABI) — سبب وجود هذا الجزء:
 * فشل بناء CI في خطوة «Verify generated Android config» بالرسالة
 *   arm64-v8a is missing from reactNativeArchitectures/abiFilters
 * لأن قالب `expo prebuild` الحالي لم يكتب `reactNativeArchitectures` في
 * `android/gradle.properties` ولا `ndk { abiFilters ... }` في `app/build.gradle`.
 * Google Play يرفض حزمة بلا 64-bit، لذلك نفرض المعماريتين المطلوبتين صراحةً:
 *   - الخاصية `reactNativeArchitectures=armeabi-v7a,arm64-v8a`
 *   - بلوك `ndk { abiFilters "armeabi-v7a", "arm64-v8a" }` داخل `defaultConfig`
 * الصيغة أعلاه مطابقة حرفياً لشرط الفحص في `.github/workflows/ci.yml`
 * (grep على `^reactNativeArchitectures` ثم بحث عن `arm64-v8a` في `abiFilters`).
 * -------------------------------------------------------------------------- */

/** القيمة المفروضة لمعماريات React Native (32-bit + 64-bit فقط) */
const ABI_VALUE = 'armeabi-v7a,arm64-v8a';
/** اسم الخاصية في gradle.properties */
const ABI_PROPERTY_KEY = 'reactNativeArchitectures';
/** سطر abiFilters الذي نضمنه داخل defaultConfig */
const ABI_FILTERS_LINE = `abiFilters "armeabi-v7a", "arm64-v8a"`;

/**
 * يضمن خاصية `reactNativeArchitectures` في قائمة خصائص gradle.properties.
 * دالة نقية تتصرّف على مصفوفة `modResults` نفسها (بنية Expo PropertiesItem).
 * @param {Array<object>} gradleProperties
 * @returns {{ changed: boolean, action: 'added'|'updated'|'unchanged'|'invalid' }}
 */
function applyAbiGradleProperties(gradleProperties) {
  if (!Array.isArray(gradleProperties)) return { changed: false, action: 'invalid' };

  const index = gradleProperties.findIndex(
    (item) => item && item.type === 'property' && item.key === ABI_PROPERTY_KEY
  );

  if (index >= 0) {
    if (gradleProperties[index].value === ABI_VALUE) {
      return { changed: false, action: 'unchanged' };
    }
    gradleProperties[index].value = ABI_VALUE;
    return { changed: true, action: 'updated' };
  }

  gradleProperties.push({ type: 'property', key: ABI_PROPERTY_KEY, value: ABI_VALUE });
  return { changed: true, action: 'added' };
}

/**
 * يجد موضع '}' المطابق لـ '{' مع تجاهل الأقواس داخل النصوص والتعليقات (Groovy).
 * @param {string} text
 * @param {number} openIndex موضع '{'
 * @returns {number} موضع '}' أو -1
 */
function findBlockEnd(text, openIndex) {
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
    // نص مفرد أو مزدوج
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < text.length) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          i += 1;
          break;
        }
        if (text[i] === '\n') break;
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
 * يضمن بلوك `ndk { abiFilters … }` داخل `defaultConfig` في app/build.gradle.
 * دالة نقية على نص الملف: تعدّل نصاً موجوداً وتضيف بلوكاً جديداً عند الحاجة.
 * @param {string} contents محتوى build.gradle المولّد
 * @returns {{ contents: string, changed: boolean, action: string }}
 */
function applyAbiBuildGradle(contents) {
  if (typeof contents !== 'string' || !contents.trim()) {
    return { contents: contents || '', changed: false, action: 'invalid' };
  }

  // ١) بلوك ndk موجود في أي مكان: نطبّع abiFilters داخله
  const ndkMatch = /\bndk\s*\{/.exec(contents);
  if (ndkMatch) {
    const open = ndkMatch.index + ndkMatch[0].length - 1;
    const close = findBlockEnd(contents, open);
    if (close > -1) {
      const body = contents.slice(open + 1, close);
      if (/\babiFilters\b/.test(body)) {
        if (body.includes('arm64-v8a')) {
          return { contents, changed: false, action: 'unchanged' };
        }
        const newBody = body.replace(/abiFilters[^\n]*/g, ABI_FILTERS_LINE);
        return {
          contents: contents.slice(0, open + 1) + newBody + contents.slice(close),
          changed: true,
          action: 'normalized',
        };
      }
      // بلوك ndk بلا abiFilters: نضيف السطر داخله
      const eol = contents.includes('\r\n') ? '\r\n' : '\n';
      const lineStart = contents.lastIndexOf('\n', open) + 1;
      const indent = /^[ \t]*/.exec(contents.slice(lineStart));
      const inner = `${indent ? indent[0] : ''}    `;
      const insertion = `${eol}${inner}${ABI_FILTERS_LINE}`;
      return {
        contents: contents.slice(0, close) + insertion + `${eol}${indent ? indent[0] : ''}` + contents.slice(close),
        changed: true,
        action: 'filled-ndk',
      };
    }
  }

  // ٢) لا بلوك ndk: نضيفه كأول سطر داخل defaultConfig
  const defaultConfigMatch = /\bdefaultConfig\s*\{/.exec(contents);
  if (!defaultConfigMatch) {
    return { contents, changed: false, action: 'no-defaultConfig' };
  }
  const open = defaultConfigMatch.index + defaultConfigMatch[0].length - 1;
  const close = findBlockEnd(contents, open);
  if (close < 0) {
    return { contents, changed: false, action: 'unbalanced-defaultConfig' };
  }

  const eol = contents.includes('\r\n') ? '\r\n' : '\n';
  const lineStart = contents.lastIndexOf('\n', open) + 1;
  const indentMatch = /^[ \t]*/.exec(contents.slice(lineStart));
  const indent = indentMatch ? indentMatch[0] : '        ';
  const inner = `${indent}    `;
  const injection = `${eol}${inner}ndk {${eol}${inner}    ${ABI_FILTERS_LINE}${eol}${inner}}${eol}${indent}`;

  return {
    contents: contents.slice(0, close) + injection + contents.slice(close),
    changed: true,
    action: 'injected',
  };
}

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

  // 3) المعماريات في gradle.properties: reactNativeArchitectures=armeabi-v7a,arm64-v8a
  const withProps = withGradleProperties(withManifest, (cfg) => {
    const result = applyAbiGradleProperties(cfg.modResults);
    if (result.changed) {
      console.log(`[${MARKER}] reactNativeArchitectures ${result.action}: ${ABI_VALUE}`);
    } else if (result.action === 'invalid') {
      console.warn(`[${MARKER}] gradle.properties items unavailable — ABI property skipped`);
    }
    return cfg;
  });

  // 4) المعماريات في app/build.gradle: ndk { abiFilters "armeabi-v7a", "arm64-v8a" }
  const withGradle = withAppBuildGradle(withProps, (cfg) => {
    const mod = cfg.modResults;
    if (!mod || typeof mod !== 'object') return cfg;
    const result = applyAbiBuildGradle(mod.contents);
    if (result.changed) {
      mod.contents = result.contents;
      console.log(`[${MARKER}] ndk abiFilters ${result.action}: ${ABI_FILTERS_LINE}`);
    } else if (result.action !== 'unchanged') {
      console.warn(`[${MARKER}] ndk abiFilters not applied (${result.action}) — CI will verify`);
    }
    return cfg;
  });

  return withDangerousMod(withGradle, ['android', injectMarkerComment]);
};

// تُصدَّر للاختبار المحلي فقط (لا تؤثر على استدعاء Expo للإضافة)
module.exports.MARKER = MARKER;
module.exports.OPTIONAL_FEATURES = OPTIONAL_FEATURES;
module.exports.FORBIDDEN_PERMISSION = FORBIDDEN_PERMISSION;
module.exports.applyTabletFeatures = applyTabletFeatures;
module.exports.hasForbiddenStoragePermission = hasForbiddenStoragePermission;
module.exports.assertNoBroadStorage = assertNoBroadStorage;
module.exports.ABI_VALUE = ABI_VALUE;
module.exports.ABI_PROPERTY_KEY = ABI_PROPERTY_KEY;
module.exports.ABI_FILTERS_LINE = ABI_FILTERS_LINE;
module.exports.applyAbiGradleProperties = applyAbiGradleProperties;
module.exports.applyAbiBuildGradle = applyAbiBuildGradle;
module.exports.findBlockEnd = findBlockEnd;
