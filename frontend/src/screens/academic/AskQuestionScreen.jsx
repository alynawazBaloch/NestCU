import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import LottieView from 'lottie-react-native';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { pickImageFromGallery, uploadSingleImage } from '../../utils/imagePicker';
import Toast from '../../components/animated/Toast';

const LANGUAGES = ['Python', 'C++', 'Java', 'C', 'Flutter', 'JavaScript', 'SQL', 'Other'];
const COURSES = ['DSA', 'OOP', 'OS', 'DB', 'CN', 'SE', 'AI', 'Other'];

export default function AskQuestionScreen({ navigation }) {
  const [title, setTitle] = useState('');
  const [selectedLang, setSelectedLang] = useState(null);
  const [selectedCourse, setSelectedCourse] = useState(COURSES[0]);
  const [codeSnippet, setCodeSnippet] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  
  // Screenshots array of strings (URLs)
  const [screenshots, setScreenshots] = useState([]);
  
  const [submitting, setSubmitting] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);
  const [showCourseDropdown, setShowCourseDropdown] = useState(false);
  const [similarQuestions, setSimilarQuestions] = useState([]);
  const [searchingSimilar, setSearchingSimilar] = useState(false);

  const debounceTimerRef = useRef(null);
  const toastRef = useRef(null);

  const handleTitleChange = (newTitle) => {
    setTitle(newTitle);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    if (newTitle.trim().length >= 4) {
      debounceTimerRef.current = setTimeout(async () => {
        try {
          setSearchingSimilar(true);
          const res = await api.get(`/coding/similar?q=${encodeURIComponent(newTitle.trim())}`);
          setSimilarQuestions(res.data.similarQuestions || []);
        } catch (e) {
          console.error('Failed to search similar questions:', e);
        } finally {
          setSearchingSimilar(false);
        }
      }, 400);
    } else {
      setSimilarQuestions([]);
    }
  };

  const handleAddScreenshot = async () => {
    const remaining = Math.max(0, 3 - screenshots.length);
    if (remaining === 0) {
      Alert.alert('Limit Reached', 'You can upload up to 3 screenshots.');
      return;
    }
    const assets = await pickImageFromGallery({ allowsMultiple: true, maxCount: remaining });
    if (!assets || assets.length === 0) return;
    try {
      const uploadedUrls = await Promise.all(
        assets.map((asset) => uploadSingleImage(asset, 'coding'))
      );
      setScreenshots((prev) => [...prev, ...uploadedUrls.filter(Boolean)].slice(0, 3));
    } catch (err) {
      Alert.alert('Upload Failed', err?.response?.data?.error || err?.message || 'Failed to upload screenshot.');
    }
  };

  const handleRemoveScreenshot = (index) => {
    setScreenshots(screenshots.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async () => {
    // Validate
    if (title.trim().length < 15 || title.trim().length > 150) {
      Alert.alert('Validation Error', 'Title must be between 15 and 150 characters.');
      return;
    }
    if (!selectedLang) {
      Alert.alert('Validation Error', 'Please select a programming language.');
      return;
    }
    if (!selectedCourse) {
      Alert.alert('Validation Error', 'Please select a course.');
      return;
    }

    setSubmitting(true);

    const payload = {
      title: title.trim(),
      language: selectedLang,
      course: selectedCourse,
      codeSnippet: codeSnippet.trim() || undefined,
      errorMessage: errorMessage.trim() || undefined,
      screenshots: screenshots
    };

    try {
      const res = await api.post('/coding', payload);
      setShowSuccessAnim(true);
      
      // Delay navigation slightly so success Lottie plays
      setTimeout(() => {
        setShowSuccessAnim(false);
        navigation.replace('QuestionDetail', { id: res.data.question._id });
      }, 2000);

    } catch (err) {
      console.error('Failed to submit question:', err);
      const errorMsg = err.response?.data?.error || 'Failed to submit question. Please try again.';
      Alert.alert('Error', errorMsg);
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ask a Question</Text>
        <View style={{ width: 40 }} />
      </View>

      {showSuccessAnim ? (
        <View style={styles.successContainer}>
          <LottieView
            source={require('../../../assets/success.json')}
            autoPlay
            loop={false}
            style={styles.lottie}
          />
          <Text style={styles.successText}>Question Posted!</Text>
        </View>
      ) : (
        <KeyboardAvoidingView 
          style={{ flex: 1 }} 
          behavior={Platform.OS === 'ios' ? 'padding' : null}
        >
          <ScrollView contentContainerStyle={styles.scrollContent}>
            {/* Title */}
            <View style={styles.inputContainer}>
              <View style={styles.inputLabelRow}>
                <Text style={styles.inputLabel}>Title</Text>
                <Text style={styles.counterText}>{title.length}/150</Text>
              </View>
              <TextInput
                value={title}
                onChangeText={handleTitleChange}
                maxLength={150}
                placeholder="What programming error are you facing?"
                placeholderTextColor={colors.textSecondary}
                style={styles.textInput}
              />
              {searchingSimilar && (
                <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 4 }}>Checking similar questions...</Text>
              )}
              {similarQuestions.length > 0 && (
                <View style={styles.similarBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <Feather name="help-circle" size={13} color={colors.warning} />
                    <Text style={styles.similarBoxTitle}>Similar questions already asked:</Text>
                  </View>
                  {similarQuestions.map((sq) => (
                    <TouchableOpacity
                      key={sq._id}
                      style={styles.similarItem}
                      onPress={() => navigation.navigate('QuestionDetail', { id: sq._id })}
                    >
                      <Text style={styles.similarItemText} numberOfLines={1}>{sq.title}</Text>
                      <Feather name="arrow-up-right" size={13} color={colors.primary} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            {/* Language Selection Row */}
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Programming Language</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.langPills}>
                {LANGUAGES.map((lang) => {
                  const isSelected = selectedLang === lang;
                  return (
                    <TouchableOpacity
                      key={lang}
                      style={[styles.langPill, isSelected && styles.langPillSelected]}
                      onPress={() => setSelectedLang(lang)}
                    >
                      <Text style={[styles.langPillText, isSelected && styles.langPillTextSelected]}>
                        {lang}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Course Selector Dropdown */}
            <View style={[styles.inputContainer, { zIndex: 10 }]}>
              <Text style={styles.inputLabel}>Course / Subject</Text>
              <TouchableOpacity 
                style={styles.dropdownBtn}
                onPress={() => setShowCourseDropdown(!showCourseDropdown)}
              >
                <Text style={styles.dropdownBtnText}>{selectedCourse}</Text>
                <Feather name={showCourseDropdown ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />
              </TouchableOpacity>
              
              {showCourseDropdown && (
                <View style={styles.dropdownMenu}>
                  {COURSES.map((course) => (
                    <TouchableOpacity
                      key={course}
                      style={styles.dropdownItem}
                      onPress={() => {
                        setSelectedCourse(course);
                        setShowCourseDropdown(false);
                      }}
                    >
                      <Text style={[styles.dropdownItemText, selectedCourse === course && { fontWeight: '700', color: colors.primary }]}>
                        {course}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            {/* Code Snippet */}
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Code Snippet (Optional)</Text>
              <TextInput
                value={codeSnippet}
                onChangeText={setCodeSnippet}
                multiline
                numberOfLines={6}
                placeholder="// Paste your code block here..."
                placeholderTextColor="#94A3B8"
                style={[styles.textInput, styles.codeTextarea]}
              />
            </View>

            {/* Error Message */}
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Console / Error Message (Optional)</Text>
              <TextInput
                value={errorMessage}
                onChangeText={setErrorMessage}
                multiline
                numberOfLines={4}
                placeholder="TypeError: Cannot read property 'map' of undefined..."
                placeholderTextColor="#FCA5A5"
                style={[styles.textInput, styles.errorTextarea]}
              />
            </View>

            {/* Screenshot Attachments */}
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Screenshots ({screenshots.length}/3)</Text>
              <View style={styles.screenshotsRow}>
                {screenshots.map((url, index) => (
                  <View key={index} style={styles.screenshotWrapper}>
                    <TextInput 
                      value={url} 
                      editable={false} 
                      style={styles.screenshotLink} 
                      numberOfLines={1} 
                    />
                    <TouchableOpacity onPress={() => handleRemoveScreenshot(index)} style={styles.removeScreenshotBtn}>
                      <Feather name="trash" size={16} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                ))}
                
                {screenshots.length < 3 && (
                  <TouchableOpacity style={styles.attachBtn} onPress={handleAddScreenshot}>
                    <Feather name="image" size={18} color={colors.primary} />
                    <Text style={styles.attachBtnText}>Attach Screenshot</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Submit Button */}
            <TouchableOpacity 
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>Post Question</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <Toast ref={toastRef} />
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
  headerTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  scrollContent: { padding: spacing.base, paddingBottom: 40 },
  inputContainer: { marginBottom: spacing.lg },
  inputLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xs },
  inputLabel: { ...typography.body, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  counterText: { fontSize: 11, color: colors.textSecondary },
  textInput: { 
    backgroundColor: colors.surface, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.border, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.md, 
    ...typography.body, 
    color: colors.text 
  },
  langPills: { gap: spacing.sm, height: 40, alignItems: 'center' },
  langPill: { 
    paddingHorizontal: spacing.md, 
    paddingVertical: 6, 
    borderRadius: radii.full, 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border 
  },
  langPillSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  langPillText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  langPillTextSelected: { color: '#fff' },

  dropdownBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.md 
  },
  dropdownBtnText: { ...typography.body, color: colors.text },
  dropdownMenu: { 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    ...shadows.elevated,
    marginTop: 4 
  },
  dropdownItem: { padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemText: { ...typography.body, color: colors.text },

  codeTextarea: { 
    fontFamily: 'JetBrainsMono-Regular', 
    backgroundColor: '#1E293B', 
    color: '#F1F5F9',
    borderColor: '#334155',
    height: 120,
    textAlignVertical: 'top'
  },
  errorTextarea: { 
    fontFamily: 'JetBrainsMono-Regular', 
    backgroundColor: '#FEE2E2', 
    color: '#991B1B',
    borderColor: '#FCA5A5',
    height: 100,
    textAlignVertical: 'top'
  },

  screenshotsRow: { gap: spacing.sm },
  screenshotWrapper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  screenshotLink: { 
    flex: 1, 
    backgroundColor: colors.surface, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.border, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm,
    fontSize: 12,
    color: colors.textSecondary 
  },
  removeScreenshotBtn: { padding: spacing.sm },
  attachBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.sm, 
    paddingVertical: spacing.md, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.primary, 
    borderStyle: 'dashed',
    backgroundColor: colors.primaryLight 
  },
  attachBtnText: { ...typography.bodySmall, fontWeight: '700', color: colors.primary },

  submitBtn: { 
    backgroundColor: colors.primary, 
    borderRadius: radii.md, 
    paddingVertical: spacing.md, 
    alignItems: 'center', 
    justifyContent: 'center', 
    marginTop: spacing.lg,
    ...shadows.card 
  },
  submitBtnDisabled: { backgroundColor: colors.textSecondary },
  submitBtnText: { ...typography.body, fontWeight: '700', color: '#fff' },

  successContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxl },
  lottie: { width: 150, height: 150 },
  successText: { ...typography.h3, fontWeight: '700', color: colors.text, marginTop: spacing.base },
  similarBox: {
    marginTop: spacing.sm,
    padding: spacing.sm,
    backgroundColor: '#FFFBEB',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#FCD34D'
  },
  similarBoxTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E'
  },
  similarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: '#FEF3C7'
  },
  similarItemText: {
    fontSize: 12,
    color: '#78350F',
    fontWeight: '500',
    flex: 1,
    marginRight: 6
  }
});
