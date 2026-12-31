#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# فحص الحزمة **المبنية فعلياً** (AAB وليس مصدر المانيفست) قبل رفعها إلى المتجر:
#   ١) debuggable=false
#   ٢) allowBackup=false
#   ٣) غياب MANAGE_EXTERNAL_STORAGE وREQUEST_INSTALL_PACKAGES (في البيان المدمج)
#   ٤) توافق صفحات 16 KB: كل مقطع LOAD في كل مكتبة arm64-v8a محاذى 0x4000
#   ٥) التحقق الإلزامي من محاذاة zip في APK باستخدام -P 16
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
# يتوقف فحص الإصدار عند غياب الأدوات أو تعذّر إثبات أي شرط.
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
  fail "unzip is unavailable — raw manifest and native-library entries cannot be inspected"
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
  dump="$("$aapt2" dump xmltree --file base/manifest/AndroidManifest.xml "$AAB" 2>/dev/null)" || dump=""
fi
# A bundle stores protobuf XML. An APK manifest cannot prove the AAB settings.
if ! grep -Eq 'E: application|<application' <<<"$dump"; then
  dump=""
  if command -v bundletool >/dev/null 2>&1; then
    dump="$(bundletool dump manifest --bundle="$AAB" --module=base)" || fail "bundletool could not decode AAB manifest"
  elif [ "${GITHUB_ACTIONS:-}" = true ]; then
    jar="${RUNNER_TEMP:?}/bundletool-all-1.18.3.jar"
    curl -fsSL --retry 3 https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar -o "$jar" || fail "bundletool download failed"
    echo "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29  $jar" | sha256sum -c - || fail "bundletool checksum mismatch"
    dump="$(java -jar "$jar" dump manifest --bundle="$AAB" --module=base)" || fail "cannot decode AAB manifest"
  elif [ -x "$apkanalyzer" ]; then
    dump="$("$apkanalyzer" manifest print "$AAB" 2>/dev/null)" || dump=""
  fi
fi
if ! grep -Eq 'E: application|<application' <<<"$dump"; then
  fail "cannot verify the AAB manifest"
else
  note "----- manifest head -----"
  printf '%s\n' "$dump" | head -n 25 >>"$DIAG" 2>/dev/null || true
  # `|| true` هنا ضرورية: مع pipefail قد يُقتل printf بـSIGPIPE عندما يغلق head الأنبوب
  # مبكراً، فيُسقط -e السكربت بلا سبب حقيقي — وهو نفس نمط العطل الذي نُصلحه.
  printf '%s\n' "$dump" | head -n 25 || true

  # قارئ خاصية من مخرج المانيفست — يعيد فراغاً بدل الفشل عند غيابها
  attr_value() {
    if grep -q '<application' <<<"$1"; then
      grep -oE ":${2}=\"[^\"]*\"" <<<"$1" | cut -d '"' -f 2 || true
    else
      grep -i ":$2" <<<"$1" | sed 's/.*=//' | tr -d '"[:space:]' || true
    fi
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
    fail "could not interpret debuggable=$val"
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

  # ٢ج) الصلاحيات الممنوعة
  for permission in MANAGE_EXTERNAL_STORAGE REQUEST_INSTALL_PACKAGES; do
    if grep -qi "$permission" <<<"$dump"; then
      fail "$permission is present in the built bundle manifest"
    fi
    note "built manifest: $permission absent"
  done
fi

# Check the actual raw entry too. Consume all bytes so pipefail catches extraction errors.
raw_scan="$(unzip -p "$AAB" base/manifest/AndroidManifest.xml | LC_ALL=C awk '
  /MANAGE_EXTERNAL_STORAGE|REQUEST_INSTALL_PACKAGES/ { forbidden=1 }
  END { if (NR == 0) exit 1; print forbidden+0 }
')" || fail "cannot read packaged manifest"
[ "$raw_scan" = 0 ] || fail "restricted storage or install permission found in the packaged AndroidManifest of the AAB"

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
      readelf -lW "$lib" 2>/dev/null | awk '$1 == "LOAD" { print $NF }'
      ;;
    llvm)
      "$llvm_readobj" --program-headers "$lib" 2>/dev/null \
        | awk '/Type:/ { load = /PT_LOAD/ } load && /Alignment:|Align:/ { print $NF }'
      ;;
    objdump)
      objdump -p "$lib" 2>/dev/null | awk '$1 == "LOAD" { print $NF }'
      ;;
  esac
}

