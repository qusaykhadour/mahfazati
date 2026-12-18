import React from 'react';
import { Keyboard, Platform, View, type KeyboardEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyboardOverlap, webKeyboardFrame, type KeyboardFrame } from '../lib/keyboard-geometry';

const FrameContext = React.createContext<KeyboardFrame | null>(null);
export const useKeyboardFrame = () => React.useContext(FrameContext);

export function KeyboardProvider({ children }: React.PropsWithChildren) {
  const [frame, setFrame] = React.useState<KeyboardFrame | null>(() => {
    const metrics = Platform.OS === 'web' ? undefined : Keyboard.metrics?.();
    return metrics?.height ? { top: metrics.screenY, height: metrics.height, offset: 0 } : null;
  });
  React.useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.visualViewport) return;
      const viewport = window.visualViewport;
      const sync = () => {
        const next = webKeyboardFrame(window.innerHeight, viewport.height, viewport.offsetTop);
        setFrame(old => old?.top === next?.top && old?.height === next?.height && old?.offset === next?.offset ? old : next);
      };
      sync();
      viewport.addEventListener('resize', sync);
      viewport.addEventListener('scroll', sync);
      window.addEventListener('resize', sync);
      return () => {
        viewport.removeEventListener('resize', sync);
        viewport.removeEventListener('scroll', sync);
        window.removeEventListener('resize', sync);
      };
    }
    const show = ({ endCoordinates: rect }: KeyboardEvent) => {
      setFrame(rect.height > 0 ? { top: rect.screenY, height: rect.height, offset: 0 } : null);
    };
    const hide = () => setFrame(null);
    const subscriptions = [
      Keyboard.addListener('keyboardDidShow', show),
      Keyboard.addListener('keyboardDidHide', hide),
    ];
    if (Platform.OS === 'ios') subscriptions.push(
      Keyboard.addListener('keyboardWillChangeFrame', show),
      Keyboard.addListener('keyboardWillHide', hide),
    );
    return () => subscriptions.forEach(sub => sub.remove());
  }, []);
  return <FrameContext.Provider value={frame}>{children}</FrameContext.Provider>;
}

export function KeyboardViewport({ children }: React.PropsWithChildren) {
  const frame = useKeyboardFrame();
  const insets = useSafeAreaInsets();
  const host = React.useRef<React.ComponentRef<typeof View>>(null);
  const [bounds, setBounds] = React.useState({ top: 0, height: 0 });
  const measure = React.useCallback(() => {
    const node = host.current;
    if (!node) return;
    const update = (top: number, height: number) => {
      if (node !== host.current || !height) return;
      setBounds(old => old.top === top && old.height === height ? old : { top, height });
    };
    if (Platform.OS === 'web') {
      const box = (node as unknown as HTMLElement).getBoundingClientRect();
      update(box.top, box.height);
    } else {
      node.measureInWindow((_, y, __, h) => update(y, h));
    }
  }, []);
  React.useLayoutEffect(() => { if (frame) measure(); }, [frame, measure]);
  const overlap = keyboardOverlap(bounds, frame);
  return (
    <View ref={host} collapsable={false} onLayout={measure} style={{ flex: 1 }}>
      <View style={{
        flex: 1,
        marginTop: frame ? Math.max(0, frame.offset - bounds.top - insets.top) : 0,
        marginBottom: overlap,
      }}>
        {children}
      </View>
    </View>
  );
}
