import React from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/**
 * شعار التطبيق داخل الواجهة — نفس هندسة أيقونة المشغّل بالضبط (assets/icon.png):
 * نفس مسارات الدرع والمحفظة ونفس تدرّجات الزمرد والذهب، مرسومة هنا كـ SVG
 * حتى لا يختلف شعار الشاشة عن أيقونة التطبيق.
 *
 * مركز الشعار العمودي في القماشة هو 561 (الدرع 250→872)، لذا نُحجّم حول
 * (512, 512) ثم نُرجع نقطة الارتكاز إلى المركز البصري للقماشة.
 */
const SHIELD = 'M188 250 H836 V500 C836 672 664 800 512 872 C360 800 188 672 188 500 Z';
const SHIELD_INNER = 'M240 302 H784 V496 C784 646 640 752 512 814 C384 752 240 646 240 496 Z';
const MOTIF = 'translate(512 512) scale(1.05) translate(-512 -561)';

export function Logo({ size = 72, withBackground = true }: { size?: number; withBackground?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Defs>
        <LinearGradient id="mhBg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#0B1914" />
          <Stop offset="0.55" stopColor="#0C2019" />
          <Stop offset="1" stopColor="#0F2A22" />
        </LinearGradient>
        <RadialGradient id="mhGlow" cx="22%" cy="12%" r="72%">
          <Stop offset="0" stopColor="#F5D061" stopOpacity={0.2} />
          <Stop offset="0.55" stopColor="#D4AF37" stopOpacity={0.07} />
          <Stop offset="1" stopColor="#D4AF37" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id="mhGold" x1="0.15" y1="0" x2="0.85" y2="1">
          <Stop offset="0" stopColor="#F5D061" />
          <Stop offset="0.45" stopColor="#E5C24F" />
          <Stop offset="1" stopColor="#D4AF37" />
        </LinearGradient>
        <LinearGradient id="mhPlate" x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor="#0C231C" />
          <Stop offset="1" stopColor="#07130F" />
        </LinearGradient>
      </Defs>

      {/* خلفية الزمرد العميقة + توهج ذهبي خفيف أعلى اليسار */}
      {withBackground ? (
        <>
          <Rect width="1024" height="1024" fill="url(#mhBg)" />
          <Rect width="1024" height="1024" fill="url(#mhGlow)" />
        </>
      ) : null}

      <G transform={MOTIF}>
        {/* الدرع الذهبي */}
        <Path d={SHIELD} fill="url(#mhGold)" stroke="#8C6D1F" strokeWidth={12} strokeLinejoin="round" />
        {/* اللوح الداخلي الغائر */}
        <Path
          d={SHIELD_INNER}
          fill="url(#mhPlate)"
          stroke="#8C6D1F"
          strokeWidth={7}
          strokeOpacity={0.75}
          strokeLinejoin="round"
        />
        {/* المحفظة */}
        <Rect
          x={352}
          y={444}
          width={320}
          height={212}
          rx={48}
          fill="url(#mhGold)"
          stroke="#8C6D1F"
          strokeWidth={9}
        />
        {/* شقّ البطاقة */}
        <Rect x={396} y={518} width={160} height={13} rx={6.5} fill="#8C6D1F" fillOpacity={0.45} />
        {/* الإبزيم */}
        <Circle cx={630} cy={550} r={38} fill="url(#mhPlate)" stroke="#8C6D1F" strokeWidth={9} />
        <Circle cx={630} cy={550} r={15} fill="url(#mhGold)" />
      </G>
    </Svg>
  );
}
