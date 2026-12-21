// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { View } from 'react-native';
import { jadeHeader } from '../theme/design-tokens';

export function SheetHandle({ inset = false }: { inset?: boolean }) {
  return <View pointerEvents="none" accessible={false} style={{ alignSelf: 'center',
    width: 42, height: 5, marginTop: inset ? 10 : 0, borderRadius: 3,
    backgroundColor: jadeHeader.borderColor }} />;
}
