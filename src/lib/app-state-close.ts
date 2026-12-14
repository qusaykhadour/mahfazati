// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🪟 v3.9.2 — إغلاق أي نافذة منبثقة عند خروج التطبيق من الواجهة.
 *
 * العطل الذي يُصلحه: النوافذ المنبثقة في React Native (`Modal`) نافذة أصلية منفصلة
 * فوق شجرة `Activity`. فعند خروج التطبيق (خلفية/حواف) قد تبقى النافذة مركَّبة فوق
 * شاشة القفل عند العودة:
 *  - خطر أمني: حقل رمز `PIN` أو معاينة كشف مالي يظهر فوق بوابة القفل.
 *  - عطل بصري: نافذة `Dialog` معلّقة مع `FLAG_SECURE` على أندرويد 14/15 تُنتج
 *    سطحاً أسود (`NO_SURFACE`) يجمّد `MainActivity` حتى إعادة الرسم.
 *
 * الحل: خطّاف واحد يستمع إلى `AppState` ويُغلق النافذة فور أول إشارة خروج
 * (`inactive` أو `background`) — طريقة واحدة في كل النوافذ، بلا تكرار ولا مؤقتات.
 * الاستماع ذاتي (لا حالة عامة) ويسقط بهدوء في بيئة الاختبار.
 */
import React from 'react';
import { AppState } from 'react-native';

/**
 * @param onLeave يُستدعى مرة واحدة عند أول انتقال بعيداً عن `active`
 * @param enabled تعطيل الاستماع حين لا تكون النافذة مفتوحة
 */
export function useCloseOnAppStateLoss(onLeave: () => void, enabled = true): void {
  const handler = React.useRef(onLeave);
  React.useEffect(() => {
    handler.current = onLeave;
  }, [onLeave]);

  React.useEffect(() => {
    if (!enabled) return undefined;
    let subscription: { remove: () => void } | null = null;
    try {
      subscription = AppState.addEventListener('change', (state) => {
        // القيمة غير المعروفة تُهمل: لا نُغلق نافذة بناءً على حالة لم نفهمها
        if (state !== 'active' && state !== 'unknown') {
          try {
            handler.current();
          } catch {
            // فشل الإغلاق لا يكسر المستمع — القفل وطبقاته تتولّى الحماية
          }
        }
      });
    } catch {
      subscription = null;
    }
    return () => {
      subscription?.remove();
    };
  }, [enabled]);
}
