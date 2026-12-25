import { KeyboardViewport } from './KeyboardViewport';
import React from 'react';
import { Modal as NativeModal, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { getTopModalLayer, modalMotion, registerModalLayer, subscribeModalLayers } from '../lib/modal-layers';
import { currentConfirmRequest, resolveConfirmRequest, subscribeConfirmQueue } from '../lib/confirm-queue';
import { ThemedConfirmDialogHost } from './ThemedConfirmDialog';
import { PrivacyOverlay, usePrivacyCoverVisible } from './PrivacyOverlay';
import { useDialogFocus } from './useDialogFocus';
import { ObscuredContent, ProtectedContentContext } from './ProtectedContent';
import { useMotionReady, useReducedMotionSetting } from './JadeMotion';

/** A native window must carry its own curtain: root zIndex cannot cover it. */
type ModalProps = Omit<React.ComponentProps<typeof NativeModal>, 'onRequestClose'> & {
  onRequestClose?: () => void;
};

/**
 * الغلاف الموحّد لكل نوافذ التطبيق.
 *
 * v4.6.0 / M2 — دخول مكاني بنابض `motion.spring` (مقياس 0.96 → 1) وتلاشٍ
 * `motion.duration.fast` لكل سطح يُمرَّر بـ`animationType` غير `none`.
 * يحترم عقود `modal-layers`:
 *  - النافذة العليا وحدها تتحرك؛ ما تحتها ساكن تماماً (لا حركتان متزامنتان).
 *  - الحجب الفوري عند القفل/الخصوصية: `shown` يسقط فوراً بلا حركة خروج تُبقي بيانات.
 *  - Reduce Motion (سياق `MotionProvider`): استقرار فوري بلا انتقال، ولا حركة
 *    مؤجّلة عند إلغاء التفضيل لاحقاً.
 *  - `animationType="none"` يعني أن السطح يدير حركته بنفسه (الصفائح التفاعلية)
 *    فلا نضيف فوقها حركة ثانية.
 */
export function Modal({ children, visible = true, onRequestClose, animationType, ...props }: ModalProps) {
  const id = React.useId();
  const protectedContentHidden = React.useContext(ProtectedContentContext);
  const shown = visible && !protectedContentHidden;
  const top = React.useSyncExternalStore(subscribeModalLayers, getTopModalLayer, getTopModalLayer);
  const confirm = React.useSyncExternalStore(subscribeConfirmQueue, currentConfirmRequest, currentConfirmRequest);
  const covered = usePrivacyCoverVisible();
  const reduced = useReducedMotionSetting();
  const motionReady = useMotionReady();
  const isTop = top === id;
  const animateHere = animationType !== 'none';
  const enter = useSharedValue(1);
  const fade = useSharedValue(1);
  const entered = React.useRef(false);
  React.useEffect(() => {
    if (!shown || !animateHere) {
      if (!shown) entered.current = false;
      cancelAnimation(enter);
      cancelAnimation(fade);
      enter.value = 1;
      fade.value = 1;
      return;
    }
    if (!isTop) {
      // نافذة تحتانية: ساكنة تماماً أثناء حركة العليا.
      cancelAnimation(enter);
      cancelAnimation(fade);
      enter.value = 1;
      fade.value = 1;
      // طبقة أخرى مسجّلة فوقنا فعلاً (لا مجرّد لقطة التصيير الأولى قبل التسجيل).
      if (top !== 'root') entered.current = true;
      return;
    }
    // قبل انتهاء القراءة الأولى: نبقى على الحالة المستقرة ولا نسجّل دخولاً مؤجّلاً (يمنع الوميض).
    if (!motionReady) {
      cancelAnimation(enter);
      cancelAnimation(fade);
      enter.value = 1;
      fade.value = 1;
      entered.current = true;
      return;
    }
    if (reduced) {
      cancelAnimation(enter);
      cancelAnimation(fade);
      enter.value = 1;
      fade.value = 1;
      entered.current = true;
      return;
    }
    if (entered.current) return;
    entered.current = true;
    enter.value = 0;
    fade.value = 0;
    enter.value = withSpring(1, modalMotion.spring);
    fade.value = withTiming(1, { duration: modalMotion.fadeIn.duration, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System });
    return () => {
      cancelAnimation(enter);
      cancelAnimation(fade);
    };
  }, [shown, isTop, top, reduced, motionReady, animateHere, enter, fade]);
  React.useLayoutEffect(() => shown ? registerModalLayer(id) : undefined, [shown, id]);
  const dismiss = () => {
    if (top !== id || covered) return;
    const request = currentConfirmRequest();
    if (request) {
      if (request.dismissId != null) resolveConfirmRequest(request.dismissId);
      return;
    }
    onRequestClose?.();
  };
  const focusRef = useDialogFocus(shown && top === id && !confirm && !covered, dismiss, false, shown);
  const contentStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ scale: modalMotion.enterScale + (1 - modalMotion.enterScale) * enter.value }],
  }));
  return (
    <NativeModal {...props} visible={shown} animationType="none" onRequestClose={dismiss}>
      <View ref={focusRef} style={{ flex: 1, direction: 'ltr' }}>
        <Animated.View style={[{ flex: 1 }, contentStyle]}>
          <KeyboardViewport>
            <ObscuredContent covered={covered || !!confirm}>
              {children}
            </ObscuredContent>
            <ThemedConfirmDialogHost layerId={id} />
          </KeyboardViewport>
        </Animated.View>
        <PrivacyOverlay visible={covered} />
      </View>
    </NativeModal>
  );
}
