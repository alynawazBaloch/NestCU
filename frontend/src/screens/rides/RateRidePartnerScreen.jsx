import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withSequence, withTiming } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii } from '../../theme';
import api from '../../utils/api';
import AnimatedButton from '../../components/animated/AnimatedButton';
import Toast from '../../components/animated/Toast';
import GlassCard from '../../components/glass/GlassCard';

export default function RateRidePartnerScreen({ route, navigation }) {
  const params = route?.params || {};
  const { rideId, targetUserId } = params;
  const toastRef = useRef(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [showedUp, setShowedUp] = useState(true);
  const [loading, setLoading] = useState(false);

  const starScales = [useSharedValue(1), useSharedValue(1), useSharedValue(1), useSharedValue(1), useSharedValue(1)];

  const animateStar = (index) => {
    starScales[index].value = withSequence(
      withTiming(1.5, { duration: 150 }),
      withSpring(1)
    );
  };

  const handleSelectStar = (stars) => {
    setRating(stars);
    for (let i = 0; i < stars; i++) {
      animateStar(i);
    }
  };

  const handleSubmit = async () => {
    if (!rideId || rating < 1) return;
    setLoading(true);

    try {
      await api.post(`/rides/${rideId}/rate`, {
        rating,
        comment,
        targetUserId,
        showedUp
      });
      setLoading(false);
      toastRef.current?.show('Rating submitted successfully! ⭐', 'success');
      setTimeout(() => {
        navigation.goBack();
      }, 1400);
    } catch (err) {
      setLoading(false);
      const status = err.response ? err.response.status : 500;
      if (status === 409) {
        toastRef.current?.show("You've already rated this trip.", 'error');
      } else {
        const errorMsg = err.response?.data?.error || 'Failed to submit rating';
        toastRef.current?.show(errorMsg, 'error');
      }
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: spacing.xs }}>
          <Feather name="x" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Rate Your Ride</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <GlassCard style={styles.card}>
          <Text style={styles.title}>How was your trip?</Text>
          <Text style={styles.subtext}>Your rating helps maintain high trust and safety in NestCU campus rides.</Text>

          {/* Stars Container */}
          <View style={styles.starsContainer}>
            {[1, 2, 3, 4, 5].map((star, idx) => {
              const isFilled = star <= rating;
              const starStyle = useAnimatedStyle(() => ({
                transform: [{ scale: starScales[idx].value }]
              }));

              return (
                <TouchableOpacity key={star} onPress={() => handleSelectStar(star)} activeOpacity={0.7}>
                  <Animated.View style={starStyle}>
                    <Feather 
                      name="star" 
                      size={36} 
                      color={isFilled ? colors.warning : colors.border} 
                      style={isFilled && { textShadowColor: colors.warningLight, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 8 }}
                    />
                  </Animated.View>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* No-Show / Reliability Signal */}
          <View style={styles.showUpSection}>
            <Text style={styles.showUpTitle}>Did they show up for the ride?</Text>
            <View style={styles.showUpRow}>
              <TouchableOpacity
                style={[styles.showUpChip, showedUp && styles.showUpChipYes]}
                onPress={() => setShowedUp(true)}
              >
                <Feather name="check-circle" size={16} color={showedUp ? colors.accent : colors.textSecondary} style={{ marginRight: 6 }} />
                <Text style={[styles.showUpText, showedUp && { color: colors.accent, fontWeight: '700' }]}>
                  Yes, Showed Up
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.showUpChip, !showedUp && styles.showUpChipNo]}
                onPress={() => setShowedUp(false)}
              >
                <Feather name="x-circle" size={16} color={!showedUp ? colors.danger : colors.textSecondary} style={{ marginRight: 6 }} />
                <Text style={[styles.showUpText, !showedUp && { color: colors.danger, fontWeight: '700' }]}>
                  No, Missed Pickup
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Comment input */}
          <TextInput
            value={comment}
            onChangeText={setComment}
            maxLength={200}
            multiline
            placeholder="Share feedback on punctuality, vehicle, or driving (optional)..."
            placeholderTextColor={colors.textTertiary}
            style={styles.commentInput}
          />
          <Text style={styles.counterText}>{comment.length}/200</Text>

          <AnimatedButton
            title="Submit Review"
            onPress={handleSubmit}
            loading={loading}
            disabled={rating < 1}
            style={[styles.submitBtn, rating < 1 && { opacity: 0.5 }]}
          />
        </GlassCard>
      </ScrollView>

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  scrollContent: { padding: spacing.xl },
  card: { padding: spacing.xl, borderRadius: radii.xl, alignItems: 'center' },
  title: { ...typography.h2, color: colors.text, marginBottom: spacing.xs, textAlign: 'center' },
  subtext: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.xl },
  starsContainer: { flexDirection: 'row', gap: spacing.base, marginBottom: spacing.xl },
  showUpSection: { width: '100%', paddingVertical: spacing.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, marginBottom: spacing.base, alignItems: 'center' },
  showUpTitle: { ...typography.bodySmall, fontWeight: '700', color: colors.text, marginBottom: spacing.sm },
  showUpRow: { flexDirection: 'row', gap: spacing.sm },
  showUpChip: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radii.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  showUpChipYes: { borderColor: colors.accent, backgroundColor: 'rgba(16, 185, 129, 0.12)' },
  showUpChipNo: { borderColor: colors.danger, backgroundColor: 'rgba(239, 68, 68, 0.12)' },
  showUpText: { ...typography.bodySmall, color: colors.textSecondary },
  commentInput: { width: '100%', height: 110, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, padding: spacing.base, ...typography.body, color: colors.text, backgroundColor: 'rgba(15, 23, 42, 0.4)', textAlignVertical: 'top' },
  counterText: { alignSelf: 'flex-end', ...typography.caption, color: colors.textTertiary, marginTop: 4, marginBottom: spacing.lg },
  submitBtn: { width: '100%' }
});
