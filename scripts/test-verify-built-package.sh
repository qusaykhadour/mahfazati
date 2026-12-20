#!/usr/bin/env bash
# حزمة اختبار محلية للسكربت scripts/verify-built-package.sh — تُحاكي بيئة الـrunner
# بلا أي بناء أندرويد: AAB وAPK وهميان + aapt2 وreadelf وapksigner وهميون، ونتحقق من كل مسار.
#
# الاستعمال (على لينكس/WSL فقط، أو Git Bash):
#   bash scripts/test-verify-built-package.sh
#
# هذه الأداة هي التي أثبتت سبب فشل الخطوة في 2026-12-08: النمط القديم
# (`val="$(attr_value ...)"` مع غياب `android:debuggable`) يخرج برمز ١ وبلا أي
# إخراج تحت `set -e -o pipefail` الذي يفرضه `shell: bash` في GitHub.
set -uo pipefail
set -e

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRIPT="$REPO_ROOT/scripts/verify-built-package.sh"
WORK="$(mktemp -d)"
PASS=0
FAILED=0

cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

mkdir -p "$WORK/sdk/build-tools/35.0.0" "$WORK/bin" "$WORK/app/build/outputs/bundle/release" "$WORK/app/build/outputs/apk/release"

# ---------- aapt2 وهمي: يطبع مانيفست حسب $MZ_SCENARIO ----------
cat >"$WORK/sdk/build-tools/35.0.0/aapt2" <<'STUB'
#!/bin/sh
case "${MZ_SCENARIO:-clean}" in
  clean|bad_zip)
    cat <<'XML'
E: application (line=25)
  A: http://schemas.android.com/apk/res/android:allowBackup(0x01010080)=false
  A: http://schemas.android.com/apk/res/android:label(0x01010001)="Mahfazati"
XML
    ;;
  debuggable_true)
    cat <<'XML'
E: application (line=25)
  A: http://schemas.android.com/apk/res/android:debuggable(0x0101000f)=true
  A: http://schemas.android.com/apk/res/android:allowBackup(0x01010080)=false
XML
    ;;
  no_allowbackup)
    cat <<'XML'
E: application (line=25)
  A: http://schemas.android.com/apk/res/android:label(0x01010001)="Mahfazati"
XML
    ;;
  manage_in_dump)
    cat <<'XML'
E: uses-permission (line=10)
  A: http://schemas.android.com/apk/res/android:name(0x01010003)="android.permission.MANAGE_EXTERNAL_STORAGE"
E: application (line=25)
  A: http://schemas.android.com/apk/res/android:allowBackup(0x01010080)=false
XML
    ;;
esac
STUB
chmod +x "$WORK/sdk/build-tools/35.0.0/aapt2"

cat >"$WORK/sdk/build-tools/35.0.0/zipalign" <<'STUB'
#!/bin/sh
[ "$1 $2 $3 $4 $5" = "-c -P 16 -v 4" ] && [ "$MZ_SCENARIO" != bad_zip ]
STUB
chmod +x "$WORK/sdk/build-tools/35.0.0/zipalign"
cat >"$WORK/bin/bundletool" <<'STUB'
#!/bin/sh
exit 1
STUB
chmod +x "$WORK/bin/bundletool"

# ---------- apksigner وهمي: يُثبت استدعاء --verbose --min-sdk-version 21 ونتيجة $MZ_SIGN ----------
cat >"$WORK/sdk/build-tools/35.0.0/apksigner" <<'STUB'
#!/bin/sh
args=" $* "
case "$args" in
  *" --min-sdk-version 21 "*) ;;
  *) echo "ERROR: missing --min-sdk-version 21 (args:$args)" >&2; exit 2 ;;
esac
case "$args" in
  *" --verbose "*) ;;
  *) echo "ERROR: missing --verbose (args:$args)" >&2; exit 2 ;;
esac
case "${MZ_SIGN:-ok}" in
  ok)
    cat <<'OUT'
Verifies
Verified using v1 scheme (JAR signing): true
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): true
OUT
    exit 0
    ;;
  v1_false)
    cat <<'OUT'
