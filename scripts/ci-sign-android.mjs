#!/usr/bin/env node
// ============================================================================
// سكربت CI لتوقيع نسخة الإصدار (release) بمفتاح حقيقي بدل مفتاح debug.
//
// المشكلة: `npx expo prebuild` يولّد android/app/build.gradle من قالب React
// Native، وهذا القالب يوقّع نسخة release بمفتاح debug. النتيجة أن حزمة
// Google Play (AAB) تخرج موقّعة بمفتاح غير صالح للنشر.
//
// الحل: هذا السكربت يعدّل الملف المولّد بعد prebuild فيُضيف signingConfig
// اسمها release يقرأ بياناتها من android/keystore.properties (أو من متغيرات
// البيئة MAHFAZATI_* التي يضبطها CI)، ويجعل buildTypes.release يستخدمها.
// كما يفعّل صراحةً توقيع V1 (JAR) وV2 وV3، لأن AGP 9 يترك V1 معطّلًا عندما
// تكون minSdk 24 فتخرج الحزم بتوقيع V2 وحده وترفضها أجهزة مثل HyperOS.
//
// الاستخدام:
//   node scripts/ci-sign-android.mjs [مسار build.gradle]
//   (الافتراضي: android/app/build.gradle)
//
// نعيد بناء الرقعة عند التكرار ونرفض البنية غير المتوقعة قبل كتابة الملف.
// ============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// علامة التعديل — تُستخدم لكشف أنه طُبِّق مسبقاً
const MARKER = '// mahfazati: release-signing';

const targetArg = process.argv[2] || 'android/app/build.gradle';
const target = resolve(process.cwd(), targetArg);

let contents;
try {
  contents = readFileSync(target, 'utf8');
} catch (err) {
  console.error(`[ci-sign] FATAL: cannot read ${target} — ${err.message}`);
  console.error('[ci-sign] هل شغّلت `npx expo prebuild -p android` أولاً؟');
  process.exit(1);
}

// نحترم نوع نهاية السطر المستخدم في الملف المولّد (LF على CI، CRLF محلياً)
const eol = contents.includes('\r\n') ? '\r\n' : '\n';

// Refresh older injected blocks as well as validating a second run.
contents = contents.replace(/^[ \t]*\/\/ mahfazati: release-signing[ \t]*\r?\n/gm, '');

/**
 * يجد '}' المطابق لـ '{' مع تجاهل الأقواس داخل النصوص والتعليقات (Groovy).
 * @param {string} text
 * @param {number} openIndex
 * @returns {number} موضع '}' أو -1
 */
function findMatchingBrace(text, openIndex) {
  let depth = 0;
  let i = openIndex;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) return -1;
      i = end + 2;
      continue;
    }

    // نصوص Groovy: ''' """ ' "
    const isTriple = (ch === '"' && text.startsWith('"""', i)) || (ch === "'" && text.startsWith("'''", i));
    if (isTriple) {
      const triple = text.slice(i, i + 3);
      const end = text.indexOf(triple, i + 3);
      if (end === -1) return -1;
      i = end + 3;
      continue;
    }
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

/** إزاحة بداية السطر الذي يقع فيه الموضع المعطى */
function lineIndentAt(text, index) {
  const lineStart = text.lastIndexOf('\n', index) + 1;
  const m = /^[ \t]*/.exec(text.slice(lineStart));
  return m ? m[0] : '';
}

/** يبني جسم signingConfigs.release (بلا سطر العلامة) بإزاحة معطاة */
function buildReleaseConfig(indent, eol) {
  const p = (line) => `${indent}${line}`;
  return [
    p('release {'),
    p('    // توقيع V1 (JAR) مع V2 وV3 صراحةً: AGP 9 يعطّل V1 عندما تكون minSdk >= 24'),
    p('    enableV1Signing = true'),
    p('    enableV2Signing = true'),
    p('    enableV3Signing = true'),
    p('    // يقرأ بيانات التوقيع من كيستر معرَّف: keystore.properties أو متغيرات البيئة'),
    p('    def mahfazatiProps = new java.util.Properties()'),
    p("    def mahfazatiPropsFile = rootProject.file('keystore.properties')"),
    p('    if (mahfazatiPropsFile.exists()) {'),
    p('        mahfazatiPropsFile.withInputStream { stream -> mahfazatiProps.load(stream) }'),
    p('    }'),
    p("    def mahfazatiStore = file(mahfazatiProps.getProperty('storeFile', 'mahfazati.keystore'))"),
    p('    if (mahfazatiStore.exists()) {'),
    p('        storeFile mahfazatiStore'),
    p("        storePassword (System.getenv('MAHFAZATI_STORE_PASSWORD') ?: mahfazatiProps.getProperty('storePassword', ''))"),
    p("        keyAlias (System.getenv('MAHFAZATI_KEY_ALIAS') ?: mahfazatiProps.getProperty('keyAlias', ''))"),
    p("        keyPassword (System.getenv('MAHFAZATI_KEY_PASSWORD') ?: mahfazatiProps.getProperty('keyPassword', ''))"),
    p('    } else {'),
    p("        throw new GradleException('Release keystore is missing')"),
    p('    }'),
    p('}'),
  ].join(eol);
}

