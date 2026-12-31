import { SheetHandle } from './SheetHandle';
import { jadeHeader, elevationFor, motion } from '../theme/design-tokens';
import { KeyboardScrollView } from './KeyboardScrollView';
import { inkScrim } from '../theme/design-tokens';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, ReduceMotion, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useMotionReady, useReducedMotionSetting } from './JadeMotion';
import { modalMotion } from '../lib/modal-layers';
import { shouldDismissSheet } from '../lib/swipe-policy';
import { AppIcon } from './AppIcon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { KeyboardSlideFrame, useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { Text } from './AppText';
import { Modal } from './AppModal';

/**
 * نافذة منبثقة آمنة مع لوحة المفاتيح.
 *
 * تتولى حاوية النافذة قياس التداخل، ويبقى التذييل خارج الجزء القابل للتمرير.
 *
 * الاتجاه: كل شيء من `useAppLayout()` وحدها (لغة التطبيق لا لغة الجهاز):
 * - الجذر هنا يفرض `dir` صريحاً: نافذة Modal تُصيَّر في شجرة أصلية منفصلة عن
 *   جذر `_layout.tsx`، فلا ترث اتجاهه تلقائياً.
 * - الترويسة تستخدم `rowStyle` (صف فيزيائي من `direction: 'ltr'`) فيقع العنوان
 *   على جهة البداية وزر الإغلاق ✕ على الجهة المقابلة: يمين/يسار في العربية
 *   ويسار/يمين في الإنجليزية، بلا اعتماد على انعكاس Yoga.
 * - `textStyle` على كل نص (محاذاة + اتجاه كتابة صريحان).
 *
 * الوضع الفاتح: خلفية `theme.card` وإطار `theme.border` مرئي، وزر الإغلاق له
 * خلفية `theme.cardAlt` وإطار — لا زر بلا خلفية على سطح أبيض.
 */

export interface KeyboardAwareModalProps {
  visible: boolean;
  presentation?: 'dialog' | 'sheet' | 'full' | 'form';
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /**
   * تفعيل السحب بالمقبض ودخول الصفيحة النابضي — v4.6.0 / M1.
   * يُستعمل في صفائح الإضافة/التعديل/الحذف/التفاصيل المحددة فقط، لا في الـ52 سطحاً.
   */
  interactive?: boolean;
}

/** زر الإغلاق: هدف لمس >= 48dp عبر hitSlop مع الحفاظ على الحجم البصري الصغير */
export function ModalCloseButton({ onClose }: { onClose: () => void }): React.JSX.Element {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <Pressable
      onPress={onClose}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={t('common.close')}
      style={jadeHeader}
    >
      <AppIcon name="close" color={theme.text} size={20} />
    </Pressable>
  );
}

const easeOutCubic = Easing.out(Easing.cubic);

