# Changelog

## 2.0.0 — 2026-11-24

### Security
- Strengthened local key derivation: new fallback seeds now use 10,000 PBKDF2 rounds (previously 1,000). The rounds count is stored alongside the seed, so existing encrypted data remains fully readable.
- Documented that `pbkdf2Hex`/`hmacSha256Hex` are a custom PRF built on expo-crypto's UTF-8 digest (kept stable on purpose; changing them would break decryption of old data).

### CI & Quality
- New GitHub Actions workflow: TypeScript typecheck + Jest unit tests on every push/PR, debug APK artifact via `expo prebuild` + Gradle, unsigned release APK on `v*` tags.
- 23 unit tests for `src/lib/money.ts` (digit normalization, minor-unit math, currency conversion) and `src/lib/crypt.ts` (hex utils, HMAC/PBKDF2 consistency, tamper detection, legacy-seed compatibility).

### Docs
- `docs/ai-system/`: the 10 engineering-constitution prompt files adapted from the original Kotlin/Compose edition to this project's Expo/TypeScript stack, with a reader guide.
- README: CI badge.