let patched = contents;
let releaseBound = false;
const notes = [];

// ── 1) حقن (أو استبدال) signingConfigs.release ──────────────────────────────
const scMatch = /\bsigningConfigs\s*\{/.exec(patched);
if (!scMatch) {
  notes.push('signingConfigs block not found — skipped signing config injection');
} else {
  const scOpen = scMatch.index + scMatch[0].length - 1;
  const scClose = findMatchingBrace(patched, scOpen);
  if (scClose === -1) {
    notes.push('signingConfigs block is unbalanced — skipped signing config injection');
  } else {
    const scIndent = lineIndentAt(patched, scMatch.index);
    const innerIndent = `${scIndent}    `;
    const scBody = patched.slice(scOpen + 1, scClose);
    const relMatch = /(^|\n)([ \t]*)release\s*\{/.exec(scBody);

    if (relMatch) {
      // كتلة release موجودة مسبقاً (نسخة محلية أو يدوية): نستبدلها بنسختنا
      // حتى تكون قراءة بيانات التوقيع حتمية في CI.
      const relAbsStart = scOpen + 1 + relMatch.index;
      const relStart = relAbsStart + relMatch[1].length;
      const relOpen = relAbsStart + relMatch[0].lastIndexOf('{');
      const relClose = findMatchingBrace(patched, relOpen);
      if (relOpen === -1 || relClose === -1) {
        notes.push('existing release signingConfig is unbalanced — skipped');
      } else {
        const replacement = `${innerIndent}${MARKER}${eol}${buildReleaseConfig(innerIndent, eol)}`;
        patched = patched.slice(0, relStart) + replacement + patched.slice(relClose + 1);
        notes.push('replaced the existing release signingConfig with the CI keystore config');
      }
    } else {
      // نُدخل بعد سطر فتح signingConfigs مباشرة
      const lineEnd = patched.indexOf('\n', scOpen);
      if (lineEnd === -1) {
        notes.push('could not find end of the signingConfigs line — skipped');
      } else {
        const injection = `${innerIndent}${MARKER}${eol}${buildReleaseConfig(innerIndent, eol)}${eol}`;
        patched = patched.slice(0, lineEnd + 1) + injection + patched.slice(lineEnd + 1);
        notes.push('inserted the release signingConfig');
      }
    }
  }
}

// ── 2) جعل buildTypes.release يستخدم signingConfigs.release ─────────────────
const btMatch = /\bbuildTypes\s*\{/.exec(patched);
if (!btMatch) {
  notes.push('buildTypes block not found — release buildType left unchanged');
} else {
  const btOpen = btMatch.index + btMatch[0].length - 1;
  const btClose = findMatchingBrace(patched, btOpen);
  if (btClose === -1) {
    notes.push('buildTypes block is unbalanced — release buildType left unchanged');
  } else {
    const btBody = patched.slice(btOpen + 1, btClose);
    const relInBt = /(^|\n)([ \t]*)release\s*\{/.exec(btBody);
    if (!relInBt) {
      notes.push('buildTypes.release not found — left unchanged');
    } else {
      const relOpen = patched.indexOf('{', btOpen + 1 + relInBt.index + relInBt[0].length - 1);
      const relClose = relOpen === -1 ? -1 : findMatchingBrace(patched, relOpen);
      if (relOpen === -1 || relClose === -1) {
        notes.push('buildTypes.release is unbalanced — left unchanged');
      } else {
        const body = patched.slice(relOpen + 1, relClose);
        const bindings = [...body.matchAll(/^[ \t]*signingConfig\b[^\r\n]*/gm)];
        const binding = bindings[0]?.[0].trim();
        if (bindings.length === 1 && /^signingConfig\s+(?:=\s*)?signingConfigs\.(?:debug|release)\s*;?(?:\s*\/\/.*)?$/.test(binding)) {
          const updated = body.replace(bindings[0][0], bindings[0][0].replace('signingConfigs.debug', 'signingConfigs.release'));
          patched = patched.slice(0, relOpen + 1) + updated + patched.slice(relClose);
          releaseBound = true;
          notes.push('buildTypes.release uses signingConfigs.release');
        } else {
          notes.push('missing or ambiguous buildTypes.release signing config');
        }
      }
    }
  }
}

if (!releaseBound || !patched.includes(MARKER)) {
  throw new Error('[ci-sign] Refusing incomplete release signing: ' + notes.join(' / '));
}

if (patched === readFileSync(target, 'utf8')) {
  console.log(`[ci-sign] no changes needed: ${target}`);
} else {
  writeFileSync(target, patched, 'utf8');
  console.log(`[ci-sign] patched: ${target}`);
}

for (const note of notes) {
  console.log(`[ci-sign] - ${note}`);
}
