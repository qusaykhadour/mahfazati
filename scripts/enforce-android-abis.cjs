#!/usr/bin/env node
/**
 * تثبيت معماريات البناء (ABI) في مشروع أندرويد المولّد — خطوة CI بعد `expo prebuild`.
 *
 * لماذا سكربت مستقل وليس الـConfig Plugin فقط؟
 * لأن قالب `expo prebuild` يختلف بين إصدارات SDK، وقد يُولَّد
 * `android/gradle.properties` أو `android/app/build.gradle` بشكل لا يمرّ عبر مودات
 * الإضافة (أو تُستبدل بعدها). الاعتماد على مود واحد جعل CI يفشل مرتين بالرسالة:
 *   arm64-v8a is missing from reactNativeArchitectures/abiFilters
 * فهذا السكربت يعمل على الملفات **المولّدة فعلياً** ويضمن الصيغة التي يفحصها
 * `.github/workflows/ci.yml` حرفياً:
 *   - سطر `reactNativeArchitectures=armeabi-v7a,arm64-v8a` في gradle.properties
 *   - بلوك `ndk { abiFilters "armeabi-v7a", "arm64-v8a" }` داخل defaultConfig
 * آمن للتكرار، ولا يحتاج أي شبكة أو Gradle. يُشغَّل في CI فقط (بعد prebuild).
 *
 * الاستعمال: node scripts/enforce-android-abis.cjs [androidDir=android]
 */

const fs = require('fs');
const path = require('path');

// نعيد استخدام دوال التطبيع النقية من الـConfig Plugin (مصدر واحد للحقيقة)
const {
  applyAbiBuildGradle,
  ABI_PROPERTY_KEY,
  ABI_VALUE,
  ABI_FILTERS_LINE,
} = require('../plugins/withTabletFeatures.js');

const androidDir = process.argv[2] || 'android';
const propsPath = path.join(androidDir, 'gradle.properties');
const gradlePath = path.join(androidDir, 'app', 'build.gradle');

/** يضمن سطر الخاصية في gradle.properties (يستبدل أي قيمة سابقة، أو يضيف السطر) */
function ensureAbiProperty(file) {
  const exists = fs.existsSync(file);
  let text = exists ? fs.readFileSync(file, 'utf8') : '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const wanted = `${ABI_PROPERTY_KEY}=${ABI_VALUE}`;
  const lineRe = new RegExp(`^[ \\t]*${ABI_PROPERTY_KEY}[ \\t]*=.*$`, 'm');

  let action = 'added';
  if (lineRe.test(text)) {
    const current = lineRe.exec(text)[0];
    if (current.trim() === wanted) return { file, action: 'unchanged' };
    text = text.replace(lineRe, wanted);
    action = 'updated';
  } else {
    if (text.length > 0 && !text.endsWith('\n')) text += eol;
    if (text.length > 0 && !text.endsWith(eol + eol)) text += eol;
    text += `${wanted}${eol}`;
  }
  fs.writeFileSync(file, text, 'utf8');
  return { file, action };
}

/** يضمن بلوك ndk/abiFilters داخل app/build.gradle عبر الدالة النقية نفسها */
function ensureAbiFilters(file) {
  if (!fs.existsSync(file)) return { file, action: 'missing' };
  const before = fs.readFileSync(file, 'utf8');
  const result = applyAbiBuildGradle(before);
  if (result.changed && result.contents !== before) {
    fs.writeFileSync(file, result.contents, 'utf8');
    return { file, action: result.action };
  }
  return { file, action: result.action };
}

function main() {
  console.log(`[abi] cwd=${process.cwd()}`);
  if (!fs.existsSync(androidDir)) {
    console.error(`[abi] ${androidDir}/ not found — run this after expo prebuild`);
    process.exit(1);
  }

  const property = ensureAbiProperty(propsPath);
  const filters = ensureAbiFilters(gradlePath);

  console.log(`[abi] gradle.properties → ${ABI_PROPERTY_KEY}=${ABI_VALUE} (${property.action})`);
  console.log(`[abi] app/build.gradle → ndk { ${ABI_FILTERS_LINE} } (${filters.action})`);

  // سجل مسارات مطلقة وأحجام: يجعل أي فشل لاحق في CI قابلاً للتشخيص فوراً
  console.log(`[abi] props=${path.resolve(propsPath)} size=${fs.existsSync(propsPath) ? fs.statSync(propsPath).size : -1}`);
  console.log(`[abi] gradle=${path.resolve(gradlePath)} size=${fs.existsSync(gradlePath) ? fs.statSync(gradlePath).size : -1}`);

  // تحقق نهائي بنفس شروط خطوة CI — نفشل هنا بدل أن نفشل هناك بلا سياق
  const propsText = fs.existsSync(propsPath) ? fs.readFileSync(propsPath, 'utf8') : '';
  const gradleText = fs.existsSync(gradlePath) ? fs.readFileSync(gradlePath, 'utf8') : '';
  const abiLine = /^reactNativeArchitectures=.*$/m.exec(propsText);
  const abiOk = !!abiLine && abiLine[0].includes('arm64-v8a');
  const filtersOk = gradleText.split('\n').some((line) => line.includes('abiFilters') && line.includes('arm64-v8a'));

  if (!abiOk) {
    console.error('[abi] ❌ reactNativeArchitectures=…arm64-v8a missing after patch');
    process.exit(1);
  }
  if (!filtersOk) {
    console.error('[abi] ❌ abiFilters … arm64-v8a missing after patch');
    process.exit(1);
  }

  console.log('[abi] verified: arm64-v8a present in gradle.properties and abiFilters');
}

main();
