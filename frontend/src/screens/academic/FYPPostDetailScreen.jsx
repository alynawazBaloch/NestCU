import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Modal
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { WebView } from 'react-native-webview';

export default function FYPPostDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const currentUser = useAuthStore(state => state.user);

  const [loading, setLoading] = useState(true);
  const [post, setPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  // WebView Modal
  const [webViewUrl, setWebViewUrl] = useState(null);

  const fetchPostDetails = async () => {
    try {
      const res = await api.get(`/fyp/${id}`);
      setPost(res.data.post);
      setComments(res.data.comments || []);
      if (currentUser?.savedFYP?.includes(id)) {
        setIsSaved(true);
      }
    } catch (err) {
      console.error('Error fetching post details:', err);
      Alert.alert('Error', 'Failed to load post details.');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPostDetails();
  }, [id]);

  const isAuthor = post?.author?._id === currentUser?._id;
  const isMember = post?.members?.some(m => m.user?._id === currentUser?._id && m.status === 'accepted');
  const hasRequested = post?.members?.some(m => m.user?._id === currentUser?._id && m.status === 'pending');

  const handleVote = async (voteType) => {
    if (!post) return;
    
    // Save current votes state for fallback
    const oldUpvotes = [...post.upvotes];
    const oldDownvotes = [...post.downvotes];
    
    const userId = currentUser._id;
    let newUpvotes = [...post.upvotes];
    let newDownvotes = [...post.downvotes];

    // Optimistic Update
    if (voteType === 'upvote') {
      newDownvotes = newDownvotes.filter(id => id !== userId);
      if (newUpvotes.includes(userId)) {
        newUpvotes = newUpvotes.filter(id => id !== userId);
      } else {
        newUpvotes.push(userId);
      }
    } else {
      newUpvotes = newUpvotes.filter(id => id !== userId);
      if (newDownvotes.includes(userId)) {
        newDownvotes = newDownvotes.filter(id => id !== userId);
      } else {
        newDownvotes.push(userId);
      }
    }

    setPost({ ...post, upvotes: newUpvotes, downvotes: newDownvotes });

    try {
      const res = await api.post(`/fyp/${post._id}/vote`, { type: voteType });
      // Update with exact server values
      setPost(prev => ({
        ...prev,
        upvotes: res.data.upvotes,
        downvotes: res.data.downvotes
      }));
    } catch (err) {
      console.error('Voting failed:', err);
      const errorMsg = err.response?.data?.error || 'Failed to submit vote.';
      Alert.alert('Error', errorMsg);
      // Rollback
      setPost(prev => ({ ...prev, upvotes: oldUpvotes, downvotes: oldDownvotes }));
    }
  };

  const handleJoinRequest = async () => {
    try {
      const res = await api.post(`/fyp/${post._id}/join`);
      setPost(prev => ({ ...prev, members: res.data.members }));
      Alert.alert('Success', 'Join request sent successfully.');
    } catch (err) {
      console.error('Failed to send join request:', err);
      const errorMsg = err.response?.data?.error || 'Failed to request joining.';
      Alert.alert('Error', errorMsg);
    }
  };

  const handleManageRequest = async (targetUserId, status) => {
    try {
      const res = await api.put(`/fyp/${post._id}/join/${targetUserId}`, { status });
      setPost(res.data.post);
      Alert.alert('Success', `Request has been ${status === 'accepted' ? 'accepted' : 'declined'}.`);
    } catch (err) {
      console.error('Failed to manage request:', err);
      const errorMsg = err.response?.data?.error || 'Failed to update request.';
      Alert.alert('Error', errorMsg);
    }
  };

  const handleAddComment = async () => {
    if (newComment.trim().length < 5) return;
    setSubmittingComment(true);

    try {
      const res = await api.post(`/fyp/${post._id}/comment`, { text: newComment.trim() });
      setComments([...comments, res.data.comment]);
      setNewComment('');
    } catch (err) {
      console.error('Failed to add comment:', err);
      Alert.alert('Error', 'Failed to add comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeletePost = () => {
    setShowOptionsModal(false);
    Alert.alert(
      'Delete Post',
      'Are you sure you want to delete this FYP post? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/fyp/${post._id}`);
              Alert.alert('Deleted', 'Post deleted successfully.');
              navigation.goBack();
            } catch (err) {
              console.error('Failed to delete post:', err);
              Alert.alert('Error', 'Failed to delete post.');
            }
          }
        }
      ]
    );
  };

  const handleToggleSave = async () => {
    try {
      const res = await api.post(`/fyp/${post._id}/save`);
      setIsSaved(res.data.saved);
      Alert.alert('Saved', res.data.message || 'Bookmark updated');
    } catch (err) {
      console.error('Failed to toggle bookmark:', err);
    }
  };

  const handleReportPost = async () => {
    setShowOptionsModal(false);
    try {
      await api.post('/reports', {
        type: 'post',
        module: 'fyp',
        refId: post._id,
        reason: 'Flagged for moderation by student'
      });
      Alert.alert('Reported', 'Thank you for reporting. Our admins will investigate this post.');
    } catch (err) {
      console.error('Failed to report post:', err);
      Alert.alert('Error', 'Failed to submit report.');
    }
  };

  const handleLeaveGroup = async () => {
    setShowOptionsModal(false);
    Alert.alert(
      'Leave Group',
      'Are you sure you want to leave this FYP group?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.post(`/fyp/${post._id}/leave`);
              fetchPostDetails();
              Alert.alert('Success', 'You left the group.');
            } catch (err) {
              console.error('Failed to leave group:', err);
              Alert.alert('Error', err.response?.data?.error || 'Failed to leave group.');
            }
          }
        }
      ]
    );
  };

  const handleRemoveMember = (targetUserId) => {
    Alert.alert(
      'Remove Member',
      'Are you sure you want to remove this member from the group?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/fyp/${post._id}/members/${targetUserId}`);
              fetchPostDetails();
              Alert.alert('Success', 'Member removed from group.');
            } catch (err) {
              console.error('Failed to remove member:', err);
              Alert.alert('Error', err.response?.data?.error || 'Failed to remove member.');
            }
          }
        }
      ]
    );
  };

  const hasUpvoted = post?.upvotes?.includes(currentUser?._id);
  const hasDownvoted = post?.downvotes?.includes(currentUser?._id);
  const acceptedMembers = post?.members?.filter(m => m.status === 'accepted') || [];
  const pendingMembers = post?.members?.filter(m => m.status === 'pending') || [];

  if (loading || !post) {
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
        <Text style={styles.headerTitle} numberOfLines={1}>{post.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={handleToggleSave} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather 
              name="bookmark" 
              size={22} 
              color={isSaved ? colors.primary : colors.text} 
              style={isSaved && { fill: colors.primary }} 
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowOptionsModal(true)} style={styles.optionsBtn}>
            <Feather name="more-vertical" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView 
        style={{ flex: 1 }} 
        behavior={Platform.OS === 'ios' ? 'padding' : null}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Author Row */}
          <TouchableOpacity 
            style={styles.authorCard}
            onPress={() => navigation.navigate('UserProfile', { id: post.author?._id })}
            activeOpacity={0.8}
          >
            <View style={styles.avatarLarge}>
              <Text style={styles.avatarLetterLarge}>{post.author?.name?.charAt(0)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.authorName}>{post.author?.name}</Text>
              <Text style={styles.authorMeta}>
                {post.author?.department} • {post.author?.yearOfStudy} • {new Date(post.createdAt).toLocaleDateString()}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Chips Row */}
          <View style={styles.chipsRow}>
            {post.domains.map((domain, index) => (
              <View key={index} style={styles.domainChip}>
                <Text style={styles.domainChipText}>{domain}</Text>
              </View>
            ))}
            {post.supervisorName ? (
              <View style={styles.supervisorChip}>
                <Text style={styles.supervisorChipText}>Supervisor: {post.supervisorName}</Text>
              </View>
            ) : null}
          </View>

          {/* Title & Description */}
          <Text style={styles.postTitle}>{post.title}</Text>
          <Text style={styles.postDescription}>{post.description}</Text>

          {/* Senior Reference Link block */}
          {post.isSeniorReference && (
            <View style={styles.refContainer}>
              <View style={styles.refHeader}>
                <Feather name="award" size={20} color={colors.accent} />
                <Text style={styles.refHeaderText}>Completed FYP Reference</Text>
              </View>
              <Text style={styles.refText}>
                This is a completed final year project. You can explore the source code and documentation below.
              </Text>
              <View style={styles.refButtons}>
                {post.githubLink ? (
                  <TouchableOpacity 
                    style={[styles.refBtn, styles.githubBtn]}
                    onPress={() => setWebViewUrl(post.githubLink)}
                  >
                    <Feather name="github" size={16} color="#fff" />
                    <Text style={styles.refBtnText}>GitHub Repository</Text>
                  </TouchableOpacity>
                ) : null}
                {post.docLink ? (
                  <TouchableOpacity 
                    style={[styles.refBtn, styles.docsBtn]}
                    onPress={() => setWebViewUrl(post.docLink)}
                  >
                    <Feather name="file-text" size={16} color="#fff" />
                    <Text style={styles.refBtnText}>Documentation</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          )}

          {/* Vote Actions */}
          <View style={styles.votesRow}>
            <TouchableOpacity 
              style={[styles.voteChip, hasUpvoted && styles.voteChipUpvoted]} 
              onPress={() => handleVote('upvote')}
              activeOpacity={0.8}
            >
              <Feather name="thumbs-up" size={16} color={hasUpvoted ? '#fff' : colors.textSecondary} />
              <Text style={[styles.voteText, hasUpvoted && styles.voteTextActive]}>
                {post.upvotes?.length || 0} Upvotes
              </Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.voteChip, hasDownvoted && styles.voteChipDownvoted]} 
              onPress={() => handleVote('downvote')}
              activeOpacity={0.8}
            >
              <Feather name="thumbs-down" size={16} color={hasDownvoted ? '#fff' : colors.textSecondary} />
              <Text style={[styles.voteText, hasDownvoted && styles.voteTextActive]}>
                {post.downvotes?.length || 0} Downvotes
              </Text>
            </TouchableOpacity>
          </View>

          {/* Group Formation Section */}
          {post.isGroupOpen && (
            <View style={styles.groupContainer}>
              <Text style={styles.groupHeader}>Group Members ({acceptedMembers.length}/{post.maxGroupMembers})</Text>
              
              {/* Members List */}
              <View style={styles.membersList}>
                {acceptedMembers.map((m) => (
                  <View key={m._id || m.user?._id} style={styles.memberRow}>
                    <View style={styles.avatarMini}>
                      <Text style={styles.avatarLetter}>{m.user?.name?.charAt(0)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.memberName}>{m.user?.name}</Text>
                        {m.user?._id === post.author?._id && (
                          <View style={styles.leaderBadge}>
                            <Feather name="award" size={10} color={colors.primary} />
                            <Text style={styles.leaderBadgeText}>Lead</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.memberMeta}>{m.user?.department} • {m.user?.yearOfStudy}</Text>
                    </View>
                    {isAuthor && m.user?._id !== post.author?._id && (
                      <TouchableOpacity
                        onPress={() => handleRemoveMember(m.user?._id)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{ padding: 4 }}
                      >
                        <Feather name="user-x" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>

              {/* Group Action Button */}
              {!isAuthor && !isMember && (
                hasRequested ? (
                  <View style={styles.statusBox}>
                    <Feather name="clock" size={18} color={colors.warning} />
                    <Text style={styles.statusText}>Request Pending</Text>
                  </View>
                ) : (
                  acceptedMembers.length < post.maxGroupMembers ? (
                    <TouchableOpacity style={styles.joinBtn} onPress={handleJoinRequest}>
                      <Text style={styles.joinBtnText}>Send Join Request</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.statusBox}>
                      <Feather name="lock" size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
                      <Text style={styles.statusText}>Group Full</Text>
                    </View>
                  )
                )
              )}

              {isMember && !isAuthor && (
                <View style={styles.statusBoxGreen}>
                  <Feather name="check-circle" size={18} color={colors.accent} />
                  <Text style={styles.statusTextGreen}>You're in this group</Text>
                </View>
              )}

              {/* Group Join Requests (Author View) */}
              {isAuthor && pendingMembers.length > 0 && (
                <View style={styles.requestsContainer}>
                  <Text style={styles.requestsHeader}>Pending Join Requests</Text>
                  {pendingMembers.map((m) => (
                    <View key={m.user?._id} style={styles.requestCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.requestName}>{m.user?.name}</Text>
                        <Text style={styles.requestMeta}>{m.user?.department} • {m.user?.yearOfStudy}</Text>
                      </View>
                      <View style={styles.requestActions}>
                        <TouchableOpacity 
                          style={[styles.requestBtn, styles.acceptBtn]} 
                          onPress={() => handleManageRequest(m.user?._id, 'accepted')}
                        >
                          <Feather name="check" size={14} color="#fff" />
                        </TouchableOpacity>
                        <TouchableOpacity 
                          style={[styles.requestBtn, styles.declineBtn]} 
                          onPress={() => handleManageRequest(m.user?._id, 'rejected')}
                        >
                          <Feather name="x" size={14} color="#fff" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* Comments Section */}
          <View style={styles.commentsContainer}>
            <Text style={styles.groupHeader}>Discussion ({comments.length})</Text>
            {comments.map((comment) => (
              <View key={comment._id} style={styles.commentCard}>
                <View style={styles.commentHeader}>
                  <View style={styles.avatarMini}>
                    <Text style={styles.avatarLetter}>{comment.author?.name?.charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.commentAuthor}>{comment.author?.name}</Text>
                    <Text style={styles.commentMeta}>{new Date(comment.createdAt).toLocaleDateString()}</Text>
                  </View>
                </View>
                <Text style={styles.commentText}>{comment.text}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        {/* Comment Input Accessory Bar */}
        <View style={styles.inputAccessory}>
          <TextInput
            placeholder="Add a comment... (min 5 characters)"
            value={newComment}
            onChangeText={setNewComment}
            style={styles.commentInput}
            multiline
            placeholderTextColor={colors.textSecondary}
          />
          <TouchableOpacity 
            style={[styles.sendBtn, newComment.trim().length < 5 && styles.sendBtnDisabled]} 
            onPress={handleAddComment}
            disabled={newComment.trim().length < 5 || submittingComment}
          >
            {submittingComment ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Feather name="send" size={16} color="#fff" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Options Menu Modal */}
      <Modal
        visible={showOptionsModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowOptionsModal(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowOptionsModal(false)}
        >
          <View style={styles.modalContent}>
            {isAuthor ? (
              <>
                <TouchableOpacity 
                  style={styles.modalOption}
                  onPress={() => {
                    setShowOptionsModal(false);
                    navigation.navigate('CreateFYPPost', { editPost: post });
                  }}
                >
                  <Feather name="edit-2" size={18} color={colors.text} />
                  <Text style={styles.modalOptionText}>Edit Post</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.modalOption, { borderBottomWidth: 0 }]}
                  onPress={handleDeletePost}
                >
                  <Feather name="trash-2" size={18} color={colors.danger} />
                  <Text style={[styles.modalOptionText, { color: colors.danger }]}>Delete Post</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                {isMember && (
                  <TouchableOpacity 
                    style={styles.modalOption}
                    onPress={handleLeaveGroup}
                  >
                    <Feather name="log-out" size={18} color={colors.danger} />
                    <Text style={[styles.modalOptionText, { color: colors.danger }]}>Leave Group</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity 
                  style={[styles.modalOption, { borderBottomWidth: 0 }]}
                  onPress={handleReportPost}
                >
                  <Feather name="flag" size={18} color={colors.warning} />
                  <Text style={styles.modalOptionText}>Report Post</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* WebView Browser Modal */}
      {webViewUrl && (
        <Modal
          visible={!!webViewUrl}
          animationType="slide"
          onRequestClose={() => setWebViewUrl(null)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
            <View style={styles.browserHeader}>
              <Text style={styles.browserTitle} numberOfLines={1}>{webViewUrl}</Text>
              <TouchableOpacity onPress={() => setWebViewUrl(null)} style={styles.closeBrowserBtn}>
                <Feather name="x" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <WebView source={{ uri: webViewUrl }} style={{ flex: 1 }} />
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
  optionsBtn: { padding: spacing.xs },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: spacing.base, paddingBottom: 100 },
  authorCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginBottom: spacing.base },
  avatarLarge: { 
    width: 48, 
    height: 48, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetterLarge: { ...typography.h3, color: colors.primary, fontWeight: '700' },
  authorName: { ...typography.body, fontWeight: '700', color: colors.text },
  authorMeta: { fontSize: 12, color: colors.textSecondary },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.base },
  domainChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.md, backgroundColor: colors.backgroundAlt },
  domainChipText: { fontSize: 11, color: colors.textSecondary, fontWeight: '500' },
  supervisorChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.md, backgroundColor: colors.warningLight },
  supervisorChipText: { fontSize: 11, color: colors.warning, fontWeight: '600' },
  postTitle: { ...typography.h2, color: colors.text, fontWeight: '700', marginBottom: spacing.md },
  postDescription: { ...typography.bodyLarge, color: colors.text, lineHeight: 24, marginBottom: spacing.xl },
  
  refContainer: { 
    borderWidth: 1.5, 
    borderColor: colors.accent, 
    backgroundColor: '#F0FDF4', 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.xl 
  },
  refHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  refHeaderText: { ...typography.body, fontWeight: '700', color: colors.accent },
  refText: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.base },
  refButtons: { flexDirection: 'row', gap: spacing.sm },
  refBtn: { 
    flex: 1, 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.xs, 
    paddingVertical: spacing.sm, 
    borderRadius: radii.md 
  },
  githubBtn: { backgroundColor: '#1F2937' },
  docsBtn: { backgroundColor: colors.primary },
  refBtnText: { fontSize: 12, fontWeight: '600', color: '#fff' },

  votesRow: { flexDirection: 'row', gap: spacing.base, marginBottom: spacing.xl },
  voteChip: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.sm, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    borderRadius: radii.full, 
    borderWidth: 1.5, 
    borderColor: colors.border,
    backgroundColor: colors.surface 
  },
  voteChipUpvoted: { backgroundColor: colors.primary, borderColor: colors.primary },
  voteChipDownvoted: { backgroundColor: colors.danger, borderColor: colors.danger },
  voteText: { fontSize: 13, color: colors.textSecondary, fontWeight: '600' },
  voteTextActive: { color: '#fff' },

  groupContainer: { 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.xl,
    ...shadows.card 
  },
  groupHeader: { ...typography.h4, color: colors.text, fontWeight: '700', marginBottom: spacing.base },
  membersList: { gap: spacing.sm, marginBottom: spacing.base },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatarMini: { 
    width: 32, 
    height: 32, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetter: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  memberName: { fontSize: 13, fontWeight: '600', color: colors.text },
  memberMeta: { fontSize: 11, color: colors.textSecondary },
  
  joinBtn: { 
    backgroundColor: colors.primary, 
    borderRadius: radii.md, 
    paddingVertical: spacing.base, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  joinBtnText: { ...typography.body, fontWeight: '700', color: '#fff' },
  statusBox: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.sm, 
    backgroundColor: colors.warningLight, 
    borderRadius: radii.md, 
    paddingVertical: spacing.base 
  },
  statusText: { ...typography.body, color: colors.warning, fontWeight: '700' },
  statusBoxGreen: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.sm, 
    backgroundColor: colors.accentLight, 
    borderRadius: radii.md, 
    paddingVertical: spacing.base 
  },
  statusTextGreen: { ...typography.body, color: colors.accent, fontWeight: '700' },

  requestsContainer: { 
    marginTop: spacing.base, 
    borderTopWidth: 1, 
    borderTopColor: colors.border, 
    paddingTop: spacing.base 
  },
  requestsHeader: { ...typography.body, fontWeight: '700', color: colors.text, marginBottom: spacing.md },
  requestCard: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: colors.background, 
    borderRadius: radii.md, 
    padding: spacing.md, 
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border 
  },
  requestName: { fontSize: 13, fontWeight: '600', color: colors.text },
  requestMeta: { fontSize: 11, color: colors.textSecondary },
  requestActions: { flexDirection: 'row', gap: spacing.sm },
  requestBtn: { 
    width: 32, 
    height: 32, 
    borderRadius: radii.full, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  acceptBtn: { backgroundColor: colors.accent },
  declineBtn: { backgroundColor: colors.danger },

  commentsContainer: { marginBottom: spacing.xxl },
  commentCard: { 
    backgroundColor: colors.surface, 
    borderRadius: radii.md, 
    padding: spacing.base, 
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border 
  },
  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  commentAuthor: { fontSize: 13, fontWeight: '600', color: colors.text },
  commentMeta: { fontSize: 10, color: colors.textSecondary, marginTop: 2 },
  commentText: { ...typography.body, color: colors.text, lineHeight: 20 },

  inputAccessory: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.sm, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    backgroundColor: colors.surface, 
    borderTopWidth: 1, 
    borderTopColor: colors.border 
  },
  commentInput: { 
    flex: 1, 
    height: 40,
    backgroundColor: colors.background, 
    borderRadius: radii.full, 
    paddingHorizontal: spacing.base, 
    ...typography.body, 
    color: colors.text,
    textAlignVertical: 'center' 
  },
  sendBtn: { 
    width: 40, 
    height: 40, 
    borderRadius: radii.full, 
    backgroundColor: colors.primary, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  sendBtnDisabled: { backgroundColor: colors.textSecondary },

  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { 
    backgroundColor: colors.surface, 
    borderTopLeftRadius: radii.xl, 
    borderTopRightRadius: radii.xl, 
    paddingVertical: spacing.lg 
  },
  modalOption: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.base, 
    paddingVertical: spacing.base, 
    paddingHorizontal: spacing.xl, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border 
  },
  modalOptionText: { ...typography.bodyLarge, color: colors.text, fontWeight: '600' },
  leaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.sm,
  },
  leaderBadgeText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },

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
