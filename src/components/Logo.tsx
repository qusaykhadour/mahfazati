/**
 * Logo — جسر توافق (v3.7.1).
 *
 * الهندسة الفعلية للشعار انتقلت إلى `src/components/BrandLogo.tsx` (درع زمردي
 * بإطار ذهبي يطابق أيقونة التطبيق). هذا الملف يعيد تصديره بالاسمين حتى لا
 * ينكسر أي استيراد قائم من `./Logo` أو `../components/Logo`:
 *
 *   import { Logo } from './Logo';        // يعمل — نفس المكوّن
 *   import { BrandLogo } from './Logo';   // يعمل
 *
 * لا تعد بإضافة هندسة رسم هنا: مصدر الشعار واحد فقط (BrandLogo.tsx).
 */
export { BrandLogo as Logo, BrandLogo } from './BrandLogo';
