import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeLockAvailability } from '../lock-guard';

/**
 * v3.7.2 — عقد «قفل التطبيق برمز PIN مستقل تماماً عن البصمة».
 *
 * العطل الأصلي: شاشة الإعدادات كانت تحسب `canLock = biometric.enrolled || pinSet`
 * فجهاز بلا بصمة (أو بصمته معطّلة/غير مسجّلة) لا يستطيع تأمين تطبيقه إطلاقاً،
 * على الرغم من أن `expo-local-authentication.hasHardwareAsync()` لا علاقة لها
 * بصلاحية رمز PIN. الإصلاح: دالة عقد واحدة (`computeLockAvailability`) تُعيد
 * `canSetPin` و`canEnableLock` صحيحتين دائماً على كل جهاز، والبصمة تبقى خياراً
 * ثانوياً وحده `biometricOffered` يتأثر بتوفّرها.
 *
 * الاختبار الأول يثبت الحالة التي كسرت التطبيق فعلياً (Redmi Pad 2 بلا بصمة)،
 * والثاني فحص بنيوي على نصّ المصدر يمنع رجوع الشرط القديم إلى أي شاشة.
 */

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

/** أنماط الحجب القديمة: أي عودة لها تعني أن PIN صار رهينة البصمة من جديد */
const FORBIDDEN_GATES = [
  { name: 'canLock =', pattern: /canLock\s*=/ },
  { name: 'biometric.enrolled ||', pattern: /biometric\.enrolled\s*\|\|/ },
  { name: 'enrolled || … pinSet', pattern: /enrolled\s*\|\|[^\n]{0,60}pinSet/ },
  { name: 'biometric.available ||', pattern: /biometric\.available\s*\|\|/ },
];

describe('computeLockAvailability — الجهاز بلا بصمة يقدر يضبط رمز PIN ويشغّل القفل', () => {
  it('بلا بصمة أصلاً: canSetPin وcanEnableLock صحيحتان والبصمة غير معروضة', () => {
    const r = computeLockAvailability({
      biometricAvailable: false,
      biometricEnrolled: false,
      pinSet: false,
    });
    expect(r.canSetPin).toBe(true);
    expect(r.canEnableLock).toBe(true);
    expect(r.biometricOffered).toBe(false);
  });

  it('بصمة موجودة ومسجّلة: تُعرض كخيار ثانوي، وPIN يبقى متاحاً', () => {
    const r = computeLockAvailability({
      biometricAvailable: true,
      biometricEnrolled: true,
      pinSet: false,
    });
    expect(r).toEqual({ canSetPin: true, canEnableLock: true, biometricOffered: true });
  });

  it('بصمة موجودة لكن غير مسجّلة: لا تُعرض، ولا تمنع ضبط الرمز ولا تفعيل القفل', () => {
    const r = computeLockAvailability({
      biometricAvailable: true,
      biometricEnrolled: false,
      pinSet: false,
    });
    expect(r.biometricOffered).toBe(false);
    expect(r.canSetPin).toBe(true);
    expect(r.canEnableLock).toBe(true);
  });

  it('pinSet: true لا يغيّر العقد: الرمز والقفل صحيحان، والبصمة تبقى قراراً مستقلاً', () => {
    const noBio = computeLockAvailability({
      biometricAvailable: false,
      biometricEnrolled: false,
      pinSet: true,
    });
    const withBio = computeLockAvailability({
      biometricAvailable: true,
      biometricEnrolled: true,
      pinSet: true,
    });
    expect(noBio).toEqual({ canSetPin: true, canEnableLock: true, biometricOffered: false });
    expect(withBio).toEqual({ canSetPin: true, canEnableLock: true, biometricOffered: true });
  });

  it('قيم فاسدة أو غائبة لا تُعلن توفّر بصمة ولا تحجب القفل', () => {
    const garbage = computeLockAvailability({
      biometricAvailable: undefined as unknown as boolean,
      biometricEnrolled: 'yes' as unknown as boolean,
      pinSet: false,
    });
    expect(garbage.biometricOffered).toBe(false);
    expect(garbage.canSetPin).toBe(true);
    expect(garbage.canEnableLock).toBe(true);
  });

  it('كل تركيبات المدخلات تُبقي canSetPin/canEnableLock صحيحتين (لا حالة تُقفل المستخدم خارج تطبيقه)', () => {
    for (const biometricAvailable of [false, true]) {
      for (const biometricEnrolled of [false, true]) {
        for (const pinSet of [false, true]) {
          const r = computeLockAvailability({ biometricAvailable, biometricEnrolled, pinSet });
          expect({ biometricAvailable, biometricEnrolled, pinSet, canSetPin: r.canSetPin }).toEqual({
            biometricAvailable,
            biometricEnrolled,
            pinSet,
            canSetPin: true,
          });
          expect(r.canEnableLock).toBe(true);
          expect(r.biometricOffered).toBe(biometricAvailable && biometricEnrolled);
        }
      }
    }
  });
});

describe('فحص نصّ المصدر: لا شاشة تربط القفل بتسجيل البصمة', () => {
  const screens = ['src/components/LockGate.tsx', 'src/app/settings.tsx'];

  it.each(screens)('%s لا يحمل نمط الحجب القديم ولا يحسب canLock يدوياً', (relativePath) => {
    const source = readSource(relativePath);
    expect(source.length).toBeGreaterThan(1000);
    const found = FORBIDDEN_GATES.filter((gate) => gate.pattern.test(source)).map((gate) => gate.name);
    expect({ file: relativePath, found }).toEqual({ file: relativePath, found: [] });
  });

  it('شاشة الإعدادات ما زالت تعرض مفتاح قفل التطبيق (الإصلاح لم يحذف الوظيفة)', () => {
    const source = readSource('src/app/settings.tsx');
    expect(source).toContain('lockEnabled');
  });
});
