import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Alert,
  Modal
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { WebView } from 'react-native-webview';

export default function ResourceDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const currentUser = useAuthStore(state => state.user);

  const [loading, setLoading] = useState(true);
  const [resource, setResource] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [avgRating, setAvgRating] = useState(0);
  const [ratingCount, setRatingCount] = useState(0);

  // Review Form State
  const [userRating, setUserRating] = useState(5);
  const [userComment, setUserComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  // WebView Preview State
  const [showPreview, setShowPreview] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const isSafeCloudinaryUrl = (url) => {
    if (!url || typeof url !== 'string') return false;
    // Reject dangerous pseudo-protocols
    const lower = url.trim().toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('file:')) {
      return false;
    }
    // Must be https: and belong to cloudinary or trusted cdn
    if (!lower.startsWith('https://')) return false;
    return lower.includes('cloudinary.com');
  };

  const fetchDetails = async () => {
    try {
      const res = await api.get(`/resources/${id}`);
      setResource(res.data.resource);
      setReviews(res.data.reviews || []);
      setAvgRating(res.data.avgRating || 0);
      setRatingCount(res.data.ratingCount || 0);

      // Check if user has saved this
      if (currentUser?.savedResources?.includes(id)) {
        setIsSaved(true);
      }
    } catch (err) {
      console.error('Error fetching resource details:', err);
      Alert.alert('Error', 'Failed to load resource details.');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
  }, [id]);

  const handleToggleSave = async () => {
    try {
      const res = await api.post(`/resources/${resource._id}/save`);
      setIsSaved(res.data.saved);
      Alert.alert('Saved', res.data.message || 'Bookmark updated');
    } catch (err) {
      console.error('Failed to toggle bookmark:', err);
    }
  };

  const handleReport = () => {
    Alert.prompt
      ? Alert.prompt(
          'Report Resource',
          'Please describe why you are reporting this resource:',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Report',
              style: 'destructive',
              onPress: async (reason) => {
                if (!reason || !reason.trim()) return;
                try {
                  await api.post('/reports', {
                    type: 'listing',
                    module: 'resources',
                    refId: resource._id,
                    reason: reason.trim()
                  });
                  Alert.alert('Reported', 'Thank you. Our team will review this resource.');
                } catch (e) {
                  Alert.alert('Error', 'Could not submit report.');
                }
              }
            }
          ]
        )
      : Alert.alert(
          'Report Resource',
          'Are you sure you want to report this resource for moderation?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Report',
              style: 'destructive',
              onPress: async () => {
                try {
                  await api.post('/reports', {
                    type: 'listing',
                    module: 'resources',
                    refId: resource._id,
                    reason: 'Flagged for moderation by student'
                  });
                  Alert.alert('Reported', 'Thank you. Our team will review this resource.');
                } catch (e) {
                  Alert.alert('Error', 'Could not submit report.');
                }
              }
            }
          ]
        );
  };

  const handleDownload = async () => {
    if (!isSafeCloudinaryUrl(resource.fileUrl)) {
      Alert.alert('Security Notice', 'Unable to preview this file because the file URL is not hosted on a trusted Cloudinary domain.');
      return;
    }

    try {
      // Increment download count
      await api.put(`/resources/${resource._id}/download`);
      setResource(prev => ({ ...prev, downloadCount: (prev.downloadCount || 0) + 1 }));

      // Show WebView Preview
      setShowPreview(true);
    } catch (err) {
      console.error('Failed to increment download count:', err);
      // Fallback: still show preview
      setShowPreview(true);
    }
  };

  const handleAddRating = async () => {
    setSubmittingRating(true);

    try {
      const res = await api.post(`/resources/${resource._id}/rate`, {
        rating: userRating,
        comment: userComment.trim() || undefined
      });

      Alert.alert('Success', 'Rating submitted successfully!');
      setUserComment('');
      fetchDetails(); // Reload data
    } catch (err) {
      console.error('Failed to submit rating:', err);
      Alert.alert('Error', err.response?.data?.error || 'Failed to submit rating.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const getFileIcon = (fileType = '') => {
    const type = fileType.toLowerCase();
    if (type.includes('pdf')) return 'file-text';
    if (type.includes('doc')) return 'file';
    if (type.includes('ppt') || type.includes('presentation')) return 'tv';
    return 'download';
  };

  const hasAlreadyRated = reviews.some(rev => rev.reviewer?._id === currentUser?._id);

  // Compute rating breakdown percentages
  const ratingDistribution = [0, 0, 0, 0, 0]; // Index 0 is 1 star, Index 4 is 5 star
  reviews.forEach(rev => {
    if (rev.rating >= 1 && rev.rating <= 5) {
      ratingDistribution[rev.rating - 1]++;
    }
  });

  if (loading || !resource) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{resource.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <TouchableOpacity onPress={handleToggleSave} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather 
              name="bookmark" 
              size={22} 
              color={isSaved ? colors.primary : colors.text} 
              style={isSaved && { fill: colors.primary }} 
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleReport} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="flag" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* File Info Header */}
        <View style={styles.resourceHeaderCard}>
          <View style={styles.fileIconBigBg}>
            <Feather name={getFileIcon(resource.fileType)} size={32} color={colors.primary} />
            <Text style={styles.fileExtensionText}>{resource.fileType.toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.resTitle}>{resource.title}</Text>
            
            {/* Chips */}
            <View style={styles.chipsRow}>
              <View style={styles.courseChip}>
                <Text style={styles.courseText}>{resource.courseCode}</Text>
              </View>
              <View style={styles.semChip}>
                <Text style={styles.semText}>Semester {resource.semester}</Text>
              </View>
              <View style={styles.typeChip}>
                <Text style={styles.typeText}>{resource.type}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Admin Recommended Banner */}
        {resource.isRecommended && (
          <View style={styles.adminVerifyCard}>
            <Feather name="shield" size={20} color={colors.accent} />
            <Text style={styles.adminVerifyText}>Verified by NestCU Admin</Text>
          </View>
        )}

        {/* Stats Row */}
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{resource.downloadCount || 0}</Text>
            <Text style={styles.statLabel}>Downloads</Text>
          </View>
          <View style={styles.statBox}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <Text style={styles.statNumber}>{avgRating.toFixed(1)}</Text>
              <Feather name="star" size={14} color={colors.warning} />
            </View>
            <Text style={styles.statLabel}>{ratingCount} reviews</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{(resource.description?.length ? 'Yes' : 'No')}</Text>
            <Text style={styles.statLabel}>Has Info</Text>
          </View>
        </View>

        {/* Description */}
        {resource.description ? (
          <View style={styles.descriptionSection}>
            <Text style={styles.sectionHeader}>Description</Text>
            <Text style={styles.descriptionText}>{resource.description}</Text>
          </View>
        ) : null}

        {/* Uploader Card */}
        <TouchableOpacity 
          style={styles.uploaderCard}
          onPress={() => navigation.navigate('UserProfile', { id: resource.uploader?._id })}
          activeOpacity={0.8}
        >
          <View style={styles.avatarMini}>
            <Text style={styles.avatarLetter}>{resource.uploader?.name?.charAt(0)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.uploaderName}>Uploaded by {resource.uploader?.name}</Text>
            <Text style={styles.uploaderMeta}>
              {resource.uploader?.department} • {resource.uploader?.yearOfStudy}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Download/Preview Button */}
        <TouchableOpacity style={styles.downloadBtn} onPress={handleDownload}>
          <Feather name="eye" size={20} color="#fff" />
          <Text style={styles.downloadBtnText}>Preview & Download File</Text>
        </TouchableOpacity>

        {/* Rating Breakdown */}
        <View style={styles.breakdownContainer}>
          <Text style={styles.sectionHeader}>Ratings Breakdown</Text>
          
          {[5, 4, 3, 2, 1].map((stars) => {
            const count = ratingDistribution[stars - 1] || 0;
            const pct = ratingCount > 0 ? (count / ratingCount) * 100 : 0;
            return (
              <View key={stars} style={styles.breakdownRow}>
                <Text style={styles.starLabel}>{stars} star</Text>
                <View style={styles.barBg}>
                  <View style={[styles.barFill, { width: `${pct}%` }]} />
                </View>
                <Text style={styles.countText}>{count}</Text>
              </View>
            );
          })}
        </View>

        {/* Add Rating Form */}
        {!hasAlreadyRated && (
          <View style={styles.addRatingContainer}>
            <Text style={styles.sectionHeader}>Add Rating</Text>
            
            {/* Stars Selector */}
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => {
                const isActive = star <= userRating;
                return (
                  <TouchableOpacity key={star} onPress={() => setUserRating(star)}>
                    <Feather 
                      name="star" 
                      size={32} 
                      color={isActive ? colors.warning : colors.border} 
                      style={isActive && { fill: colors.warning }}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Optional Comment */}
            <TextInput
              placeholder="Add optional review comment... (max 200 chars)"
              value={userComment}
              onChangeText={setUserComment}
              maxLength={200}
              multiline
              numberOfLines={3}
              style={styles.commentInput}
              placeholderTextColor={colors.textSecondary}
            />

            <TouchableOpacity 
              style={[styles.submitRatingBtn, submittingRating && { opacity: 0.7 }]}
              onPress={handleAddRating}
              disabled={submittingRating}
            >
              {submittingRating ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitRatingBtnText}>Submit Rating</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* Reviews List */}
        <Text style={styles.sectionHeader}>Reviews</Text>
        {reviews.length === 0 ? (
          <View style={styles.emptyReviews}>
            <Text style={styles.emptyReviewsText}>No reviews yet. Be the first to review!</Text>
          </View>
        ) : (
          reviews.map((rev) => (
            <View key={rev._id} style={styles.reviewCard}>
              <View style={styles.reviewHeader}>
                <View style={styles.avatarMini}>
                  <Text style={styles.avatarLetter}>{rev.reviewer?.name?.charAt(0)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.reviewerName}>{rev.reviewer?.name}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Text style={styles.reviewerMeta}>Rated: {rev.rating}</Text>
                    <Feather name="star" size={11} color={colors.warning} />
                  </View>
                </View>
              </View>
              {rev.comment ? (
                <Text style={styles.reviewComment}>{rev.comment}</Text>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>

      {/* WebView File Preview Modal */}
      {showPreview && (
        <Modal
          visible={showPreview}
          animationType="slide"
          onRequestClose={() => setShowPreview(false)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
            <View style={styles.browserHeader}>
              <Text style={styles.browserTitle} numberOfLines={1}>{resource.title}</Text>
              <TouchableOpacity onPress={() => setShowPreview(false)} style={styles.closeBrowserBtn}>
                <Feather name="x" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <WebView source={{ uri: resource.fileUrl }} style={{ flex: 1 }} />
          </SafeAreaView>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    padding: spacing.base, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h4, color: colors.text, fontWeight: '700', flex: 1, marginHorizontal: spacing.base },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: spacing.base, paddingBottom: 60 },
  
  resourceHeaderCard: { 
    flexDirection: 'row', 
    gap: spacing.base, 
    alignItems: 'center', 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.base,
    ...shadows.card 
  },
  fileIconBigBg: { 
    width: 64, 
    height: 64, 
    borderRadius: radii.md, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border 
  },
  fileExtensionText: { fontSize: 10, fontWeight: '800', color: colors.primary, marginTop: 2 },
  resTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  chipsRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm, flexWrap: 'wrap' },
  courseChip: { backgroundColor: colors.backgroundAlt, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  courseText: { fontSize: 10, fontWeight: '700', color: colors.textSecondary },
  semChip: { backgroundColor: colors.primaryLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  semText: { fontSize: 10, fontWeight: '600', color: colors.primary },
  typeChip: { backgroundColor: colors.warningLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  typeText: { fontSize: 10, fontWeight: '700', color: colors.warning },
  
  adminVerifyCard: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.sm, 
    backgroundColor: '#F0FDF4', 
    borderWidth: 1.5, 
    borderColor: colors.accent, 
    borderRadius: radii.md, 
    padding: spacing.base, 
    marginBottom: spacing.base 
  },
  adminVerifyText: { ...typography.body, color: colors.accent, fontWeight: '700' },

  statsRow: { 
    flexDirection: 'row', 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.lg, 
    paddingVertical: spacing.md, 
    marginBottom: spacing.lg,
    ...shadows.card 
  },
  statBox: { flex: 1, alignItems: 'center' },
  statNumber: { ...typography.h3, color: colors.text, fontWeight: '700' },
  statLabel: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 },
  
  descriptionSection: { marginBottom: spacing.lg },
  sectionHeader: { ...typography.h4, color: colors.text, fontWeight: '700', marginBottom: spacing.sm },
  descriptionText: { ...typography.body, color: colors.text, lineHeight: 22 },
  
  uploaderCard: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.sm, 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    padding: spacing.md, 
    marginBottom: spacing.lg,
    ...shadows.card 
  },
  uploaderName: { fontSize: 12, fontWeight: '600', color: colors.text },
  uploaderMeta: { fontSize: 10, color: colors.textSecondary },
  avatarMini: { 
    width: 32, 
    height: 32, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetter: { fontSize: 11, color: colors.primary, fontWeight: '700' },

  downloadBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.sm, 
    backgroundColor: colors.primary, 
    borderRadius: radii.md, 
    paddingVertical: spacing.md, 
    marginBottom: spacing.xl,
    ...shadows.card 
  },
  downloadBtnText: { ...typography.body, fontWeight: '700', color: '#fff' },

  breakdownContainer: { marginBottom: spacing.xl },
  breakdownRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  starLabel: { fontSize: 12, color: colors.textSecondary, width: 45 },
  barBg: { flex: 1, height: 8, backgroundColor: colors.border, borderRadius: radii.sm, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.warning },
  countText: { fontSize: 12, color: colors.textSecondary, width: 20, textAlign: 'right' },

  addRatingContainer: { 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.xl,
    ...shadows.card 
  },
  starsRow: { flexDirection: 'row', gap: spacing.base, justifyContent: 'center', marginVertical: spacing.md },
  commentInput: { 
    backgroundColor: colors.background, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    ...typography.body, 
    color: colors.text,
    height: 80,
    textAlignVertical: 'top',
    marginBottom: spacing.md 
  },
  submitRatingBtn: { 
    backgroundColor: colors.primary, 
    borderRadius: radii.md, 
    paddingVertical: spacing.sm, 
    alignItems: 'center' 
  },
  submitRatingBtnText: { ...typography.bodySmall, fontWeight: '700', color: '#fff' },

  emptyReviews: { padding: spacing.lg, alignItems: 'center' },
  emptyReviewsText: { ...typography.bodySmall, color: colors.textSecondary, fontStyle: 'italic' },
  reviewCard: { 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    padding: spacing.base, 
    marginBottom: spacing.sm,
    ...shadows.card 
  },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  reviewerName: { fontSize: 12, fontWeight: '600', color: colors.text },
  reviewerMeta: { fontSize: 10, color: colors.warning, fontWeight: '700', marginTop: 2 },
  reviewComment: { ...typography.bodySmall, color: colors.text, lineHeight: 18 },

  browserHeader: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    padding: spacing.base, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border 
  },
  browserTitle: { ...typography.bodySmall, color: colors.textSecondary, flex: 1, marginRight: spacing.base },
  closeBrowserBtn: { padding: spacing.xs }
});
