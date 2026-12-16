import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { AppIcon } from './AppIcon';
import { inkHero } from '../theme/design-tokens';
import { useAppLayout } from './ui';
import { useI18n } from '../lib/i18n';
import { shouldShowPrivacyCover } from '../lib/lock-guard';

/**
 * ستارة الخصوصية الفورية — طبقة معتمة تغطي التطبيق كله لحظة خروجه من الواجهة.
 *
 * الهدف: منع «لقطة شاشة النظام» (Recents / Task switcher) من حفظ صورة المحتوى
 * المالي، ومنع أي ظهور لجزء من الشاشة أثناء تبديل التطبيقات. الستارة تظهر عند
 * `inactive` و`background` وتزول عند `active`.
 *
 * قرار التصميم — الاستماع الذاتي (خيار أ):
 *  - المكوّن يستمع إلى `AppState` بنفسه ويحوّل النتيجة إلى قيمة منطقية واحدة،
 *    ولا يشارك في أي قرار قفل: لا `decideAppStateEvent` ولا `isBiometricWindow`.
 *    لذلك لا يمكن أن «يتصارع» مع فترة السماح الحيوية إطلاقاً — ظهور الستارة
 *    أثناء نافذة البصمة النظامية مقصود ومطلوب (النافذة تظهر فوق الستارة).
 *  - لا يوجد مستمع ثانٍ للحارس: مستمع `LockGate` يبقى الوحيد الذي يقرّر القفل،
 *    ومستمع الستارة يقرّر العرض فقط. الطبقة بصرية ولا تُغني أبداً عن إعادة القفل.
 *  - `setVisible` يُستدعى **متزامناً** داخل المستمع (بلا مؤقت ولا حركة) لأن الهدف
 *    هو التغطية قبل أن يأخذ النظام لقطة الشاشة.
 *  - قراءة `AppState.currentState` عند أول تركيب تغطي الإقلاع البارد الذي يبدأ
 *    أصلاً في الخلفية، فتكون الستارة ظاهرة من أول تصيير بلا وميض محتوى.
 *
 * الاستعمال في `src/app/_layout.tsx`: تُركّب آخر عنصر في حاوية الجذر (فوق بوابة
 * القفل وشاشة البداية وشريط التراجع) بـ`zIndex/elevation` ٩٠٠٠.
 */

/**
 * خطّاف الحالة: هل يجب إظهار ستارة الخصوصية الآن؟
 *
 * كل المنطق القابل للاختبار في `shouldShowPrivacyCover` داخل وحدة الحارس النقية،
 * والخطّاف هنا غلاف React رقيق فقط (استماع + حالة). كان بإمكاننا وضع المستمع
 * داخل المكوّن نفسه، لكن تثبيت التوقيع `{ visible }` يجعل المكوّن عرضاً خالصاً
 * قابلاً للاختبار ولإعادة الاستعمال، ويُبقي الحقيقة الواحدة في الجذر.
 */
export function usePrivacyCoverVisible(): boolean {
  // القيمة الأولية متزامنة: إقلاع بارد في الخلفية ⇒ الستارة ظاهرة من أول تصيير
  // (`currentState` قد تكون null قبل أول حدث نظام — نمرّر سلسلة فارغة فتُعامَل كحالة غير معروفة)
  const [visible, setVisible] = useState<boolean>(() =>
    shouldShowPrivacyCover(AppState.currentState ?? '')
  );

  useEffect(() => {
    let subscription: { remove: () => void } | null = null;
    try {
      subscription = AppState.addEventListener('change', (state) => {
        // متزامن عن قصد: لا مؤقت ولا حركة — التغطية قبل لقطة النظام
        setVisible(shouldShowPrivacyCover(state));
      });
    } catch {
      // بيئة لا توفّر AppState (اختبارات): نبقى على القيمة الأولية، بلا انهيار
      subscription = null;
    }
    return () => {
      subscription?.remove();
    };
  }, []);

  return visible;
}

export function PrivacyOverlay({ visible }: { visible: boolean }) {

  const { t } = useI18n();
  const layout = useAppLayout();

  // غير ظاهرة ⇒ لا شيء في الشجرة إطلاقاً (لا طبقة شفافة تُحجب اللمس بلا سبب)
  if (!visible) return null;

  return (
    // بلا `pointerEvents` مرخَّى عن قصد: الطبقة تلتقط كل لمس فلا يبقى أي ثقب
    // تفاعلي ظاهر خلال تغطيتها. لا حركة ولا شفافية جزئية: خلفية معتمة كاملة.
    <View
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        {
          direction: layout.dir,
          backgroundColor: inkHero.surface,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 19,
          padding: 24,
          zIndex: 9000,
          elevation: 9000,
        },
      ]}
    >
      <AppIcon name="lock-keyhole" size={88} color={inkHero.ink} />
      <Text
        style={{
          color: inkHero.ink,
          fontSize: 30,
          fontWeight: '900',
          ...layout.textStyle,
          textAlign: 'center',
        }}
      >
        {t('privacy.coverTitle')}
      </Text>
      <Text
        style={{
          color: inkHero.secondary,
          fontSize: 13,
          ...layout.textStyle,
          textAlign: 'center',
        }}
      >
        {t('privacy.coverBody')}
      </Text>
    </View>
  );
}
