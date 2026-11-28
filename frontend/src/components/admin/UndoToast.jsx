import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, radii, spacing, typography, shadows } from '../../theme';

export default function UndoToast({ visible, message, onUndo, onDismiss }) {
  if (!visible) return null;

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Feather name="check-circle" size={18} color="#10B981" style={{ marginRight: spacing.sm }} />
        <Text style={styles.text} numberOfLines={2}>{message}</Text>
        {onUndo && (
          <TouchableOpacity onPress={onUndo} style={styles.undoBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.undoText}>UNDO</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={onDismiss} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Feather name="x" size={16} color="#94A3B8" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 24,
    left: spacing.base,
    right: spacing.base,
    zIndex: 9999,
  },
  content: {
    backgroundColor: '#1E293B',
    borderRadius: radii.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadows.elevated,
  },
  text: {
    ...typography.body,
    fontSize: 13,
    color: '#F8FAFC',
    flex: 1,
  },
  undoBtn: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.sm,
    marginLeft: spacing.sm,
  },
  undoText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#38BDF8',
    letterSpacing: 0.5,
  },
  closeBtn: {
    marginLeft: spacing.sm,
    padding: 2,
  },
});
