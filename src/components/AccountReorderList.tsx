// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { Pressable, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useReducedMotionSetting } from './JadeMotion';
import { useTheme } from './ui';
import { subscribeAppLocked } from '../lib/lock-signal';
import { dragTargetIndex, orderAfterDrag } from '../lib/account-reorder';
import { motion, radius } from '../theme/design-tokens';

/**
 * قائمة الحسابات القابلة لإعادة الترتيب من المقبض — v4.6.0 / M1.
 *
 * - السحب يبدأ من المقبض وحده؛ نقر البطاقة والتمرير العمودي خارج المقبض محفوظان.
 * - البطاقة المسحوبة تتبع الإصبع، والجيران يتحركون بنابض `motion.spring`.
 * - لا كتابة أثناء السحب: الكتابة تحديث واحد عند الإفلات إن تغيّر الترتيب.
 * - الإلغاء أو التدوير أو القفل أو تغيّر مجموعة المعرّفات يُسقط المعاينة دون حفظ.
 * - إجراءا نقل لأعلى/لأسفل متاحان لقارئ الشاشة عبر accessibilityActions.
 */

export interface AccountReorderLabels {
  handle: string;
  moveUp: string;
  moveDown: string;
}

interface SharedDrag {
  from: { value: number };
  to: { value: number };
  offset: { value: number };
  height: { value: number };
  heights: { value: number[] };
}

export interface AccountReorderListProps<T> {
  items: readonly T[];
  getId: (item: T) => string;
  gap: number;
  /** إيقاف السحب والكتابة عند تعذر الكتابة أو قفل الدفتر. */
  disabled?: boolean;
  labels: AccountReorderLabels;
  onCommit: (orderedIds: string[]) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  renderItem: (item: T, handle: React.ReactNode) => React.ReactNode;
}

/** v4.6.0 — كبسولة سحب أفقية ناعمة في وسط أعلى البطاقة بدل النقاط الست العمودية. */
function GripPill({ color }: { color: string }): React.JSX.Element {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ width: 32, height: 4, borderRadius: 999, backgroundColor: color, opacity: 0.45 }} />
  );
}

