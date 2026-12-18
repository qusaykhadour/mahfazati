#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# فحص الحزمة **المبنية فعلياً** (AAB وليس مصدر المانيفست) قبل رفعها إلى المتجر:
#   ١) debuggable=false
#   ٢) allowBackup=false
#   ٣) غياب MANAGE_EXTERNAL_STORAGE (في المانيفست المطبوع وفي مدخل الحزمة الخام)
#   ٤) توافق صفحات 16 KB: كل مقطع LOAD في كل مكتبة arm64-v8a محاذى 0x4000
#   ٥) التحقق من محاذاة zip في APK الاختباري إن دعمت الأداة -P
#   ٦) توقيع APK الصارم: وجود META-INF/MANIFEST.MF داخل الـAPK، ونجاح
#      `apksigner verify --verbose --min-sdk-version 21` مع إثبات توقيع
#      V1 (JAR) وV2 معاً — فشل مغلق إذا غاب الـAPK أو apksigner.
#
# سبب إعادة كتابة هذا الفحص (2026-12-08):
#   النسخة السابقة كانت تفشل في ٠ ثانية برمز ١ **بلا أي رسالة**، لأن
#   `attr_value` تُرجع ١ عندما لا تجد الخاصية في المانيفست (وهذا طبيعي:
#   مانيفست الإصدار لا يكتب `android:debuggable` أصلًا)، وGitHub يشغّل
#   `shell: bash` بـ`-e` ضمنياً، فإسناد `val="$(attr_value ...)"` كان يُسقط
#   السكربت فوراً قبل طباعة أي تشخيص.
#   القاعدة الآن: كل أمر متوقّع الفشل مُحصَّن بـ`|| true`، وكل فشل حقيقي يمرّ
#   عبر `fail()` الذي يطبع تشخيصاً كاملاً ثم يخرج برمز ١، وما فوق ذلك شبكة
#   أمان `trap ERR` تطبع السطر والتشخيص بدل الخروج الصامت.
#
# الاستعمال: bash scripts/verify-built-package.sh [path/to/app-release.aab] [path/to/app-release.apk]
# أدوات المانيفست والمحاذاة تتحول إلى تحذير عند غيابها، أما فحص التوقيع خط ٦
# فصارم ولا يُتجاوَز: غياب الـAPK أو MANIFEST.MF أو apksigner أو V1/V2 = فشل.
# ---------------------------------------------------------------------------
set -uo pipefail
set -e

AAB="${1:-android/app/build/outputs/bundle/release/app-release.aab}"
APK="${2:-android/app/build/outputs/apk/release/app-release.apk}"

DIAG="$(mktemp 2>/dev/null || echo /tmp/mahfazati-verify.log)"
: >"$DIAG" 2>/dev/null || true

echo "verify-built-package: AAB=$AAB"
echo "verify-built-package: APK=$APK (required for release signing)"

# كل فشل غير متوقع يطبع مكانه وتشخيصه — لا خروج صامت بعد اليوم
on_err() {
  local status=$?
  echo "::error::verify-built-package aborted unexpectedly at line $1 (status $status)"
  echo "----- diagnostics -----"
  tail -n 60 "$DIAG" 2>/dev/null || true
  exit "$status"
}
trap 'on_err $LINENO' ERR

note() { echo "$1"; echo "$1" >>"$DIAG" 2>/dev/null || true; }
warn() { echo "::warning::$1"; echo "::warning::$1" >>"$DIAG" 2>/dev/null || true; }
fail() {
  echo "::error::$1"
  echo "----- diagnostics -----"
  tail -n 60 "$DIAG" 2>/dev/null || true
  exit 1
}

# ---------- ٠) وجود الحزمة وحجمها ----------
if [ ! -f "$AAB" ]; then
  {
    echo "looked for: $AAB"
    echo "pwd: $(pwd)"
    echo "nearby files:"
    ls -laR android/app/build/outputs 2>/dev/null | head -n 40 || echo "  (android/app/build/outputs is missing)"
  } >>"$DIAG" 2>/dev/null || true
  fail "built bundle not found at $AAB (see diagnostics: outputs tree)"
fi
aab_size="$(wc -c <"$AAB" 2>/dev/null || echo '?')"
note "bundle size: ${aab_size} bytes"
if command -v unzip >/dev/null 2>&1; then
  entries="$(unzip -l "$AAB" 2>/dev/null | tail -n 1 || true)"
  note "zip summary: ${entries:-<unreadable>}"
  so_entries="$(unzip -l "$AAB" 2>/dev/null | grep -c 'base/lib/arm64-v8a/.*\.so$' || true)"
  note "arm64-v8a .so entries in bundle: ${so_entries:-0}"