export function KeyboardAwareModal({
  visible,
  presentation = 'form',
  onClose,
  title,
  children,
  footer,
  interactive = false,
}: KeyboardAwareModalProps): React.JSX.Element | null {
  const theme = useTheme();
  const layout = useAppLayout();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotionSetting();
  const motionReady = useMotionReady();
  const sheet = width < 600 && presentation === 'sheet';
  const full = width < 600 && presentation === 'full';
  const slides = presentation === 'sheet' || presentation === 'full';
  const dragEnabled = interactive && !full;
  const dragY = useSharedValue(0);
  const hiddenAtMount = visible && motionReady && !reduced;
  const enterY = useSharedValue(hiddenAtMount && slides ? modalMotion.enterOffset : 0);
  const panelOpacity = useSharedValue(hiddenAtMount ? 0 : 1);
  const panelScale = useSharedValue(hiddenAtMount && !slides ? modalMotion.enterScale : 1);
  const scrim = useSharedValue(hiddenAtMount ? 0 : 1);
  const settledBeforeReadyRef = React.useRef(false);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  const requestClose = React.useCallback(() => { closeRef.current(); }, []);

  React.useLayoutEffect(() => {
    cancelAnimation(dragY);
    cancelAnimation(enterY);
    cancelAnimation(panelOpacity);
    cancelAnimation(panelScale);
    cancelAnimation(scrim);
    dragY.value = 0;
    if (!visible) {
      settledBeforeReadyRef.current = false;
      enterY.value = slides ? (reduced ? 0 : modalMotion.enterOffset) : 0;
      panelOpacity.value = reduced ? 1 : 0;
      panelScale.value = slides || reduced ? 1 : modalMotion.enterScale;
      scrim.value = reduced ? 1 : 0;
      return undefined;
    }
    if (!motionReady || reduced || settledBeforeReadyRef.current) {
      settledBeforeReadyRef.current = true;
      enterY.value = 0;
      panelOpacity.value = 1;
      panelScale.value = 1;
      scrim.value = 1;
      return undefined;
    }
    scrim.value = 0;
    panelOpacity.value = 0;
    panelScale.value = slides ? 1 : modalMotion.enterScale;
    enterY.value = slides ? modalMotion.enterOffset : 0;
    // حركة واحدة متسقة: اللوحة أولاً (نابض + تلاشٍ) ثم الستارة (motion.duration.backdrop).
    if (slides) {
      enterY.value = withSpring(0, { ...motion.spring, reduceMotion: ReduceMotion.System });
    } else {
      panelScale.value = withSpring(1, { ...motion.spring, reduceMotion: ReduceMotion.System });
    }
    panelOpacity.value = withTiming(1, {
      duration: motion.duration.base,
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    });
    scrim.value = withTiming(1, {
      duration: motion.duration.backdrop,
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    });
    return () => {
      cancelAnimation(enterY);
      cancelAnimation(panelOpacity);
      cancelAnimation(panelScale);
      cancelAnimation(scrim);
    };
  }, [visible, motionReady, reduced, slides, dragY, enterY, panelOpacity, panelScale, scrim]);

  const pan = React.useMemo(() => Gesture.Pan()
    .enabled(dragEnabled)
    .onUpdate((event) => { dragY.value = Math.max(0, event.translationY); })
    .onEnd((event) => {
      if (shouldDismissSheet(event.translationY, event.velocityY)) {
        if (reduced) { dragY.value = 0; runOnJS(requestClose)(); return; }
        dragY.value = withTiming(900, { duration: motion.duration.fast, easing: easeOutCubic, reduceMotion: ReduceMotion.System }, (finished) => {
          'worklet';
          if (finished) runOnJS(requestClose)();
        });
        return;
      }
      dragY.value = reduced ? 0 : withSpring(0, { ...motion.spring, reduceMotion: ReduceMotion.System });
    }), [dragEnabled, reduced, dragY, requestClose]);

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.value,
    transform: [{ translateY: enterY.value + dragY.value }, { scale: panelScale.value }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));

  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, direction: layout.dir }}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: inkScrim }, scrimStyle]} />
        {/* خلفية معتمة: نقرة واحدة خارج البطاقة تُغلق — التسمية من i18n لا نصّ صلب */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        />
        <KeyboardSlideFrame
          style={{
            justifyContent: sheet ? 'flex-end' : 'center',
            paddingHorizontal: sheet || full ? 0 : 18,
            paddingTop: full ? 0 : Math.max(insets.top, sheet ? 0 : 16),
            paddingBottom: sheet || full ? 0 : 16,
          }}
        >
          <Animated.View
            style={[{
              direction: layout.dir,
              width: '100%',
              maxWidth: presentation === 'dialog' ? 440 : presentation === 'full' ? 600 : 540,
              alignSelf: 'center',
              maxHeight: full ? '100%' : sheet ? '90%' : '94%',
              height: full ? '100%' : undefined,
              paddingTop: full ? insets.top : 0,
              paddingBottom: sheet || full ? insets.bottom : 0,
              backgroundColor: theme.card,
            borderRadius: sheet || full ? 0 : 26,
            borderTopLeftRadius: full ? 0 : 26,
            borderTopRightRadius: full ? 0 : 26,
              borderWidth: 1,
              borderColor: theme.border,
              overflow: 'hidden',
            ...elevationFor(theme.name),
            }, panelStyle]}
          >
          {!full && dragEnabled ? (
            <GestureDetector gesture={pan}>
              <View accessibilityRole="button" accessibilityLabel={t('sheet.dragHandle')}
                style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
                <SheetHandle />
              </View>
            </GestureDetector>
          ) : (!full ? <View style={{ minHeight: 48, justifyContent: 'center' }}><SheetHandle /></View> : null)}
            {/* الترويسة: العنوان على جهة البداية + زر إغلاق ✕ على الجهة المقابلة */}
            <View
              style={{
                ...layout.rowStyle,
                flexShrink: 0,
                alignItems: 'center',
                gap: 6, minHeight: 64,
              paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8,
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
                backgroundColor: theme.card,
              }}
            >
              <Text
                numberOfLines={2}
                style={{
                  flex: 1,
                  color: theme.text,
                  fontSize: 22,
                  fontWeight: '600',
                  ...layout.textStyle,
                }}
              >
                {title ?? ''}
              </Text>
              <ModalCloseButton onClose={onClose} />
            </View>

            <KeyboardScrollView
              automaticallyAdjustKeyboardInsets={false}
              showsVerticalScrollIndicator={false}
              style={{ flexShrink: 1 }}
              // اتجاه المحتوى المُمرَّر صريح أيضاً: `ScrollView` يُصيَّر داخل شجرة
              // Modal منفصلة، فلا يفترض وراثة اتجاه من الجذر خارجها.
            contentContainerStyle={{ direction: layout.dir, paddingHorizontal: 20, paddingVertical: 20, gap: 14 }}
            >
              {children}
            </KeyboardScrollView>

            {footer ? (
              <View
                style={{
                  ...layout.rowStyle,
                  flexShrink: 0,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  paddingHorizontal: 18,
                  paddingTop: 13, paddingBottom: 17,
                  gap: 10,
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                  backgroundColor: theme.card,
                }}
              >
                {footer}
              </View>
            ) : null}
          </Animated.View>
        </KeyboardSlideFrame>
      </View>
    </Modal>
  );
}
