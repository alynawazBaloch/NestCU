import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, radii, typography } from '../../theme';

export default function AdminStatusBadge({ status, size = 'medium' }) {
  const norm = (status || '').toLowerCase();

  let bg = '#E2E8F0';
  let text = '#475569';
  let label = status ? status.toUpperCase() : 'UNKNOWN';

  switch (norm) {
    case 'active':
    case 'approved':
      bg = '#DCFCE7';
      text = '#15803D';
      label = norm === 'approved' ? 'APPROVED' : 'ACTIVE';
      break;
    case 'suspended':
    case 'changes_requested':
      bg = '#FEF3C7';
      text = '#B45309';
      label = norm === 'changes_requested' ? 'CHANGES REQ.' : 'SUSPENDED';
      break;
    case 'banned':
    case 'rejected':
    case 'emergency':
    case 'safety_emergency':
      bg = '#FEE2E2';
      text = '#B91C1C';
      label = norm === 'safety_emergency' || norm === 'emergency' ? 'EMERGENCY' : (norm === 'rejected' ? 'REJECTED' : 'BANNED');
      break;
    case 're_review':
      bg = '#EDE9FE';
      text = '#6D28D9';
      label = 'RE-REVIEW';
      break;
    case 'pending':
      bg = '#E0F2FE';
      text = '#0369A1';
      label = 'PENDING';
      break;
    case 'resolved':
      bg = '#D1FAE5';
      text = '#047857';
      label = 'RESOLVED';
      break;
    case 'dismissed':
      bg = '#F1F5F9';
      text = '#64748B';
      label = 'DISMISSED';
      break;
    default:
      break;
  }

  const isSmall = size === 'small';

  return (
    <View style={[styles.badge, { backgroundColor: bg }, isSmall && styles.badgeSmall]}>
      <Text style={[styles.text, { color: text }, isSmall && styles.textSmall]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeSmall: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  text: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  textSmall: {
    fontSize: 9,
    fontWeight: '700',
  },
});