else
  warn "unzip is unavailable — raw manifest and native-library entries cannot be inspected"
fi

# ---------- ١) أدوات SDK ----------
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
note "ANDROID_HOME: ${sdk:-<unset>}"

pick() {
  # يعيد أحدث مسار مطابق للنمط، أو فراغاً — بلا أي فشل
  ls -1d $1 2>/dev/null | sort -V | tail -n 1 || true
}

aapt2=""
zipalign=""
apkanalyzer=""
apksigner=""
if [ -n "$sdk" ]; then
  aapt2="$(pick "$sdk/build-tools/*/aapt2")"
  zipalign="$(pick "$sdk/build-tools/*/zipalign")"
  apksigner="$(pick "$sdk/build-tools/*/apksigner")"
  apkanalyzer="$(pick "$sdk/cmdline-tools/*/bin/apkanalyzer")"
  [ -n "$apkanalyzer" ] || apkanalyzer="$(pick "$sdk/tools/bin/apkanalyzer")"
fi
[ -n "$apkanalyzer" ] || apkanalyzer="$(command -v apkanalyzer 2>/dev/null || true)"
[ -n "$aapt2" ] || aapt2="$(command -v aapt2 2>/dev/null || true)"
[ -n "$zipalign" ] || zipalign="$(command -v zipalign 2>/dev/null || true)"
[ -n "$apksigner" ] || apksigner="$(command -v apksigner 2>/dev/null || true)"
note "aapt2: ${aapt2:-<none>}"
note "apkanalyzer: ${apkanalyzer:-<none>}"
note "zipalign: ${zipalign:-<none>}"
note "apksigner: ${apksigner:-<none>}"

# ---------- ٢) استخراج المانيفست من الحزمة نفسها ----------
dump=""
if [ -n "$aapt2" ] && [ -x "$aapt2" ]; then
  dump="$("$aapt2" dump xmltree --file base/manifest/AndroidManifest.xml "$AAB" 2>/dev/null || true)"
  if [ -n "$dump" ]; then
    note "manifest source: aapt2 xmltree (base/manifest/AndroidManifest.xml inside the AAB)"
  fi
  if [ -z "$dump" ] && [ -f "$APK" ]; then
    dump="$("$aapt2" dump xmltree --file AndroidManifest.xml "$APK" 2>/dev/null || true)"
    if [ -n "$dump" ]; then
      note "manifest source: aapt2 xmltree (test APK fallback)"
    fi
  fi
fi
if [ -z "$dump" ] && [ -n "$apkanalyzer" ] && [ -x "$apkanalyzer" ]; then
  dump="$("$apkanalyzer" manifest print "$AAB" 2>/dev/null || true)"
  if [ -n "$dump" ]; then
    note "manifest source: apkanalyzer manifest print"
  fi
fi

if [ -z "$dump" ]; then
  warn "aapt2/apkanalyzer could not read the built manifest — manifest assertions were skipped (the generated-manifest check in the previous step still runs)"
else
  note "----- manifest head -----"
  printf '%s\n' "$dump" | head -n 25 >>"$DIAG" 2>/dev/null || true
  # `|| true` هنا ضرورية: مع pipefail قد يُقتل printf بـSIGPIPE عندما يغلق head الأنبوب
  # مبكراً، فيُسقط -e السكربت بلا سبب حقيقي — وهو نفس نمط العطل الذي نُصلحه.
  printf '%s\n' "$dump" | head -n 25 || true

  # قارئ خاصية من مخرج المانيفست — يعيد فراغاً بدل الفشل عند غيابها
  attr_value() {
    printf '%s\n' "$1" 2>/dev/null \
      | grep -m1 -i ":$2" 2>/dev/null \
      | sed 's/.*=//' 2>/dev/null \
      | tr -d '"[:space:]' 2>/dev/null || true
  }
  is_true() {
    case "${1:-}" in
      '"true"' | true | 0x1 | 0xffffffff | '(type0x12)0x1' | '(type0x12)0xffffffff') return 0 ;;
    esac
    return 1
  }
  is_false() {
    case "${1:-}" in
      '"false"' | false | 0x0 | '(type0x12)0x0') return 0 ;;
    esac
    return 1
  }

  # ٢أ) debuggable — غياب الخاصية في حزمة الإصدار طبيعي ويعني false
  val="$(attr_value "$dump" debuggable)"
  if is_true "$val"; then
    printf '%s\n' "$dump" | grep -i 'debuggable' >>"$DIAG" 2>/dev/null || true
    fail "the built bundle is debuggable=true (value: $val)"
  elif is_false "$val"; then
    note "built manifest: debuggable=false"
  elif [ -z "$val" ]; then
    note "built manifest: debuggable attribute absent (release default is false)"
  else
    warn "could not interpret debuggable=\"$val\" — treated as not proven debuggable=true"
  fi

  # ٢ب) allowBackup — غيابها خطر حقيقي لأن الافتراضي في أندرويد هو true
  val="$(attr_value "$dump" allowBackup)"
  if is_false "$val"; then
    note "built manifest: allowBackup=false"
  elif [ -z "$val" ]; then
    printf '%s\n' "$dump" | grep -i 'application' >>"$DIAG" 2>/dev/null || true
    fail "the built manifest does not declare allowBackup=false (the Android default is true)"
  else
    printf '%s\n' "$dump" | grep -i 'allowBackup' >>"$DIAG" 2>/dev/null || true
    fail "the built bundle has allowBackup not proven false (value: \"$val\")"
  fi

  # ٢ج) الصلاحية الممنوعة
  if printf '%s' "$dump" | grep -qi 'MANAGE_EXTERNAL_STORAGE'; then
    fail "MANAGE_EXTERNAL_STORAGE is present in the built bundle manifest"
  fi
  note "built manifest: MANAGE_EXTERNAL_STORAGE absent"
