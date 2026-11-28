import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, radii, spacing, typography, shadows } from '../../theme';

export default function DestructiveConfirmModal({
  visible,
  title,
  targetName,
  consequence,
  actionLabel = 'Confirm Action',
  isDestructive = true,
  requireReason = false,
  reasonPlaceholder = 'Provide detailed justification (minimum 5 characters)...',
  requirePassword = false,
  loading = false,
  onConfirm,
  onCancel
}) {
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleConfirm = () => {
    if (requireReason && (!reason || reason.trim().length < 5)) {
      setError('A valid reason of at least 5 characters is required.');
      return;
    }
    setError('');
    onConfirm({ reason: reason.trim(), password: password.trim() });
  };

  const handleClose = () => {
    setReason('');
    setPassword('');
    setError('');
    onCancel();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={[styles.iconWrapper, { backgroundColor: isDestructive ? colors.dangerLight : colors.warningLight }]}>
              <Feather
                name={isDestructive ? 'alert-octagon' : 'alert-circle'}
                size={22}
                color={isDestructive ? colors.danger : colors.warning}
              />
            </View>
            <View style={{ flex: 1, marginLeft: spacing.sm }}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.target}>{targetName}</Text>
            </View>
            <TouchableOpacity onPress={handleClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Feather name="x" size={20} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>

          <View style={styles.consequenceBox}>
            <Text style={styles.consequenceText}>{consequence}</Text>
          </View>

          {requireReason && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Reason for this action (Required)</Text>
              <TextInput
                value={reason}
                onChangeText={(t) => { setReason(t); setError(''); }}
                placeholder={reasonPlaceholder}
                placeholderTextColor={colors.textTertiary}
                multiline
                numberOfLines={3}
                style={styles.textInput}
              />
            </View>
          )}

          {requirePassword && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Admin Password Re-entry (Required)</Text>
              <TextInput
                value={password}
                onChangeText={(t) => { setPassword(t); setError(''); }}
                placeholder="Enter your admin password"
                placeholderTextColor={colors.textTertiary}
                secureTextEntry
                style={[styles.textInput, { height: 44 }]}
              />
            </View>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={handleClose} disabled={loading}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: isDestructive ? colors.danger : colors.primary }]}
              onPress={handleConfirm}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.actionBtnText}>{actionLabel}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.65)',
    justifyContent: 'center',
    padding: spacing.base,
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: spacing.lg,
    ...shadows.elevated,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.base,
  },
  iconWrapper: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.h4,
    fontWeight: '700',
    color: colors.text,
  },
  target: {
    ...typography.body,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  consequenceBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: radii.md,
    padding: spacing.base,
    marginBottom: spacing.base,
  },
  consequenceText: {
    ...typography.body,
    fontSize: 13,
    color: '#991B1B',
    lineHeight: 18,
  },
  inputGroup: {
    marginBottom: spacing.base,
  },
  label: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  textInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    ...typography.body,
    fontSize: 13,
    color: colors.text,
    backgroundColor: '#F8FAFC',
    textAlignVertical: 'top',
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
    fontWeight: '600',
  },
  btnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    ...typography.body,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  actionBtn: {
    flex: 1.5,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    ...typography.body,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
