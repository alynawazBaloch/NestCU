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
  Modal,
  Image,
  Clipboard
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { triggerHaptic } from '../../utils/haptics';

export default function QuestionDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const currentUser = useAuthStore(state => state.user);

  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState(null);
  const [answers, setAnswers] = useState([]);
  
  // Add Answer Form State
  const [answerText, setAnswerText] = useState('');
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [answerCode, setAnswerCode] = useState('');
  const [submittingAnswer, setSubmittingAnswer] = useState(false);

  // Copy Feedback
  const [copiedId, setCopiedId] = useState(null); // 'question' or answerId

  // Image Modal State
  const [activeImage, setActiveImage] = useState(null);

  // Menu Modal
  const [showOptionsModal, setShowOptionsModal] = useState(false);

  const [isSaved, setIsSaved] = useState(false);

  const fetchQuestionDetails = async () => {
    try {
      const res = await api.get(`/coding/${id}`);
      setQuestion(res.data.question);
      setAnswers(res.data.answers || []);
      if (currentUser?.savedQuestions?.includes(id)) {
        setIsSaved(true);
      }
    } catch (err) {
      console.error('Error fetching question details:', err);
      Alert.alert('Error', 'Failed to load question details.');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuestionDetails();
  }, [id]);

  const isAuthor = question?.author?._id === currentUser?._id;

  const handleCopyCode = (code, idKey) => {
    Clipboard.setString(code);
    try {
      triggerHaptic('notificationSuccess');
    } catch (e) {}
    setCopiedId(idKey);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleToggleSave = async () => {
    try {
      const res = await api.post(`/coding/${question._id}/save`);
      setIsSaved(res.data.saved);
      try {
        triggerHaptic('impactLight');
      } catch (e) {}
      Alert.alert('Saved', res.data.message || 'Bookmark updated');
    } catch (err) {
      console.error('Failed to toggle bookmark:', err);
    }
  };

  const handleSolve = async (answerId) => {
    Alert.alert(
      'Mark as Solved',
      'Are you sure you want to mark this answer as the correct solution?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await api.put(`/coding/${question._id}/solve/${answerId}`);
              Alert.alert('Success', 'Question marked as solved!');
              fetchQuestionDetails();
            } catch (err) {
              console.error('Failed to mark solved:', err);
              Alert.alert('Error', err.response?.data?.error || 'Failed to resolve question.');
            }
          }
        }
      ]
    );
  };

  const handleAddAnswer = async () => {
    if (answerText.trim().length < 20) {
      Alert.alert('Validation Error', 'Answer must be at least 20 characters long.');
      return;
    }
    setSubmittingAnswer(true);

    try {
      const res = await api.post(`/coding/${question._id}/answer`, {
        text: answerText.trim(),
        codeSnippet: showCodeInput ? answerCode.trim() : undefined
      });

      setAnswers([...answers, res.data.answer]);
      setAnswerText('');
      setAnswerCode('');
      setShowCodeInput(false);
      Alert.alert('Success', 'Answer posted successfully!');
    } catch (err) {
      console.error('Failed to post answer:', err);
      Alert.alert('Error', 'Failed to post answer.');
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleDeleteQuestion = () => {
    setShowOptionsModal(false);
    
    if (answers.length > 0) {
      Alert.alert('Cannot Delete', 'You cannot delete a question that already has answers.');
      return;
    }

    Alert.alert(
      'Delete Question',
      'Are you sure you want to delete this question?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/coding/${question._id}`);
              Alert.alert('Deleted', 'Question deleted successfully.');
              navigation.goBack();
            } catch (err) {
              console.error('Failed to delete question:', err);
              Alert.alert('Error', 'Failed to delete question.');
            }
          }
        }
      ]
    );
  };

  const handleReportQuestion = async () => {
    setShowOptionsModal(false);
    try {
      await api.post('/reports', {
        type: 'post',
        module: 'coding',
        refId: question._id,
        reason: 'Flagged for moderation by student'
      });
      Alert.alert('Reported', 'Thank you for reporting. Our moderators will review this post.');
    } catch (err) {
      console.error('Failed to report question:', err);
      Alert.alert('Error', 'Failed to submit report.');
    }
  };

  const handleVoteAnswer = async (answerId) => {
    try {
      const res = await api.post(`/coding/answer/${answerId}/vote`);
      setAnswers(prevAnswers => prevAnswers.map(ans => {
        if (ans._id === answerId) {
          return { ...ans, upvotes: res.data.upvotes };
        }
        return ans;
      }));
    } catch (err) {
      console.error('Error voting on answer:', err);
    }
  };

  if (loading || !question) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const isSolved = question.status === 'solved';
  const solvedAnswer = question.solvedAnswerId;

  // Filter out the solved answer from the remaining list so it isn't duplicated
  const remainingAnswers = answers.filter(ans => ans._id !== solvedAnswer?._id);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{question.title}</Text>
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
          {/* Solved Banner */}
          {isSolved && (
            <View style={styles.solvedBanner}>
              <Feather name="check-circle" size={18} color="#fff" />
              <Text style={styles.solvedBannerText}>Marked as Solved</Text>
            </View>
          )}

          {/* Question Title & Meta */}
          <Text style={styles.qTitle}>{question.title}</Text>
          <View style={styles.chipsRow}>
            <View style={styles.langChip}>
              <Text style={styles.langText}>{question.language}</Text>
            </View>
            <View style={styles.courseChip}>
              <Text style={styles.courseText}>{question.course}</Text>
            </View>
          </View>

          {/* Author Row */}
          <TouchableOpacity 
            style={styles.authorCard}
            onPress={() => navigation.navigate('UserProfile', { id: question.author?._id })}
            activeOpacity={0.8}
          >
            <View style={styles.avatarLarge}>
              <Text style={styles.avatarLetterLarge}>{question.author?.name?.charAt(0)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.authorName}>{question.author?.name}</Text>
              <Text style={styles.authorMeta}>
                {question.author?.department} • {question.author?.yearOfStudy} • {new Date(question.createdAt).toLocaleDateString()}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Code Snippet Box */}
          {question.codeSnippet ? (
            <View style={styles.codeContainer}>
              <View style={styles.codeHeader}>
                <Text style={styles.codeTitle}>Code Snippet ({question.language})</Text>
                <TouchableOpacity 
                  style={styles.copyBtn} 
                  onPress={() => handleCopyCode(question.codeSnippet, 'question')}
                >
                  <Feather name={copiedId === 'question' ? 'check' : 'copy'} size={14} color="#fff" />
                  <Text style={styles.copyBtnText}>{copiedId === 'question' ? 'Copied!' : 'Copy'}</Text>
                </TouchableOpacity>
              </View>
              <ScrollView horizontal style={styles.codeScroll}>
                <Text style={styles.codeText}>{question.codeSnippet}</Text>
              </ScrollView>
            </View>
          ) : null}

          {/* Error Message Box */}
          {question.errorMessage ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorHeader}>Error Logs / Console Logs</Text>
              <Text style={styles.errorText}>{question.errorMessage}</Text>
            </View>
          ) : null}

          {/* Screenshots Row */}
          {question.screenshots && question.screenshots.length > 0 && (
            <View style={styles.screenshotsContainer}>
              <Text style={styles.sectionHeader}>Screenshots</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.screenshotsScroll}>
                {question.screenshots.map((url, idx) => (
                  <TouchableOpacity key={idx} onPress={() => setActiveImage(url)}>
                    <Image source={{ uri: url }} style={styles.screenshotThumb} />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Solved Solution Pinned Card */}
          {isSolved && solvedAnswer && (
            <View style={styles.pinnedSolvedCard}>
              <View style={styles.pinnedSolvedHeader}>
                <Feather name="check" size={16} color={colors.accent} />
                <Text style={styles.pinnedSolvedTitle}>Verified Solution</Text>
              </View>
              
              <View style={styles.commentHeader}>
                <View style={styles.avatarMini}>
                  <Text style={styles.avatarLetter}>{solvedAnswer.author?.name?.charAt(0)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.commentAuthor}>{solvedAnswer.author?.name}</Text>
                  <Text style={styles.commentMeta}>Verified Solution Author</Text>
                </View>
              </View>

              <Text style={styles.answerText}>{solvedAnswer.text}</Text>

              {solvedAnswer.codeSnippet ? (
                <View style={styles.codeContainer}>
                  <View style={styles.codeHeader}>
                    <Text style={styles.codeTitle}>Solution Code</Text>
                    <TouchableOpacity 
                      style={styles.copyBtn} 
                      onPress={() => handleCopyCode(solvedAnswer.codeSnippet, solvedAnswer._id)}
                    >
                      <Feather name={copiedId === solvedAnswer._id ? 'check' : 'copy'} size={14} color="#fff" />
                      <Text style={styles.copyBtnText}>{copiedId === solvedAnswer._id ? 'Copied!' : 'Copy'}</Text>
                    </TouchableOpacity>
                  </View>
                  <ScrollView horizontal style={styles.codeScroll}>
                    <Text style={styles.codeText}>{solvedAnswer.codeSnippet}</Text>
                  </ScrollView>
                </View>
              ) : null}
            </View>
          )}

          {/* Other Answers List */}
          <Text style={styles.sectionHeader}>Answers ({answers.length})</Text>
          {remainingAnswers.length === 0 && !isSolved && (
            <View style={styles.emptyAnswersContainer}>
              <Text style={styles.emptyAnswersText}>No answers posted yet. Help this student out!</Text>
            </View>
          )}

          {remainingAnswers.map((ans) => {
            const hasUpvoted = ans.upvotes?.includes(currentUser?._id);
            const canMarkSolved = isAuthor && !isSolved && ans.author?._id !== currentUser?._id;

            return (
              <View key={ans._id} style={styles.answerCard}>
                <View style={styles.commentHeader}>
                  <View style={styles.avatarMini}>
                    <Text style={styles.avatarLetter}>{ans.author?.name?.charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.commentAuthor}>{ans.author?.name}</Text>
                    <Text style={styles.commentMeta}>{ans.author?.department} • {ans.author?.yearOfStudy}</Text>
                  </View>
                  {canMarkSolved && (
                    <TouchableOpacity 
                      style={styles.solveBtn}
                      onPress={() => handleSolve(ans._id)}
                    >
                      <Feather name="check" size={14} color="#fff" />
                      <Text style={styles.solveBtnText}>Mark Solved</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <Text style={styles.answerText}>{ans.text}</Text>

                {ans.codeSnippet ? (
                  <View style={styles.codeContainer}>
                    <View style={styles.codeHeader}>
                      <Text style={styles.codeTitle}>Snippet</Text>
                      <TouchableOpacity 
                        style={styles.copyBtn} 
                        onPress={() => handleCopyCode(ans.codeSnippet, ans._id)}
                      >
                        <Feather name={copiedId === ans._id ? 'check' : 'copy'} size={14} color="#fff" />
                        <Text style={styles.copyBtnText}>{copiedId === ans._id ? 'Copied!' : 'Copy'}</Text>
                      </TouchableOpacity>
                    </View>
                    <ScrollView horizontal style={styles.codeScroll}>
                      <Text style={styles.codeText}>{ans.codeSnippet}</Text>
                    </ScrollView>
                  </View>
                ) : null}

                {/* Answer stats / Upvote button */}
                <View style={styles.answerFooter}>
                  <TouchableOpacity 
                    style={[styles.upvoteChip, hasUpvoted && styles.upvoteChipActive]}
                    onPress={() => handleVoteAnswer(ans._id)}
                  >
                    <Feather name="thumbs-up" size={12} color={hasUpvoted ? '#fff' : colors.textSecondary} />
                    <Text style={[styles.upvoteChipText, hasUpvoted && styles.upvoteChipTextActive]}>
                      {ans.upvotes?.length || 0} Upvotes
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {/* Collapsible Add Answer input */}
        <View style={styles.addAnswerContainer}>
          <View style={styles.addAnswerForm}>
            <TextInput
              placeholder="Write your answer... (min 20 characters)"
              value={answerText}
              onChangeText={setAnswerText}
              multiline
              numberOfLines={3}
              style={styles.answerInput}
              placeholderTextColor={colors.textSecondary}
            />

            {showCodeInput && (
              <TextInput
                placeholder="Paste code snippet here..."
                value={answerCode}
                onChangeText={setAnswerCode}
                multiline
                numberOfLines={4}
                style={[styles.answerInput, styles.codeTextarea]}
                placeholderTextColor={colors.textSecondary}
              />
            )}

            <View style={styles.formFooter}>
              <TouchableOpacity 
                style={[styles.toggleCodeBtn, showCodeInput && styles.toggleCodeBtnActive]}
                onPress={() => setShowCodeInput(!showCodeInput)}
              >
                <Feather name="code" size={16} color={showCodeInput ? colors.primary : colors.textSecondary} />
                <Text style={[styles.toggleCodeText, showCodeInput && { color: colors.primary, fontWeight: '700' }]}>
                  {showCodeInput ? 'Remove Code' : '+ Add Code'}
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.submitAnsBtn, (answerText.trim().length < 20 || submittingAnswer) && styles.submitAnsBtnDisabled]}
                onPress={handleAddAnswer}
                disabled={answerText.trim().length < 20 || submittingAnswer}
              >
                {submittingAnswer ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.submitAnsBtnText}>Post Answer</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Screenshot Fullscreen Modal */}
      {activeImage && (
        <Modal
          visible={!!activeImage}
          transparent
          animationType="fade"
          onRequestClose={() => setActiveImage(null)}
        >
          <TouchableOpacity 
            style={styles.imageOverlay} 
            activeOpacity={1}
            onPress={() => setActiveImage(null)}
          >
            <TouchableOpacity onPress={() => setActiveImage(null)} style={styles.closeImageBtn}>
              <Feather name="x" size={32} color="#fff" />
            </TouchableOpacity>
            <Image source={{ uri: activeImage }} style={styles.fullscreenImage} resizeMode="contain" />
          </TouchableOpacity>
        </Modal>
      )}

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
              <TouchableOpacity 
                style={[styles.modalOption, { borderBottomWidth: 0 }]}
                onPress={handleDeleteQuestion}
              >
                <Feather name="trash-2" size={18} color={colors.danger} />
                <Text style={[styles.modalOptionText, { color: colors.danger }]}>Delete Question</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity 
                style={[styles.modalOption, { borderBottomWidth: 0 }]}
                onPress={handleReportQuestion}
              >
                <Feather name="flag" size={18} color={colors.warning} />
                <Text style={styles.modalOptionText}>Report Question</Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </Modal>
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
  scrollContent: { padding: spacing.base, paddingBottom: 160 },
  
  solvedBanner: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.sm, 
    backgroundColor: colors.accent, 
    paddingVertical: spacing.sm, 
    borderRadius: radii.md, 
    marginBottom: spacing.base 
  },
  solvedBannerText: { ...typography.body, color: '#fff', fontWeight: '700' },
  
  qTitle: { ...typography.h2, color: colors.text, fontWeight: '700', marginBottom: spacing.sm },
  chipsRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.base },
  langChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.md, backgroundColor: colors.primaryLight },
  langText: { fontSize: 11, color: colors.primary, fontWeight: '600' },
  courseChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.md, backgroundColor: colors.backgroundAlt },
  courseText: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
  
  authorCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginBottom: spacing.lg },
  avatarLarge: { 
    width: 44, 
    height: 44, 
    borderRadius: radii.full, 
    backgroundColor: colors.backgroundAlt, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetterLarge: { ...typography.h3, color: colors.textSecondary, fontWeight: '700' },
  authorName: { ...typography.body, fontWeight: '700', color: colors.text },
  authorMeta: { fontSize: 11, color: colors.textSecondary },

  codeContainer: { 
    backgroundColor: '#1E293B', 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.lg,
    ...shadows.card 
  },
  codeHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    borderBottomWidth: 1, 
    borderBottomColor: '#334155',
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm 
  },
  codeTitle: { ...typography.bodySmall, fontWeight: '700', color: '#94A3B8' },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: '#334155', paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.sm },
  copyBtnText: { fontSize: 10, color: '#fff', fontWeight: '600' },
  codeScroll: { paddingVertical: spacing.xs },
  codeText: { ...typography.code, color: '#F1F5F9', lineHeight: 18 },

  errorContainer: { 
    backgroundColor: '#FEE2E2', 
    borderWidth: 1, 
    borderColor: '#FCA5A5', 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.lg 
  },
  errorHeader: { ...typography.bodySmall, fontWeight: '700', color: colors.danger, marginBottom: spacing.xs },
  errorText: { ...typography.code, color: '#991B1B', fontSize: 12 },

  screenshotsContainer: { marginBottom: spacing.lg },
  sectionHeader: { ...typography.h3, color: colors.text, fontWeight: '700', marginBottom: spacing.base },
  screenshotsScroll: { gap: spacing.sm },
  screenshotThumb: { width: 80, height: 80, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border },

  pinnedSolvedCard: { 
    backgroundColor: '#F0FDF4', 
    borderWidth: 1.5, 
    borderColor: colors.accent, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.lg,
    ...shadows.card 
  },
  pinnedSolvedHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.base },
  pinnedSolvedTitle: { ...typography.body, fontWeight: '700', color: colors.accent },

  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  commentAuthor: { fontSize: 13, fontWeight: '600', color: colors.text },
  commentMeta: { fontSize: 10, color: colors.textSecondary },
  answerText: { ...typography.bodyLarge, color: colors.text, lineHeight: 22, marginBottom: spacing.base },

  emptyAnswersContainer: { padding: spacing.xl, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.base },
  emptyAnswersText: { ...typography.bodySmall, color: colors.textSecondary, fontStyle: 'italic' },
  
  answerCard: { 
    backgroundColor: colors.surface, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.base,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card 
  },
  solveBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.xs, 
    backgroundColor: colors.accent, 
    paddingHorizontal: spacing.sm, 
    paddingVertical: 4, 
    borderRadius: radii.sm 
  },
  solveBtnText: { fontSize: 10, color: '#fff', fontWeight: '700' },
  avatarMini: { 
    width: 28, 
    height: 28, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetter: { fontSize: 11, color: colors.primary, fontWeight: '700' },
  answerFooter: { 
    flexDirection: 'row', 
    justifyContent: 'flex-start', 
    borderTopWidth: 1, 
    borderTopColor: colors.border, 
    paddingTop: spacing.sm,
    marginTop: spacing.xs 
  },
  upvoteChip: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.xs, 
    paddingHorizontal: spacing.sm, 
    paddingVertical: 4, 
    borderRadius: radii.full, 
    backgroundColor: colors.backgroundAlt 
  },
  upvoteChipActive: { backgroundColor: colors.primary },
  upvoteChipText: { fontSize: 10, color: colors.textSecondary, fontWeight: '600' },
  upvoteChipTextActive: { color: '#fff' },

  addAnswerContainer: { 
    position: 'absolute', 
    bottom: 0, 
    left: 0, 
    right: 0, 
    backgroundColor: colors.surface, 
    borderTopWidth: 1, 
    borderTopColor: colors.border,
    padding: spacing.base 
  },
  addAnswerForm: { gap: spacing.sm },
  answerInput: { 
    backgroundColor: colors.background, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.border, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    ...typography.body, 
    color: colors.text,
    maxHeight: 120 
  },
  codeTextarea: { 
    fontFamily: 'JetBrainsMono-Regular', 
    backgroundColor: '#1E293B', 
    color: '#F1F5F9',
    borderColor: '#334155' 
  },
  formFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleCodeBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.xs },
  toggleCodeText: { fontSize: 12, color: colors.textSecondary },
  submitAnsBtn: { 
    backgroundColor: colors.primary, 
    borderRadius: radii.md, 
    paddingHorizontal: spacing.lg, 
    paddingVertical: spacing.sm 
  },
  submitAnsBtnDisabled: { backgroundColor: colors.textSecondary },
  submitAnsBtnText: { ...typography.bodySmall, fontWeight: '700', color: '#fff' },

  imageOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' },
  closeImageBtn: { position: 'absolute', top: 40, right: 20, zIndex: 10 },
  fullscreenImage: { width: '100%', height: '80%' },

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
  modalOptionText: { ...typography.bodyLarge, color: colors.text, fontWeight: '600' }
});
