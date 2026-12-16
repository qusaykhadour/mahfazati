import React from 'react';
import { View } from 'react-native';
import { AppIcon } from './AppIcon';
import { inkHero, lightColors } from '../theme/design-tokens';

/** In-app identity only. The Android launcher asset is independent. */
export function BrandLogo({ size = 64, withBackground = true }: {
  size?: number;
  withBackground?: boolean;
}) {
  return (
    <View style={{ width: size, height: size, borderRadius: size === 64 ? 20 : 13,
      alignItems: 'center', justifyContent: 'center',
      backgroundColor: withBackground ? inkHero.surface : 'transparent' }}>
      <AppIcon name="shield-check" color={withBackground ? inkHero.mark : lightColors.primary} size={size === 64 ? 36 : size * 0.62} />
    </View>
  );
}
