/**
 * RecoveryKeyGroups — the 8 × 5 paper-key grid, shared by both WS-H1 screens.
 *
 * Layout requirement (Redmi Pad 2 and every >= 768dp tablet included):
 *  - phone  -> 2 columns × 4 rows;
 *  - tablet -> 4 columns × 2 rows (>= 768dp of window width);
 *  - each group is printed in Latin order (`writingDirection: 'ltr'`) while the
 *    surrounding screen stays RTL — Arabic labels never reorder the key itself;
 *  - every cell is at least 56dp tall (`touch.min` = 48dp) and rows are split
 *    manually instead of relying on `flexWrap`, so a long key can never wrap
 *    unevenly and lose the 1..8 numbering.
 *
 * Presentational only: no clipboard, no crypto, no screenshot logic here.
 */

import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Text } from '../AppText';

import { borderWidth, radius, spacing, touch, typography, useTheme } from '../ui';

/** Window width from which the paper key is printed four groups per row. */
export const RECOVERY_TABLET_BREAKPOINT = 768;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
}

export interface RecoveryKeyGroupsProps {
  /** The eight printed groups, already normalized (5 characters each). */
  groups: readonly string[];
  /** Force the column count; by default 4 on tablets (>= 768dp) and 2 on phones. */
  groupsPerRow?: number;
  /** Optional red highlight for a group the mod-37 check rejected (1-based index). */
  highlightedGroups?: readonly number[];
}

export function RecoveryKeyGroups({
  groups,
  groupsPerRow,
  highlightedGroups,
}: RecoveryKeyGroupsProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const columns = Math.max(1, groupsPerRow ?? (width >= RECOVERY_TABLET_BREAKPOINT ? 4 : 2));
  const rows = chunk(groups, columns);
  const highlighted = React.useMemo(
    () => new Set<number>(highlightedGroups ?? []),
    [highlightedGroups]
  );

  return (
    <View style={{ gap: spacing[2] }}>
      {rows.map((row, rowIndex) => (
        <View key={`row-${rowIndex}`} style={{ flexDirection: 'row', gap: spacing[2] }}>
          {row.map((group, columnIndex) => {
            const number = rowIndex * columns + columnIndex + 1;
            const isBad = highlighted.has(number);
            return (
              <View
                key={`group-${number}`}
                accessible
                accessibilityLabel={`المجموعة ${number}: ${group.split('').join(' ')}`}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: Math.max(56, touch.min),
                  paddingVertical: spacing[2],
                  paddingHorizontal: spacing[1],
                  borderRadius: radius.input,
                  borderWidth: isBad ? borderWidth.focus : borderWidth.default,
                  borderColor: isBad ? theme.danger : (theme.cardBorder ?? theme.border),
                  backgroundColor: isBad ? theme.expenseSoft : theme.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                }}
              >
                <Text
                  style={{
                    color: isBad ? theme.danger : theme.muted,
                    fontSize: 10.5,
                    fontWeight: '800',
                    textAlign: 'center',
                  }}
                >
                  {number}
                </Text>
                <Text
                  style={{
                    // The group itself is Latin: LTR and a fixed-width face so 0/O
                    // and 1/I can never be confused when the user copies the paper.
                    writingDirection: 'ltr',
                    textAlign: 'center',
                    fontFamily: typography.fontFamily.mono,
                    color: isBad ? theme.danger : theme.text,
                    fontSize: 17,
                    fontWeight: '800',
                    letterSpacing: 1.5,
                  }}
                >
                  {group}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
