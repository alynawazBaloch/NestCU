import React, { useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { colors, radii, spacing, typography, shadows } from '../../theme';
import { triggerHaptic } from '../../utils/haptics';

export default function ShowcaseCard({
  title,
  subtitle,
  location,
  imageUrl,
  rating,
  price,
  tag,
  isSaved = false,
  onSavePress,
  onPress,
  width = 240,
  height = 300,
  style
}) {
  const [imageError, setImageError] = useState(false);
  const heartScale = useSharedValue(1);

  const heartAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }]
  }));

  const handleSave = (e) => {
    e.stopPropagation?.();
    triggerHaptic('selection');
    heartScale.value = withSpring(1.35, { damping: 4, stiffness: 200 }, () => {
      heartScale.value = withSpring(1);
    });
    if (onSavePress) onSavePress();
  };

  return (
    <TouchableOpacity 
      activeOpacity={0.9} 
      onPress={onPress}
      style={[styles.card, { width, height }, style]}
    >
      {/* Background Image / Gradient */}
      {imageUrl && !imageError ? (
        <ExpoImage
          source={{ uri: imageUrl }}
          style={styles.image}
          contentFit="cover"
          transition={300}
          onError={() => setImageError(true)}
        />
      ) : (
        <LinearGradient
          colors={['#1E3A8A', '#0F172A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.gradientFallback}
        >
          <Feather name="image" size={36} color="rgba(255,255,255,0.25)" />
        </LinearGradient>
      )}

      {/* Subtle top-down overlay for contrast */}
      <LinearGradient
        colors={['rgba(0,0,0,0.3)', 'transparent', 'rgba(0,0,0,0.5)']}
        style={StyleSheet.absoluteFill}
      />

      {/* Top Floating Tag & Bookmark Button */}
      <View style={styles.topRow}>
        {tag ? (
          <View style={styles.tagBadge}>
            <Text style={styles.tagText}>{tag}</Text>
          </View>
        ) : <View />}

        <TouchableOpacity 
          onPress={handleSave} 
          style={styles.floatingHeartBtn}
          activeOpacity={0.8}
        >
          <Animated.View style={heartAnimatedStyle}>
            <Feather 
              name="heart" 
              size={18} 
              color={isSaved ? colors.danger : '#FFFFFF'} 
            />
          </Animated.View>
        </TouchableOpacity>
      </View>

      {/* Bottom Floating Dark Frosted Glass Overlay Bar */}
      <View style={styles.bottomOverlay}>
        <View style={styles.glassBar}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.titleText} numberOfLines={1}>{title}</Text>
            <View style={styles.locationRow}>
              <Feather name="map-pin" size={12} color="rgba(255,255,255,0.7)" style={{ marginRight: 4 }} />
              <Text style={styles.locationText} numberOfLines={1}>
                {location || subtitle || 'COMSATS Attock'}
              </Text>
            </View>
          </View>

          {/* Right Side: Rating or Price */}
          <View style={styles.rightBadgeContainer}>
            {price !== undefined && price !== null ? (
              <View style={styles.priceCol}>
                <Text style={styles.priceLabel}>Price</Text>
                <Text style={styles.priceValue}>{typeof price === 'number' ? `PKR ${price.toLocaleString()}` : price}</Text>
              </View>
            ) : rating !== undefined && rating !== null ? (
              <View style={styles.ratingBadge}>
                <Feather name="star" size={12} color="#FBBF24" style={{ marginRight: 3 }} />
                <Text style={styles.ratingText}>{Number(rating).toFixed(1)}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 4,
    position: 'relative',
    justifyContent: 'space-between',
  },
  image: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  gradientFallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    zIndex: 10,
  },
  tagBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radii.full,
  },
  tagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  floatingHeartBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomOverlay: {
    padding: 12,
    zIndex: 10,
  },
  glassBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  locationText: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 11,
    fontWeight: '500',
  },
  rightBadgeContainer: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  priceCol: {
    alignItems: 'flex-end',
  },
  priceLabel: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 9,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  priceValue: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 1,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: radii.full,
  },
  ratingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
