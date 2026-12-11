#!/usr/bin/env bash
# verify-android-ndk.sh — make the Android NDK usable BEFORE Gradle runs.
#
# Why this exists: GitHub's ubuntu runner image sometimes ships a
# half-extracted NDK directory, e.g. /usr/local/lib/android/sdk/ndk/27.1.12297006
# containing no `source.properties`. AGP then aborts the build with:
#     [CXX1101] NDK at ... did not have a source.properties file
# Deleting the broken directory is not enough on its own: the revision that the
# generated project asks for must then be installed through `sdkmanager` and
# proven complete (source.properties + CMake toolchain file + a runnable clang)
# before `./gradlew` is allowed to start.
#
# Usage:  bash scripts/verify-android-ndk.sh [ndk-version]
#
# Environment:
#   ANDROID_SDK_ROOT | ANDROID_HOME   SDK root (default /usr/local/lib/android/sdk)
#   MAHFAZATI_NDK_VERSION             force the NDK revision
#   MAHFAZATI_NDK_SDKMANAGER          explicit sdkmanager binary
#   MAHFAZATI_NDK_INSTALL=0           never install; fail if the NDK is missing
#
# Safe by construction: it only ever deletes directories directly under
# <sdk>/ndk, and refuses to run at all when the computed NDK root does not end
# with `/ndk` (no chance of `rm -rf` on a wider path).

set -uo pipefail

# Expo SDK 58 `expo-root-project` default (node_modules/expo-modules-autolinking
# ExpoRootProjectPlugin.kt: versionCatalogs.getVersionOrDefault("ndkVersion",
# "27.1.12297006")). Used only when the generated Gradle files do not pin one.
DEFAULT_NDK_VERSION="27.1.12297006"

fail() { echo "::error::$1"; exit 1; }
note() { echo "::notice::$1"; }
warn() { echo "::warning::$1"; }

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/usr/local/lib/android/sdk}}"
[ -n "$SDK_ROOT" ] || fail "neither ANDROID_SDK_ROOT nor ANDROID_HOME is set"
NDK_ROOT="${SDK_ROOT%/}/ndk"

case "$NDK_ROOT" in
  */ndk) ;;
  *) fail "refusing to run: the computed NDK root is not <sdk>/ndk ($NDK_ROOT)" ;;
esac

# ---------------------------------------------------------------------------
# 1) Which NDK revision does this project actually need?
# ---------------------------------------------------------------------------
detect_requested_ndk() {
  local file found=""
  for file in \
    android/gradle.properties \
    android/build.gradle \
    android/app/build.gradle \
    android/gradle/libs.versions.toml; do
    [ -f "$file" ] || continue
    # `ndkVersion = "27.1.12297006"`, `ndkVersion "27.1.12297006"`,
    # `ndkVersion=27.1.12297006` and the TOML `ndkVersion = "..."` form.
    found="$(grep -hoE 'ndkVersion[^0-9]{0,12}[0-9]+\.[0-9]+\.[0-9]+' "$file" 2>/dev/null \
      | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1 || true)"
    if [ -n "$found" ]; then
      echo "$found"
      return 0
    fi
  done
  echo "$DEFAULT_NDK_VERSION"
}

VERSION="${1:-${MAHFAZATI_NDK_VERSION:-$(detect_requested_ndk)}}"
case "$VERSION" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) fail "unusable NDK revision: '$VERSION'" ;;
esac

echo "Android SDK root : $SDK_ROOT"
echo "NDK root         : $NDK_ROOT"
echo "required NDK     : $VERSION"

# ---------------------------------------------------------------------------
# 2) Completeness test: source.properties alone is not enough — a directory
#    can carry it while the toolchain payload is still half-extracted.
# ---------------------------------------------------------------------------
ndk_is_complete() {
  local dir="$1"
  local clang
  [ -d "$dir" ] || return 1
  [ -f "$dir/source.properties" ] || return 1
  grep -q '^Pkg.Revision' "$dir/source.properties" 2>/dev/null || return 1
  [ -f "$dir/build/cmake/android.toolchain.cmake" ] || return 1
  clang="$(ls "$dir"/toolchains/llvm/prebuilt/*/bin/clang 2>/dev/null | head -n 1 || true)"
  [ -n "$clang" ] && [ -x "$clang" ] || return 1
  return 0
}

