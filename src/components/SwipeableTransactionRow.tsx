// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { AppIcon } from './AppIcon';
import { Text } from './AppText';
import { useReducedMotionSetting } from './JadeMotion';
import { useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { hapticDeleteOrUndo, hapticSwipeThreshold } from '../lib/haptics';
import {
  SWIPE_AXIS_START,
  SWIPE_OPEN_RATIO,
  SWIPE_VERTICAL_RELEASE,
  resolveSwipeRelease,
  swipeActionFor,
  swipeAxis,
} from '../lib/swipe-policy';
import { motion } from '../theme/design-tokens';

/**
 * غلاف إيماءة مشترك لصفوف TxRow في الرئيسية وشاشة الحركات — v4.6.0 / M1.
 *
 * - التتبع والتقييم على خيط الواجهة (SharedValues + worklets).
 * - الاتجاه من لغة التطبيق (`rtl`) لا من إعداد الجهاز.
 * - طرف البداية = تعديل، طرف النهاية = حذف.
 * - عند تجاوز 35% من عرض الصف الحقيقي: رجعة Medium واحدة وتغيّر لون الأيقونة.
 * - الإلغاء أو عدم بلوغ العتبة يعيد الصف بنابض `motion.spring` دون أي كتابة.
 * - النقرة العادية تبقى، وتُمنع النقرة الشبحية بعد إيماءة مستحوذة.
 * - Reduce Motion يبقي تتبع الإصبع ويستقر فوراً بلا نابض.
 */

export interface SwipeableTransactionRowProps {
  enabled: boolean;
  rtl: boolean;
  onEdit: () => void;
  onDelete: () => void;
  style?: StyleProp<ViewStyle>;
  /** يغلّف معالج النقر الطبيعي ببوابة منع النقرة الشبحية بعد السحب. */
  children: (guardPress: (press: () => void) => () => void) => React.ReactNode;
}

const GHOST_PRESS_WINDOW_MS = 350;

export function SwipeableTransactionRow({
  enabled,
  rtl,
  onEdit,
  onDelete,
  style,
  children,
}: SwipeableTransactionRowProps): React.JSX.Element {
  const { t } = useI18n();
  const theme = useTheme();
  const reduced = useReducedMotionSetting();

  const translateX = useSharedValue(0);
  const rowWidth = useSharedValue(0);
  // 0 = لم يُحسم المحور، 1 = أفقي مستحوذ، 2 = عمودي (تُركت الإيماءة للتمرير)
  const axis = useSharedValue(0);
  const passed = useSharedValue(0);

  const suppressUntil = React.useRef(0);
  const editRef = React.useRef(onEdit);
  const deleteRef = React.useRef(onDelete);
  editRef.current = onEdit;
  deleteRef.current = onDelete;

  const markSwiped = React.useCallback(() => {
    suppressUntil.current = Date.now() + GHOST_PRESS_WINDOW_MS;
  }, []);

  const handleThreshold = React.useCallback(() => {
    hapticSwipeThreshold();
  }, []);

  const fireEdit = React.useCallback(() => {
    markSwiped();
    editRef.current();
  }, [markSwiped]);

  const fireDelete = React.useCallback(() => {
    markSwiped();
    hapticDeleteOrUndo();
    deleteRef.current();
  }, [markSwiped]);

  const settle = React.useCallback(() => {
    'worklet';
    translateX.value = reduced ? 0 : withSpring(0, { ...motion.spring, reduceMotion: ReduceMotion.System });
  }, [reduced, translateX]);

  const pan = React.useMemo(() => Gesture.Pan()
    .enabled(enabled)
    .activeOffsetX([-SWIPE_AXIS_START, SWIPE_AXIS_START])
    .failOffsetY([-SWIPE_VERTICAL_RELEASE, SWIPE_VERTICAL_RELEASE])
    .onBegin(() => {
      axis.value = 0;
      passed.value = 0;
    })
    .onUpdate((event) => {
      if (axis.value === 2) return;
      if (axis.value === 0) {
        const next = swipeAxis(event.translationX, event.translationY);
        if (next === 'pending') return;
        if (next === 'vertical') {
          axis.value = 2;
          return;
        }
        axis.value = 1;
        runOnJS(markSwiped)();
      }
      const width = rowWidth.value;
      const clamped = Math.max(-width, Math.min(width, event.translationX));
      translateX.value = clamped;
      const nowPassed = width > 0 && Math.abs(clamped) >= SWIPE_OPEN_RATIO * width;
      if (nowPassed && passed.value === 0) {
        passed.value = 1;
        runOnJS(handleThreshold)();
      } else if (!nowPassed && passed.value === 1) {
        passed.value = 0;
      }
    })
    .onEnd((event) => {
      if (axis.value !== 1) {
        settle();
        return;
      }
      const decision = resolveSwipeRelease(rtl, event.translationX, event.velocityX, rowWidth.value);
      if (decision.progressed && passed.value === 0) {
        passed.value = 1;
        runOnJS(handleThreshold)();
      }
      settle();
      if (decision.action === 'edit') runOnJS(fireEdit)();
      else if (decision.action === 'delete') runOnJS(fireDelete)();
    })
    .onFinalize(() => {
      axis.value = 0;
      passed.value = 0;
      if (translateX.value !== 0) settle();
    }), [enabled, rtl, markSwiped, handleThreshold, fireEdit, fireDelete, settle,
      axis, passed, translateX, rowWidth]);

  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  // فصل تام لطبقتي الكشف حسب اتجاه السحب (مع احترام RTL/LTR) حتى لا تغطّي إحداهما الأخرى.
  const editSurfaceStyle = useAnimatedStyle(() => ({
    opacity: swipeActionFor(rtl, translateX.value) === 'edit' ? 1 : 0,
  }));
  const deleteSurfaceStyle = useAnimatedStyle(() => ({
    opacity: swipeActionFor(rtl, translateX.value) === 'delete' ? 1 : 0,
  }));
  const editHighlightStyle = useAnimatedStyle(() => ({
    opacity: swipeActionFor(rtl, translateX.value) === 'edit' && passed.value === 1 ? 1 : 0.72,
  }));
  const deleteHighlightStyle = useAnimatedStyle(() => ({
    opacity: swipeActionFor(rtl, translateX.value) === 'delete' && passed.value === 1 ? 1 : 0.72,
  }));

  const onLayout = React.useCallback((event: LayoutChangeEvent) => {
    rowWidth.value = event.nativeEvent.layout.width;
  }, [rowWidth]);

  const surface = (action: 'edit' | 'delete') => {
    const isEdit = action === 'edit';
    const label = isEdit ? t('swipe.edit') : t('swipe.delete');
    const color = isEdit ? theme.primary : theme.expense;
    const background = isEdit ? theme.primarySoft : theme.expenseSoft;
    const onLeading = isEdit;
    // طرف البداية يمين في العربية ويسار في الإنجليزية.
    const align = (onLeading === rtl) ? 'flex-end' : 'flex-start';
    return (
      <Animated.View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, {
          backgroundColor: background,
          justifyContent: 'center',
          alignItems: align,
          paddingHorizontal: 18,
        }, isEdit ? editSurfaceStyle : deleteSurfaceStyle]}
      >
        <Animated.View style={[{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 },
          isEdit ? editHighlightStyle : deleteHighlightStyle]}>
          <AppIcon name={isEdit ? 'pencil' : 'trash2'} size={20} color={color} />
          <Text style={{ color, fontSize: 13, fontWeight: '700' }}>{label}</Text>
        </Animated.View>
      </Animated.View>
    );
  };

  const guardPress = React.useCallback((press: () => void) => () => {
    // نقرة شبحية بعد إيماءة سحب مستحوذة: تُمنع ضمن نافذة قصيرة فقط.
    if (Date.now() < suppressUntil.current) return;
    press();
  }, []);

  return (
    <View style={[{ overflow: 'hidden', borderRadius: 10 }, style]} onLayout={onLayout}>
      {enabled ? surface('edit') : null}
      {enabled ? surface('delete') : null}
      {enabled ? (
        <GestureDetector gesture={pan}>
          <Animated.View style={slideStyle}>{children(guardPress)}</Animated.View>
        </GestureDetector>
      ) : (
        <View>{children(guardPress)}</View>
      )}
    </View>
  );
}
