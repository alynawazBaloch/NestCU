import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeInUp, FadeOutDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveRideStore } from '../../store/activeRideStore';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import GlassCard from '../glass/GlassCard';

export default function FloatingActiveRidePill() {
  const { activeRide } = useActiveRideStore();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  if (!activeRide || activeRide.status !== 'in_progress') {
    return null;
  }

  const capsuleBottom = Math.max(insets.bottom + 8, 16);
  const pillBottom = capsuleBottom + 82;

  const destAddress = typeof activeRide.to === 'object' 
    ? (activeRide.to?.address || 'Destination') 
    : (activeRide.to || 'Destination');
  const shortDest = destAddress.length > 18 ? `${destAddress.slice(0, 16)}...` : destAddress;
  const etaText = activeRide.etaInfo?.formattedEta 
    ? (activeRide.etaInfo.isArrivingNow ? 'Arriving now' : `${activeRide.etaInfo.formattedEta} away`)
    : 'In progress';

  const handlePress = () => {
    navigation.navigate('RideLiveTracking', { id: activeRide.rideId });
  };

  return (
    <Animated.View entering={FadeInUp.springify()} exiting={FadeOutDown} style={[styles.container, { bottom: pillBottom }]} pointerEvents="box-none">
      <TouchableOpacity activeOpacity={0.85} onPress={handlePress} style={styles.touchable}>
        <GlassCard style={styles.pillCard}>
          <View style={styles.pulseDot} />
          <View style={styles.infoCol}>
            <Text style={styles.titleText}>🚗 {etaText}</Text>
            <Text style={styles.subText}>To: {shortDest}</Text>
          </View>
          <View style={styles.arrowBadge}>
            <Feather name="chevron-right" size={16} color="#FFFFFF" />
          </View>
        </GlassCard>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 85, // Sits comfortably above floating bottom tab bar
    left: spacing.xl,
    right: spacing.xl,
    zIndex: 999,
    alignItems: 'center',
  },
  touchable: {
    width: '100%',
    maxWidth: 380,
  },
  pillCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: radii.full,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    ...shadows.lg,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
    marginRight: spacing.sm,
  },
  infoCol: {
    flex: 1,
  },
  titleText: {
    ...typography.bodySmall,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  subText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  arrowBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
});