# ---------------------------------------------------------------------------
# 3) Delete every broken/partial NDK directory (the actual [CXX1101] cause)
# ---------------------------------------------------------------------------
if [ -d "$NDK_ROOT" ]; then
  removed=0
  for dir in "$NDK_ROOT"/*; do
    [ -d "$dir" ] || continue
    name="$(basename "$dir")"
    if ndk_is_complete "$dir"; then
      echo "· usable NDK directory: $name"
    else
      warn "removing incomplete NDK directory: $dir (missing source.properties or toolchain payload)"
      rm -rf -- "$dir" || fail "cannot remove the broken NDK directory $dir"
      removed=$((removed + 1))
    fi
  done
  [ "$removed" -eq 0 ] || note "removed $removed incomplete NDK director(ies)"
else
  echo "· no NDK directory yet: $NDK_ROOT"
fi

# ---------------------------------------------------------------------------
# 4) Install the required revision through sdkmanager when it is not there
# ---------------------------------------------------------------------------
find_sdkmanager() {
  local candidate
  if [ -n "${MAHFAZATI_NDK_SDKMANAGER:-}" ]; then
    [ -x "$MAHFAZATI_NDK_SDKMANAGER" ] || return 1
    echo "$MAHFAZATI_NDK_SDKMANAGER"
    return 0
  fi
  for candidate in \
    "$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" \
    "$SDK_ROOT/cmdline-tools/bin/sdkmanager" \
    "$SDK_ROOT/tools/bin/sdkmanager"; do
    if [ -x "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done
  if command -v sdkmanager >/dev/null 2>&1; then
    command -v sdkmanager
    return 0
  fi
  return 1
}

TARGET="$NDK_ROOT/$VERSION"
if ! ndk_is_complete "$TARGET"; then
  if [ "${MAHFAZATI_NDK_INSTALL:-1}" = "0" ]; then
    fail "Android NDK $VERSION is missing or incomplete and MAHFAZATI_NDK_INSTALL=0 forbids installing it"
  fi
  SDKMANAGER="$(find_sdkmanager)" || fail "sdkmanager not found under $SDK_ROOT (looked in cmdline-tools/latest/bin, cmdline-tools/bin, tools/bin and PATH)"
  echo "sdkmanager      : $SDKMANAGER"
  # Licences are already accepted on the runner image; this keeps a fresh image working.
  yes 2>/dev/null | "$SDKMANAGER" --sdk_root="$SDK_ROOT" --licenses >/dev/null 2>&1 || true

  attempt=1
  while true; do
    echo "installing ndk;$VERSION (attempt $attempt of 3)"
    if "$SDKMANAGER" --sdk_root="$SDK_ROOT" --install "ndk;$VERSION"; then
      break
    fi
    if [ "$attempt" -ge 3 ]; then
      fail "sdkmanager failed to install ndk;$VERSION after 3 attempts"
    fi
    attempt=$((attempt + 1))
    sleep 10
  done
fi

# ---------------------------------------------------------------------------
# 5) Prove the toolchain really runs — a directory that exists is not a NDK
# ---------------------------------------------------------------------------
ndk_is_complete "$TARGET" || fail "Android NDK $VERSION is still incomplete at $TARGET after repair (no source.properties, no android.toolchain.cmake or no clang)"

CLANG="$(ls "$TARGET"/toolchains/llvm/prebuilt/*/bin/clang 2>/dev/null | head -n 1 || true)"
[ -n "$CLANG" ] || fail "no clang binary under $TARGET/toolchains/llvm/prebuilt/*/bin"
"$CLANG" --version >/dev/null 2>&1 || fail "the NDK clang binary at $CLANG cannot run — the toolchain is broken"

echo "· NDK source.properties:"
grep -E '^(Pkg.Revision|Pkg.Desc)' "$TARGET/source.properties" || true
echo "· clang: $("$CLANG" --version 2>/dev/null | head -n 1)"
echo "Android NDK $VERSION is complete and ready for Gradle (${CLANG})."
