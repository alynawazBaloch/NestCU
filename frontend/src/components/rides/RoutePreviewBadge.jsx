import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, typography, spacing, radii } from '../../theme';

export default function RoutePreviewBadge({ from, to, style }) {
  const getLabel = (loc) => {
    if (!loc) return 'Attock';
    if (typeof loc === 'object') {
      const addr = loc.address || 'Attock';
      // Shorten long addresses for badge presentation
      return addr.length > 22 ? `${addr.substring(0, 20)}...` : addr;
    }
    return String(loc).length > 22 ? `${String(loc).substring(0, 20)}...` : String(loc);
  };

  const fromText = getLabel(from);
  const toText = getLabel(to);

  return (
    <View style={[styles.container, style]}>
      {/* Visual Route Line with Dots */}
      <View style={styles.graphicColumn}>
        <View style={[styles.endpointDot, { backgroundColor: colors.accent }]} />
        <View style={styles.dashedLine} />
        <View style={[styles.endpointDot, { backgroundColor: colors.primary }]} />
      </View>

      {/* Origin & Destination Labels */}
      <View style={styles.textColumn}>
        <View style={styles.row}>
          <Text style={styles.locationLabel} numberOfLines={1}>
            {fromText}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={[styles.locationLabel, { color: colors.text }]} numberOfLines={1}>
            {toText}
          </Text>
        </View>
      </View>

      {/* Mini Highway Direction Pill */}
      <View style={styles.directionPill}>
        <Feather name="navigation" size={12} color={colors.primary} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    marginVertical: spacing.xs,
  },
  graphicColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 14,
    marginRight: spacing.sm,
  },
  endpointDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  dashedLine: {
    width: 1.5,
    height: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginVertical: 2,
  },
  textColumn: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  locationLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  directionPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  }
});