function ReorderRow<T>({
  item,
  index,
  count,
  gap,
  drag,
  disabled,
  onCommit,
  onMove,
  getId,
  labels,
  renderItem,
}: {
  item: T;
  index: number;
  count: number;
  gap: number;
  drag: SharedDrag;
  disabled: boolean;
  onCommit: (from: number, to: number) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  getId: (item: T) => string;
  labels: AccountReorderLabels;
  renderItem: (item: T, handle: React.ReactNode) => React.ReactNode;
}): React.JSX.Element {
  const theme = useTheme();
  const reduced = useReducedMotionSetting();
  const id = getId(item);

  const pan = React.useMemo(() => Gesture.Pan()
    .enabled(count > 1 && !disabled)
    .onStart(() => {
      drag.from.value = index;
      drag.to.value = index;
      drag.offset.value = 0;
      drag.height.value = drag.heights.value[index] ?? 0;
    })
    .onUpdate((event) => {
      if (drag.from.value !== index) return;
      drag.offset.value = event.translationY;
      const target = dragTargetIndex(drag.heights.value, index, event.translationY, gap);
      if (target !== drag.to.value) drag.to.value = target;
    })
    .onEnd((event) => {
      if (drag.from.value !== index) return;
      const target = dragTargetIndex(drag.heights.value, index, event.translationY, gap);
      if (target !== index) runOnJS(onCommit)(index, target);
    })
    .onFinalize(() => {
      drag.from.value = -1;
      drag.to.value = -1;
      drag.offset.value = 0;
      drag.height.value = 0;
    }), [count, disabled, drag, gap, index, onCommit]);

  const animatedStyle = useAnimatedStyle(() => {
    const from = drag.from.value;
    const to = drag.to.value;
    if (from < 0) return { transform: [], zIndex: 0, borderWidth: 0 };
    if (from === index) {
      return {
        transform: [{ translateY: drag.offset.value }, { scale: reduced ? 1 : 1.02 }],
        zIndex: 5,
        elevation: 8,
        borderWidth: 1,
        borderColor: theme.primary,
        borderRadius: radius.card,
      };
    }
    let shift = 0;
    if (index > from && index <= to) shift = -(drag.height.value + gap);
    else if (index < from && index >= to) shift = drag.height.value + gap;
    return {
      transform: [{ translateY: shift === 0 ? 0 : (reduced ? shift : withSpring(shift, { ...motion.spring, reduceMotion: ReduceMotion.System })) }],
      zIndex: 0,
      borderWidth: 0,
    };
  });

  const onLayout = React.useCallback((event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    const next = drag.heights.value.slice();
    next[index] = height;
    drag.heights.value = next;
  }, [drag, index]);

  const handle = (
    <GestureDetector gesture={pan}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels.handle}
        accessibilityHint={labels.moveUp + ' / ' + labels.moveDown}
        accessibilityState={{ disabled }}
        disabled={disabled}
        accessibilityActions={[
          { name: 'decrement', label: labels.moveUp },
          { name: 'increment', label: labels.moveDown },
        ]}
        onAccessibilityAction={(event) => {
          const action = event.nativeEvent.actionName;
          if (action === 'decrement') onMove(id, -1);
          else if (action === 'increment') onMove(id, 1);
        }}
        hitSlop={4}
        style={{ minWidth: 56, minHeight: 24, alignItems: 'center', justifyContent: 'center' }}
      >
        <GripPill color={theme.muted} />
      </Pressable>
    </GestureDetector>
  );

  return (
    <Animated.View onLayout={onLayout} style={animatedStyle}>
      {renderItem(item, handle)}
    </Animated.View>
  );
}

export function AccountReorderList<T>({
  items,
  getId,
  gap,
  disabled = false,
  labels,
  onCommit,
  onMove,
  renderItem,
}: AccountReorderListProps<T>): React.JSX.Element {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const offset = useSharedValue(0);
  const height = useSharedValue(0);
  const heights = useSharedValue<number[]>([]);
  const drag = React.useMemo<SharedDrag>(() => ({ from, to, offset, height, heights }), [from, to, offset, height, heights]);

  const itemsRef = React.useRef(items);
  itemsRef.current = items;
  const getIdRef = React.useRef(getId);
  getIdRef.current = getId;
  const onCommitRef = React.useRef(onCommit);
  onCommitRef.current = onCommit;

  const reset = React.useCallback(() => {
    from.value = -1;
    to.value = -1;
    offset.value = 0;
    height.value = 0;
  }, [from, height, offset, to]);

  const commit = React.useCallback((fromIndex: number, toIndex: number) => {
    const ids = itemsRef.current.map((item) => getIdRef.current(item));
    const next = orderAfterDrag(ids, fromIndex, toIndex);
    if (next.join('|') !== ids.join('|')) onCommitRef.current(next);
  }, []);

  const signature = items.map(getId).join('|');
  React.useEffect(() => { reset(); }, [signature, reset]);
  const { width, height: windowHeight } = useWindowDimensions();
  React.useEffect(() => { reset(); }, [width, windowHeight, reset]);
  React.useEffect(() => subscribeAppLocked(reset), [reset]);
  React.useEffect(() => () => { reset(); }, [reset]);

  return (
    <View style={{ gap }}>
      {items.map((item, index) => (
        <ReorderRow
          key={getId(item)}
          item={item}
          index={index}
          count={items.length}
          gap={gap}
          drag={drag}
          disabled={disabled}
          onCommit={commit}
          onMove={onMove}
          getId={getId}
          labels={labels}
          renderItem={renderItem}
        />
      ))}
    </View>
  );
}
