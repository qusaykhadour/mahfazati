/**
 * إضافة `expo-build-properties` لقواعد استخراج البيانات — WS-B
 *
 * هيكل `no-op` مبدئياً — يُنفّذ المنع الفعلي في WS-B.
 * يمنع استخراج ملفات `.mfz` و `.db` من النسخ الاحتياطية للجهاز/السحابة.
 */

module.exports = function withDataExtractionRules(config) {
  // لا تعديل حالي — مجرد هيكل للربط
  // TODO: WS-B - إضافة قواعد منع الاستخراج لـ iOS/Android
  return config;
};