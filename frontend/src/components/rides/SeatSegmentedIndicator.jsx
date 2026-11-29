import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, typography, spacing, radii } from '../../theme';

export default function SeatSegmentedIndicator({ total = 4, available = 2, size = 'medium' }) {
  const totalSeats = Math.max(1, total || 1);
  const availSeats = Math.max(0, Math.min(totalSeats, available !== undefined ? available : totalSeats));
  const occupiedSeats = totalSeats - availSeats;

  const isSmall = size === 'small';
  const dotSize = isSmall ? 8 : 12;

  // Build segments array: occupied seats (filled / muted dark), available seats (emerald green)
  const dots = [];
  for (let i = 0; i < totalSeats; i++) {
    const isOccupied = i < occupiedSeats;
    dots.push(
      <View
        key={i}
        style={[
          styles.dot,
          {
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            backgroundColor: isOccupied ? colors.surfaceLight || '#334155' : colors.accent || '#10B981',
            borderWidth: 1.5,
            borderColor: isOccupied ? colors.border || '#475569' : colors.accent || '#10B981',
          }
        ]}
      />
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.dotsRow}>{dots}</View>
      <Text style={[styles.label, isSmall && styles.labelSmall]}>
        {availSeats === 0 ? (
          <Text style={{ color: colors.danger, fontWeight: '700' }}>Full</Text>
        ) : (
          <Text style={{ color: colors.textSecondary }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>{availSeats}</Text>/{totalSeats} left
          </Text>
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  dot: {
    marginHorizontal: 1,
  },
  label: {
    ...typography.caption,
    fontSize: 12,
    lineHeight: 18,
    paddingVertical: 2,
    includeFontPadding: false,
    color: colors.textSecondary,
    marginLeft: 4,
    fontWeight: '600',
  },
  labelSmall: {
    fontSize: 12,
    lineHeight: 18,
  }
});
