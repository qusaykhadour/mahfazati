// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { View, type ViewProps } from 'react-native';

// The real native module is verified by the Expo autolinking test; Jest runs in
// a Node environment where the package's ESM entry is not transformed.
export function GestureHandlerRootView({ children, style, ...rest }: ViewProps) {
  return (
    <View style={style ?? { flex: 1 }} {...rest}>
      {children}
    </View>
  );
}

type GestureChain = Record<string, unknown> & {
  handlers: Record<string, unknown>;
};

function builder(): GestureChain {
  const handlers: Record<string, unknown> = {};
  let enabled = true;
  const chain = new Proxy(handlers as GestureChain, {
    get(target, prop: string) {
      if (prop === 'handlers') return handlers;
      if (prop === 'isEnabled') return () => enabled;
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        if (prop === 'enabled') enabled = args[0] !== false;
        if (prop.startsWith('on') && typeof args[0] === 'function') handlers[prop] = args[0];
        return chain;
      };
    },
  });
  return chain;
}

let lastGesture: GestureChain | null = null;
function track(): GestureChain {
  const chain = builder();
  lastGesture = chain;
  return chain;
}

/** Test helper: the most recently built gesture exposes its recorded handlers. */
export function __lastGesture(): GestureChain | null {
  if (!lastGesture) return null;
  const enabled = lastGesture.isEnabled as unknown as () => boolean;
  return enabled() ? lastGesture : null;
}

export function __resetLastGesture(): void {
  lastGesture = null;
}

export const Gesture = {
  Pan: () => track(),
  Tap: () => track(),
  LongPress: () => track(),
  Simultaneous: () => track(),
  Race: () => track(),
};

export function GestureDetector({ children }: { gesture?: unknown; children: React.ReactNode }) {
  return <>{children}</>;
}

export const State = {
  UNDETERMINED: 0,
  FAILED: 1,
  BEGAN: 2,
  CANCELLED: 3,
  ACTIVE: 4,
  END: 5,
};
