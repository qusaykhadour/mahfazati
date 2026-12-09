import React from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/**
 * BrandLogo — شعار «محفظتي» داخل الواجهة، بنفس هندسة أيقونة التطبيق
 * (assets/icon.png) لكن بترتيب ألوان v3.7.1 «Royal Emerald»:
 *   درع زمردي عميق #0B1914 + إطار ذهبي سميك #D4AF37 + لوح داخلي أغمق
 *   + محفظة ذهبية متدرّجة (#F5D061 → #D4AF37) بإبزيم.
 *
 * - الخلفية **شفافة تماماً**: لا مستطيل ولا تدرّج خلف العلامة، لذلك تظهر
 *   على بطاقة بيضاء (#FFFFFF) وعلى خلفية زمردية داكنة بلا هالة غريبة.
 * - المسارات منقولة كما هي من `Logo.tsx` القديم (نفس القماشة 1024×1024
 *   ونفس مركز الارتكاز 561) حتى لا يختلف الشعار عن الأيقونة.
 * - معرّفات التدرّجات مشتقّة من `useId` (مع تنظيف المحارف غير المسموحة في
 *   SVG id) لأن تكرار الشعار في الشاشة نفسها بتدرّجين بنفس الـid يجعل
 *   المتصفّح/المحرّك يستخدم أول تعريف فقط، فتظهر نسخة بلون نسخة أخرى.
 *
 * استيراد: `import { BrandLogo } from './BrandLogo'` (داخل components)
 * أو `import { BrandLogo } from '../components/BrandLogo'`.
 * `import { Logo } from './Logo'` يبقى يعمل (يعيد تصدير هذا المكوّن).
 */

const SHIELD = 'M188 250 H836 V500 C836 672 664 800 512 872 C360 800 188 672 188 500 Z';
const SHIELD_INNER = 'M240 302 H784 V496 C784 646 640 752 512 814 C384 752 240 646 240 496 Z';
const MOTIF = 'translate(512 512) scale(1.05) translate(-512 -561)';

/** إطار الدرع الذهبي (سماكة ظاهرة 30/1024 ≈ 2.9% من العرض) */
const GOLD_FRAME = '#D4AF37';
/** حدّ داكن يمنح الذهب تعريفاً على الخلفية البيضاء */
const GOLD_EDGE = '#8C6D1F';

function useLogoIds() {
  const raw = React.useId();
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '') || 'x';
  return React.useMemo(
    () => ({
      gold: `mh-gold-${safe}`,
      plate: `mh-plate-${safe}`,
      shield: `mh-shield-${safe}`,
    }),
    [safe]
  );
}

export function BrandLogo({
  size = 72,
  withBackground,
}: {
  size?: number;
  /** للتوافق فقط مع `Logo` القديم — لا يُرسم أي خلفية في هذا الشعار */
  withBackground?: boolean;
}) {
  // مُبقى في التوقيع حتى لا يتعطّل أي استدعاء قائم (‎<Logo withBackground={false} />)
  void withBackground;
  const ids = useLogoIds();

  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Defs>
        <LinearGradient id={ids.gold} x1="0.15" y1="0" x2="0.85" y2="1">
          <Stop offset="0" stopColor="#F5D061" />
          <Stop offset="0.45" stopColor="#E5C24F" />
          <Stop offset="1" stopColor="#D4AF37" />
        </LinearGradient>
        <LinearGradient id={ids.plate} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor="#0C231C" />
          <Stop offset="1" stopColor="#07130F" />
        </LinearGradient>
        <LinearGradient id={ids.shield} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor="#14342A" />
          <Stop offset="0.55" stopColor="#0B1914" />
          <Stop offset="1" stopColor="#061009" />
        </LinearGradient>
      </Defs>

      <G transform={MOTIF}>
        {/* الدرع الزمردي بإطار ذهبي سميك — هوية v3.7.1 */}
        <Path
          d={SHIELD}
          fill={`url(#${ids.shield})`}
          stroke={GOLD_FRAME}
          strokeWidth={30}
          strokeLinejoin="round"
        />
        {/* اللوح الداخلي الغائر (أغمق من الدرع) */}
        <Path
          d={SHIELD_INNER}
          fill={`url(#${ids.plate})`}
          stroke={GOLD_EDGE}
          strokeWidth={7}
          strokeOpacity={0.75}
          strokeLinejoin="round"
        />
        {/* المحفظة الذهبية */}
        <Rect
          x={352}
          y={444}
          width={320}
          height={212}
          rx={48}
          fill={`url(#${ids.gold})`}
          stroke={GOLD_EDGE}
          strokeWidth={9}
        />
        {/* شقّ البطاقة داخل المحفظة */}
        <Rect x={396} y={518} width={160} height={13} rx={6.5} fill={GOLD_EDGE} fillOpacity={0.45} />
        {/* الإبزيم: حلقة ذهبية بقاعدة زمردية */}
        <Circle cx={630} cy={550} r={38} fill={`url(#${ids.plate})`} stroke={GOLD_EDGE} strokeWidth={9} />
        <Circle cx={630} cy={550} r={15} fill={`url(#${ids.gold})`} />
      </G>
    </Svg>
  );
}
