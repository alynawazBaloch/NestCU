import React, { useState } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { colors, radii, shadows } from '../../theme';

// Deterministic gradient palettes
const GRADIENTS = [
  ['#4F46E5', '#7C3AED'], // Indigo -> Violet
  ['#2563EB', '#06B6D4'], // Blue -> Cyan
  ['#059669', '#10B981'], // Emerald -> Teal
  ['#D97706', '#F59E0B'], // Amber -> Yellow
  ['#DC2626', '#E11D48'], // Red -> Rose
  ['#7C2D12', '#EA580C'], // Rust -> Orange
  ['#0F766E', '#0D9488'], // Deep Teal
  ['#4338CA', '#3B82F6'], // Royal Blue
  ['#6D28D9', '#9333EA'], // Purple
  ['#1E293B', '#334155'], // Slate / Dark Midnight
];

function getGradientIndex(str) {
  if (!str) return 0;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % GRADIENTS.length;
}

export default function BookCoverPlaceholder({
  title = 'Textbook',
  author = '',
  courseCode = '',
  coverPhoto = null,
  isBundle = false,
  style,
  height = 140,
  compact = false
}) {
  const [imgError, setImgError] = useState(false);

  if (coverPhoto && !imgError) {
    return (
      <View style={[styles.container, { height }, style]}>
        <ExpoImage 
          source={{ uri: coverPhoto }} 
          style={styles.image} 
          contentFit="cover"
          transition={300}
          onError={() => setImgError(true)}
        />
        {isBundle && (
          <View style={styles.bundleTag}>
            <Feather name="package" size={10} color="#FFFFFF" />
            <Text style={styles.bundleTagText}>Bundle</Text>
          </View>
        )}
      </View>
    );
  }

  const hashKey = (courseCode || title || 'Book').toUpperCase();
  const gradientColors = GRADIENTS[getGradientIndex(hashKey)];

  return (
    <View style={[styles.container, { height }, style]}>
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      >
        {/* Book Spine Left Shadow Line */}
        <View style={styles.spineHighlight} />
        <View style={styles.spineShadow} />

        {/* Content Container */}
        <View style={[styles.content, compact && styles.compactContent]}>
          {courseCode ? (
            <View style={styles.courseBadge}>
              <Text style={styles.courseBadgeText} numberOfLines={1}>{courseCode}</Text>
            </View>
          ) : isBundle ? (
            <View style={styles.courseBadge}>
              <Text style={styles.courseBadgeText}>BUNDLE SET</Text>
            </View>
          ) : (
            <Feather name="book-open" size={compact ? 12 : 16} color="rgba(255,255,255,0.7)" />
          )}

          <View style={styles.titleWrapper}>
            <Text 
              style={[styles.title, compact ? styles.compactTitle : null]} 
              numberOfLines={compact ? 2 : 3}
            >
              {title}
            </Text>
            {author ? (
              <Text 
                style={[styles.author, compact ? styles.compactAuthor : null]} 
                numberOfLines={1}
              >
                {author}
              </Text>
            ) : null}
          </View>

          {isBundle && (
            <View style={styles.bundleFooter}>
              <Feather name="package" size={11} color="#FFFFFF" />
              <Text style={styles.bundleFooterText}>Complete Set</Text>
            </View>
          )}
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    ...shadows.card,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  gradient: {
    flex: 1,
    padding: 8,
    position: 'relative',
    justifyContent: 'space-between',
  },
  spineHighlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 4,
    width: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  spineShadow: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 6,
    width: 2,
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
  content: {
    flex: 1,
    paddingLeft: 8,
    justifyContent: 'space-between',
  },
  compactContent: {
    paddingLeft: 6,
  },
  courseBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: radii.sm,
  },
  courseBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  titleWrapper: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 16,
    letterSpacing: -0.2,
    textShadowColor: 'rgba(0, 0, 0, 0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  compactTitle: {
    fontSize: 11,
    lineHeight: 14,
  },
  author: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
  compactAuthor: {
    fontSize: 8,
  },
  bundleTag: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: radii.sm,
  },
  bundleTagText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  bundleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: radii.sm,
    alignSelf: 'flex-start',
  },
  bundleFooterText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '700',
  },
});