# تحويل أي صيغة محاذاة (0x4000 أو 2**14 أو 16384) إلى عدد عشري
to_num() {
  local raw="$1"
  local v="${raw//[[:space:]]/}"
  if [[ "$v" =~ ^2\*\*([0-9]{1,2})$ ]] && (( 10#${BASH_REMATCH[1]} < 63 )); then
    echo $((1 << 10#${BASH_REMATCH[1]}))
  elif [[ "$v" =~ ^0[xX][0-9a-fA-F]{1,15}$ ]]; then
    echo $((v))
  elif [[ "$v" =~ ^[0-9]{1,18}$ ]]; then
    echo $((10#$v))
  else
    return 1
  fi
}

so_root="$(mktemp -d 2>/dev/null || echo '')"
libs=()
if [ -n "$so_root" ] && command -v unzip >/dev/null 2>&1; then
  unzip -q -o "$AAB" 'base/lib/arm64-v8a/*.so' -d "$so_root" >/dev/null 2>&1 || fail "native extraction failed"
  while IFS= read -r lib; do
    if [ -n "$lib" ]; then
      libs+=("$lib")
    fi
  done < <(find "$so_root" -name '*.so' 2>/dev/null || true)
fi

if [ "${#libs[@]}" -eq 0 ] || [ "${#libs[@]}" != "$so_entries" ]; then
  fail "cannot verify all arm64-v8a native libraries"
else
  bad=""
  worst=0
  worst_lib=""
  align_lines=0
  for lib in "${libs[@]}"; do
    segments="$(elf_alignments "$lib")" || fail "ELF inspection failed for $lib"
    [ -n "$segments" ] || fail "missing LOAD segments for $lib"
    while IFS= read -r align_raw; do
      align_num="$(to_num "$align_raw")" || fail "unreadable LOAD alignment for $lib"
      align_lines=$((align_lines + 1))
      if [ "$worst" -eq 0 ] || [ "$align_num" -lt "$worst" ]; then
        worst="$align_num"
        worst_lib="$lib"
      fi
      if [ "$align_num" -lt 16384 ]; then
        bad="$lib ($align_raw)"
        break
      fi
    done <<<"$segments"
  done

  if [ -n "$bad" ]; then
    note "LOAD alignment violation in: $bad"
    fail "16 KB page incompatibility in the built bundle: $bad"
  fi
  note "built bundle: ${#libs[@]} libraries, $align_lines LOAD segments, minimum alignment: $worst via ${worst_lib:-?}"
fi
if [ -n "$so_root" ]; then
  rm -rf "$so_root" 2>/dev/null || true
fi

# ---------- ٥) محاذاة zip في APK ----------
[ -f "$APK" ] && [ -x "$zipalign" ] || fail "zipalign or release APK unavailable"
"$zipalign" -c -P 16 -v 4 "$APK" >>"$DIAG" 2>&1 || fail "cannot verify 16 KB APK alignment"
note "release APK: 16 KB zip alignment verified"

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

# jarsigner may exit successfully for an unsigned archive, so require its
# positive verification result. Android release certificates can be self-signed.
command -v jarsigner >/dev/null 2>&1 || fail "jarsigner is unavailable"
aab_sig="$(jarsigner -J-Duser.language=en -J-Duser.country=US -verify "$AAB" 2>&1)" || fail "jarsigner could not verify the release AAB"
if ! grep -Fxq 'jar verified.' <<<"$aab_sig" || grep -Eiq 'unsigned entries|treated as unsigned' <<<"$aab_sig"; then
  fail "release AAB is unsigned or contains unsigned entries"
fi
note "AAB JAR signature verified"

note "verify-built-package: OK"
exit 0