Verifies
Verified using v1 scheme (JAR signing): false
Verified using v2 scheme (APK Signature Scheme v2): true
OUT
    exit 0
    ;;
  v2_false)
    cat <<'OUT'
Verifies
Verified using v1 scheme (JAR signing): true
Verified using v2 scheme (APK Signature Scheme v2): false
OUT
    exit 0
    ;;
  fail)
    echo "DOES NOT VERIFY"
    echo "ERROR: Missing META-INF/MANIFEST.MF"
    exit 1
    ;;
esac
STUB
chmod +x "$WORK/sdk/build-tools/35.0.0/apksigner"

# ---------- readelf وهمي: محاذاة المقاطع حسب $MZ_ALIGN ----------
cat >"$WORK/bin/readelf" <<'STUB'
#!/bin/sh
case "${MZ_ALIGN:-0x4000}" in
  mixed)
    # مقطعان: الأول سليم والثاني مخالف — يجب أن يفشل الفحص
    printf '  LOAD           0x000000 0x00000000 0x00000000 0x001000 0x001000 R   0x4000\n'
    printf '  LOAD           0x001000 0x00001000 0x00001000 0x000100 0x000100 RW  0x1000\n'
    ;;
  *)
    printf '  Type           Offset             VirtAddr           PhysAddr\n'
    printf '  LOAD           0x000000 0x00000000 0x00000000 0x001000 0x001000 R E  %s\n' "${MZ_ALIGN:-0x4000}"
    ;;
esac
STUB
chmod +x "$WORK/bin/readelf"

# ---------- AAB وهمي: مانيفست خام + مكتبة أصلية ----------
mk_aab() {
  local raw_manage="$1"
  local stage
  stage="$(mktemp -d)"
  mkdir -p "$stage/base/manifest" "$stage/base/lib/arm64-v8a"
  if [ "$raw_manage" = "yes" ]; then
    printf '<manifest><uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE"/></manifest>' >"$stage/base/manifest/AndroidManifest.xml"
  else
    printf '<manifest><application android:allowBackup="false"/></manifest>' >"$stage/base/manifest/AndroidManifest.xml"
  fi
  printf 'not-a-real-elf' >"$stage/base/lib/arm64-v8a/libfoo.so"
  python3 - "$WORK/app/build/outputs/bundle/release/app-release.aab" "$stage" <<'PY'
import os, sys, zipfile
out, stage = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w') as z:
    for root, _dirs, files in os.walk(stage):
        for name in files:
            full = os.path.join(root, name)
            z.write(full, os.path.relpath(full, stage))
PY
  rm -rf "$stage"
}

# ---------- APK وهمي: مدخل META-INF/MANIFEST.MF (أو بدونه) ----------
mk_apk() {
  local with_manifest="$1"
  local stage
  stage="$(mktemp -d)"
  mkdir -p "$stage/META-INF"
  if [ "$with_manifest" = "yes" ]; then
    printf 'Manifest-Version: 1.0\r\nCreated-By: stub\r\n\r\n' >"$stage/META-INF/MANIFEST.MF"
  fi
  printf 'stub-dex' >"$stage/classes.dex"
  python3 - "$WORK/app/build/outputs/apk/release/app-release.apk" "$stage" <<'PY'
import os, sys, zipfile
out, stage = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w') as z:
    for root, _dirs, files in os.walk(stage):
        for name in files:
            full = os.path.join(root, name)
            z.write(full, os.path.relpath(full, stage))
PY
  rm -rf "$stage"
}