fi

# ---------- ٣) مسح خام لمدخل المانيفست داخل الـAAB (AXML نصي) ----------
if command -v unzip >/dev/null 2>&1; then
  if unzip -p "$AAB" base/manifest/AndroidManifest.xml 2>/dev/null | grep -aq 'MANAGE_EXTERNAL_STORAGE'; then
    fail "MANAGE_EXTERNAL_STORAGE found in the packaged AndroidManifest of the AAB"
  fi
  note "packaged AXML: MANAGE_EXTERNAL_STORAGE absent"
else
  warn "unzip is unavailable — the raw packaged-manifest scan was skipped"
fi

# ---------- ٤) توافق صفحات 16 KB ----------
elf_tool=""
llvm_readobj=""
if command -v readelf >/dev/null 2>&1; then
  elf_tool='readelf'
elif [ -n "$sdk" ]; then
  llvm_readobj="$(pick "$sdk/ndk/*/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readobj")"
  if [ -n "$llvm_readobj" ] && [ -x "$llvm_readobj" ]; then
    elf_tool='llvm'
  fi
fi
if [ -z "$elf_tool" ]; then
  if command -v llvm-readobj >/dev/null 2>&1; then
    llvm_readobj="$(command -v llvm-readobj)"
    elf_tool='llvm'
  else
    elf_tool='objdump'
  fi
fi
note "ELF tool: $elf_tool${llvm_readobj:+ ($llvm_readobj)}"

# محاذاة كل مقاطع LOAD داخل مكتبة — تُطبع كسطر لكل مقطع
elf_alignments() {
  local lib="$1"
  case "$elf_tool" in
    readelf)
      readelf -lW "$lib" 2>/dev/null | awk '$1 == "LOAD" { print $NF }' || true
      ;;
    llvm)
      "$llvm_readobj" --program-headers "$lib" 2>/dev/null \
        | awk -F': *' '/Align:/ { print $2 }' || true
      ;;
    objdump)
      objdump -p "$lib" 2>/dev/null | awk '/^[[:space:]]*Align/ { print $2 }' || true
      ;;
  esac
}

# تحويل أي صيغة محاذاة (0x4000 أو 2**14 أو 16384) إلى عدد عشري
to_num() {
  local raw="$1"
  local v="${raw//[[:space:]]/}"
  case "$v" in
    2'**'[0-9]*) echo $((1 << ${v#2\*\*})) ;;
    0x* | 0X*) echo $((v)) ;;
    [0-9]*) echo $((v)) ;;
    *) return 1 ;;
  esac
}

so_root="$(mktemp -d 2>/dev/null || echo '')"
libs=()
if [ -n "$so_root" ] && command -v unzip >/dev/null 2>&1; then
  unzip -q -o "$AAB" 'base/lib/arm64-v8a/*.so' -d "$so_root" >/dev/null 2>&1 || true
  while IFS= read -r lib; do
    if [ -n "$lib" ]; then
      libs+=("$lib")
    fi
  done < <(find "$so_root" -name '*.so' 2>/dev/null || true)
fi

if [ "${#libs[@]}" -eq 0 ]; then
  warn "no arm64-v8a native library could be extracted from the AAB — the 16 KB page check was skipped"
else
  bad=""
  worst=0
  worst_lib=""
  align_lines=0
  for lib in "${libs[@]}"; do
    while IFS= read -r align_raw; do
      [ -n "$align_raw" ] || continue
      align_num="$(to_num "$align_raw" || echo '')"
      [ -n "$align_num" ] || continue
      align_lines=$((align_lines + 1))
      if [ "$align_num" -gt "$worst" ]; then
        worst="$align_num"
        worst_lib="$lib"
      fi
      if [ "$align_num" -lt 16384 ]; then
        bad="$lib ($align_raw)"
        break
      fi
    done < <(elf_alignments "$lib")
  done

  if [ -n "$bad" ]; then
    note "LOAD alignment violation in: $bad"
    fail "16 KB page incompatibility in the built bundle: $bad"
  fi
  if [ "$align_lines" -eq 0 ]; then
    warn "could not read any LOAD segment alignment from the ${#libs[@]} extracted library(ies) with $elf_tool — the 16 KB page check was skipped"
  else
    note "built bundle: ${#libs[@]} arm64-v8a librar(y/ies), $align_lines LOAD segment(s), lowest max-alignment seen: $worst via ${worst_lib:-?} (need >= 16384)"
  fi
fi
if [ -n "$so_root" ]; then
  rm -rf "$so_root" 2>/dev/null || true
fi

# ---------- ٥) محاذاة zip في APK الاختباري (اختياري) ----------
if [ -n "$zipalign" ] && [ -x "$zipalign" ] && [ -f "$APK" ]; then
  if "$zipalign" -h 2>&1 | grep -q -- '-P'; then
    if "$zipalign" -c -P 16 4 "$APK" >/dev/null 2>&1; then
      note "test APK: 16 KB zip alignment verified"
    else
      fail "zipalign reports a 16 KB page-alignment violation in $APK"
    fi
  else
    warn "installed zipalign has no -P flag — the APK-level 16 KB alignment check was skipped"
  fi
else
  warn "zipalign or the test APK is unavailable — the APK-level 16 KB alignment check was skipped"
fi

# ---------- ٦) توقيع APK الصارم: V1 (JAR) + V2 ----------
if [ ! -f "$APK" ]; then
  fail "built APK not found at $APK — cannot verify V1/V2 signatures"
fi
if ! command -v unzip >/dev/null 2>&1; then
  fail "unzip is unavailable — cannot inspect $APK for META-INF/MANIFEST.MF"
fi

if ! apk_entries="$(unzip -Z1 "$APK" 2>/dev/null)"; then
  fail "cannot read APK archive at $APK"
fi
if [ -z "$apk_entries" ]; then
  fail "cannot list zip entries inside $APK — the APK is missing or not a valid zip"
fi
if ! printf '%s\n' "$apk_entries" | grep -Fx 'META-INF/MANIFEST.MF' >/dev/null; then
  printf '%s\n' "$apk_entries" | head -n 30 >>"$DIAG" 2>/dev/null || true
  fail "META-INF/MANIFEST.MF is missing inside $APK — the APK has no V1 (JAR) signature"
fi
note "APK: META-INF/MANIFEST.MF present"

if [ -z "$apksigner" ]; then
  fail "apksigner not found under the Android SDK build-tools or PATH — cannot verify V1/V2 signatures"
fi
if [ ! -x "$apksigner" ]; then
  fail "apksigner at $apksigner is not executable"
fi

apksig_status=0
apksig_out="$("$apksigner" verify --verbose --min-sdk-version 21 "$APK" 2>&1)" || apksig_status=$?
if [ "$apksig_status" -ne 0 ]; then
  printf '%s\n' "$apksig_out" >>"$DIAG" 2>/dev/null || true
  printf '%s\n' "$apksig_out" | head -n 40 || true
  fail "apksigner verify --verbose --min-sdk-version 21 failed for $APK (exit $apksig_status)"
fi
if ! grep -Fx 'Verified using v1 scheme (JAR signing): true' <<<"$apksig_out" >/dev/null; then
  printf '%s\n' "$apksig_out" >>"$DIAG" 2>/dev/null || true
  fail "apksigner did not report 'Verified using v1 scheme (JAR signing): true' for $APK"
fi
if ! grep -Fx 'Verified using v2 scheme (APK Signature Scheme v2): true' <<<"$apksig_out" >/dev/null; then
  printf '%s\n' "$apksig_out" >>"$DIAG" 2>/dev/null || true
  fail "apksigner did not report 'Verified using v2 scheme (APK Signature Scheme v2): true' for $APK"
fi
note "APK signature verified: v1 scheme (JAR signing)=true, v2 scheme=true"

note "verify-built-package: OK"
exit 0
