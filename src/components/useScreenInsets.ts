// Copyright © 2026 Qusay Khadour. All Rights Reserved.

import { Platform, StatusBar, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { breakpoints, spacing } from '../theme/design-tokens';

// The safe area and Android status bar overlap. Reserve the larger value once.
export function screenTopInset(top: number, width: number, androidBar?: number) {
  if (width < breakpoints.mediumMin || androidBar === undefined) return top;
  return Math.max(top, androidBar, spacing[6]) + spacing[2];
}

export function useScreenInsets() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const bar = Platform.OS === 'android' ? StatusBar?.currentHeight ?? 0 : undefined;
  return { ...insets, top: screenTopInset(insets.top, width, bar) };
}
