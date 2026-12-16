import React from 'react';
import { Platform, View } from 'react-native';
import { cancelPendingConfirmRequests } from '../lib/confirm-queue';

/** Presentation state only; LockGate remains the sole owner of lock decisions. */
export const ProtectedContentContext = React.createContext(false);

export function ObscuredContent({ covered, children }: { covered: boolean; children: React.ReactNode }) {
  return (
    <View
      ref={(node) => {
        if (Platform.OS === 'web' && node) (node as unknown as HTMLElement).inert = covered;
      }}
      style={{ flex: 1 }}
      pointerEvents={covered ? 'none' : 'auto'}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </View>
  );
}

export function ProtectedContent({ covered, children }: { covered: boolean; children: React.ReactNode }) {
  const previous = React.useRef(covered);
  React.useLayoutEffect(() => {
    if (covered && !previous.current) cancelPendingConfirmRequests();
    previous.current = covered;
  }, [covered]);
  return (
    <ProtectedContentContext.Provider value={covered}>
      <ObscuredContent covered={covered}>{children}</ObscuredContent>
    </ProtectedContentContext.Provider>
  );
}