run_case() {
  local name="$1" expect="$2" scenario="$3" align="$4" raw_manage="$5"
  local apk_state="${6:-signed}" sign_state="${7:-ok}"
  local aab="$WORK/app/build/outputs/bundle/release/app-release.aab"
  local apk="$WORK/app/build/outputs/apk/release/app-release.apk"

  rm -f "$aab" "$apk"
  if [ "$expect" != "missing" ]; then
    mk_aab "$raw_manage"
  fi
  case "$apk_state" in
    signed) mk_apk yes ;;
    no_manifest) mk_apk no ;;
    missing) : ;;
    *) mk_apk yes ;;
  esac

  local out status
  out="$(MZ_SCENARIO="$scenario" MZ_ALIGN="$align" MZ_SIGN="$sign_state" ANDROID_HOME="$WORK/sdk" PATH="$WORK/bin:$PATH" \
    bash "$SCRIPT" "$aab" "$apk" 2>&1)" && status=0 || status=$?

  local verdict="FAIL"
  if [ "$expect" = "pass" ] && [ "$status" -eq 0 ]; then verdict="PASS"; fi
  if [ "$expect" != "pass" ] && [ "$status" -ne 0 ]; then verdict="PASS"; fi

  if [ "$verdict" = "PASS" ]; then
    PASS=$((PASS + 1))
    echo "✓ [$name] exit=$status (expected $expect)"
  else
    FAILED=$((FAILED + 1))
    echo "✗ [$name] exit=$status (expected $expect)"
    printf '%s\n' "$out" | sed 's/^/    /'
  fi
}

echo "=== verify-built-package.sh كان يخرج هنا بصمت برمز ١: الغياب الطبيعي لـdebuggable ==="
run_case "debuggable absent + allowBackup=false (الحالة الواقعية)" pass clean 0x4000 no
run_case "debuggable=true يجب أن يُفشل" fail debuggable_true 0x4000 no
run_case "allowBackup غائبة يجب أن تُفشل" fail no_allowbackup 0x4000 no
run_case "MANAGE_EXTERNAL_STORAGE في المانيفست المطبوع" fail manage_in_dump 0x4000 no
run_case "MANAGE_EXTERNAL_STORAGE في مدخل الحزمة الخام فقط" fail clean 0x4000 yes
run_case "مكتبة بمحاذاة 0x1000 يجب أن تُفشل" fail clean 0x1000 no
run_case "مكتبة بمحاذاة مختلطة (0x4000 + 0x1000) يجب أن تُفشل" fail clean mixed no
run_case "مكتبة بمحاذاة 0x4000 تمر" pass clean 0x4000 no
run_case "unreadable manifest" fail unreadable 0x4000 no
run_case "invalid LOAD alignment" fail clean invalid no
run_case "zipalign unavailable or failed" fail bad_zip 0x4000 no
run_case "حزمة مفقودة يجب أن تُفشل بتشخيص" missing clean 0x4000 no
echo
echo "=== فحص توقيع APK الصارم: META-INF/MANIFEST.MF + نتيجة apksigner ==="
run_case "APK فيه MANIFEST.MF وapksigner يؤكد V1 وV2 يمر" pass clean 0x4000 no signed ok
run_case "APK بلا META-INF/MANIFEST.MF يجب أن يُفشل" fail clean 0x4000 no no_manifest ok
run_case "apksigner يفشل (V2 فقط / --min-sdk-version 21) يجب أن يُفشل" fail clean 0x4000 no signed fail
run_case "apksigner بلا Verified v1=true يجب أن يُفشل" fail clean 0x4000 no signed v1_false
run_case "apksigner بلا Verified v2=true يجب أن يُفشل" fail clean 0x4000 no signed v2_false
run_case "APK مفقود يجب أن يُفشل عند فحص التوقيع" fail clean 0x4000 no missing ok

echo
echo "=== إثبات السبب الجذري: النمط القديم يموت بصمت تحت -e -o pipefail (بلا أي طباعة) ==="
old_out="$(
  MZ_SCENARIO=clean bash -c '
set -e -o pipefail
attr_value() { printf "%s\n" "$1" | grep -m1 -i ":$2" | sed "s/.*=//" | tr -d "[:space:]"; }
val="$(attr_value "A: label=x" debuggable)"
echo "REACHED_AFTER_ASSIGNMENT"
' 2>&1
)" && old_status=0 || old_status=$?
echo "old pattern: exit=$old_status output=\"${old_out}\""
if [ "$old_status" -ne 0 ] && [ -z "$old_out" ]; then
  PASS=$((PASS + 1))
  echo "✓ السبب الجذري مؤكَّد: إسناد من دالة تفشل ⇒ خروج ١ صامت تماماً"
else
  FAILED=$((FAILED + 1))
  echo "✗ تعذّر إثبات السبب الجذري"
fi

echo
echo "النتيجة: نجح $PASS / فشل $FAILED"
[ "$FAILED" -eq 0 ]
