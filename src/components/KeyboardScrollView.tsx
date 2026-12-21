import { colors, lightColors, radius } from '../theme/design-tokens';
import React from 'react';
import { Platform, ScrollView, TextInput, View, useWindowDimensions, type ScrollViewInstance, type ScrollViewProps,
  type TextInputProps, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Frame } from '../lib/keyboard-geometry';
import { revealField } from '../lib/keyboard-focus';
import { useKeyboardFrame } from './KeyboardViewport';

type FieldView = React.ComponentRef<typeof View>;
type Input = React.ComponentRef<typeof TextInput>;
type Target = { field: FieldView | null; input: Input; group: string };
type Owner = {
  focus: (target: Target) => void;
  blur: (input: Input) => void;
  active: string | null;
  dock: (node: React.ReactNode) => void;
};
const OwnerContext = React.createContext<Owner | null>(null);
const FieldContext = React.createContext<React.RefObject<FieldView | null> | null>(null);

export function KeyboardField(props: ViewProps) {
  const ref = React.useRef<FieldView>(null);
  return (
    <FieldContext.Provider value={ref}>
      <View {...props} ref={ref} collapsable={false} />
    </FieldContext.Provider>
  );
}

export const KeyboardInput = React.forwardRef<Input, TextInputProps & { keyboardGroup?: string }>(
  function KeyboardInput({ onFocus, onBlur, keyboardGroup = 'form', ...props }, ref) {
    const owner = React.useContext(OwnerContext);
    const field = React.useContext(FieldContext);
    const input = React.useRef<Input>(null);
    const [focused, setFocused] = React.useState(false);
    React.useImperativeHandle(ref, () => input.current!, []);
    return (
      <TextInput {...props} ref={input}
        style={[props.style, { borderRadius: radius.input, borderWidth: 1.5 },
          focused && { borderColor: colors.focus, outlineColor: lightColors.focus, outlineWidth: 1, outlineStyle: 'solid' }]}
        onFocus={event => {
          setFocused(true);
          if (input.current) owner?.focus({ field: field?.current ?? null, input: input.current, group: keyboardGroup });
          onFocus?.(event);
        }}
        onBlur={event => {
          setFocused(false);
          if (input.current) owner?.blur(input.current);
          onBlur?.(event);
        }}
      />
    );
  }
);

// Keep one copy of the active section's actions, inline when the keyboard is closed.
export function KeyboardActions({ children, group = 'form' }: React.PropsWithChildren<{ group?: string }>) {
  const owner = React.useContext(OwnerContext);
  const dock = owner?.active === group ? owner.dock : null;
  React.useLayoutEffect(() => {
    if (!dock) return;
    dock(children);
    return () => dock(null);
  }, [children, dock]);
  return dock ? null : <>{children}</>;
}

function measure(node: unknown, read: (frame: Frame) => void) {
  if (!node) return;
  if (Platform.OS === 'web') {
    const rect = (node as HTMLElement).getBoundingClientRect?.();
    if (rect) read({ top: rect.top, height: rect.height });
    return;
  }
  (node as FieldView).measureInWindow?.((_, top, __, height) => read({ top, height }));
}

type Props = ScrollViewProps & { extraTopOffset?: number; bottomOverlay?: number };
export const KeyboardScrollView = React.forwardRef<ScrollViewInstance, Props>(
  function KeyboardScrollView({ children, extraTopOffset = 14, bottomOverlay = 0, style,
    onLayout, onScroll, onContentSizeChange, ...props }, ref) {
    const keyboard = useKeyboardFrame();
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    // Some Android versions and browser keyboards only resize the window.
    const restingSize = React.useRef({ width, height });
    const [atFocus, setAtFocus] = React.useState({ width, height });
    const [group, setGroup] = React.useState<string | null>(null);
    React.useLayoutEffect(() => {
      if ((!group && !keyboard) || restingSize.current.width !== width) restingSize.current = { width, height };
    }, [group, keyboard, width, height]);
    const open = !!keyboard || (atFocus.width === width && atFocus.height - height >= 80);
    const scroll = React.useRef<ScrollViewInstance>(null);
    React.useImperativeHandle(ref, () => scroll.current!, []);
    const offset = React.useRef(0);
    const target = React.useRef<Target | null>(null);
    const [actions, dock] = React.useState<React.ReactNode>(null);
    const request = React.useRef(0);
    const generation = React.useRef(0);
    const cancel = React.useCallback(() => {
      generation.current++;
      if (request.current) cancelAnimationFrame(request.current);
      request.current = 0;
    }, []);
    const reveal = React.useCallback(() => {
      cancel();
      const focused = target.current;
      if (!focused) return;
      const id = generation.current;
      request.current = requestAnimationFrame(() => {
        request.current = 0;
        const host = scroll.current;
        if (!host) return;
        const native = host.getNativeScrollRef?.() ?? host;
        const start = offset.current;
        revealField(
          next => measure(native, next),
          next => measure(focused.input, next),
          focused.field ? next => measure(focused.field, next) : null,
          start, extraTopOffset,
          () => id === generation.current && target.current === focused && scroll.current === host && offset.current === start,
          y => host.scrollTo({ y, animated: false }),
        );
      });
    }, [cancel, extraTopOffset]);
    React.useLayoutEffect(() => {
      reveal();
      return cancel;
    }, [keyboard, actions, reveal, cancel]);
    const owner = React.useMemo<Owner>(() => ({
      focus: next => {
        target.current = next;
        setAtFocus(restingSize.current);
        setGroup(next.group);
        reveal();
      },
      blur: input => {
        if (target.current?.input === input) {
          target.current = null;
          cancel();
          setGroup(null);
        }
      },
      active: open ? group : null,
      dock,
    }), [open, group, reveal, cancel]);
    // The tab bar is absolute on phones. Reserve its footprint only for an active form.
    const bottom = group ? bottomOverlay : 0;
    return (
      <OwnerContext.Provider value={owner}>
        <ScrollView {...props} ref={scroll}
          style={[style, { minHeight: 0, marginBottom: actions ? 0 : bottom }]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={false}
          scrollEventThrottle={16}
          onScroll={event => {
            offset.current = event.nativeEvent.contentOffset.y;
            onScroll?.(event);
          }}
          onLayout={event => { onLayout?.(event); reveal(); }}
          onContentSizeChange={(w, h) => { onContentSizeChange?.(w, h); reveal(); }}
        >
          {children}
        </ScrollView>
        {actions ? (
          <View
            {...(Platform.OS === 'web' ? { onMouseDown: (event: MouseEvent) => event.preventDefault() } : {})}
            style={{ width: '100%', maxWidth: 540, alignSelf: 'center', flexShrink: 0,
            paddingTop: 6, paddingBottom: Math.max(8 + bottom, insets.bottom), paddingHorizontal: 16 }}>
            {actions}
          </View>
        ) : null}
      </OwnerContext.Provider>
    );
  }
);
