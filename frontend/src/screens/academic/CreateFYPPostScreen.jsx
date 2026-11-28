import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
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
import Toast from '../../components/animated/Toast';

const DOMAINS = [
  'AI & ML',
  'Web Dev',
  'Mobile App',
  'Cybersecurity',
  'Data Science',
  'IoT',
  'Blockchain',
  'Other'
];

export default function CreateFYPPostScreen({ route, navigation }) {
  // If editPost is passed, we enter Edit Mode
  const editPost = route.params?.editPost || null;
  const isEditMode = !!editPost;

  const [title, setTitle] = useState(editPost?.title || '');
  const [description, setDescription] = useState(editPost?.description || '');
  const [selectedDomains, setSelectedDomains] = useState(editPost?.domains || []);
  const [supervisorName, setSupervisorName] = useState(editPost?.supervisorName || '');
  
  const [isGroupOpen, setIsGroupOpen] = useState(editPost?.isGroupOpen || false);
  const [maxGroupMembers, setMaxGroupMembers] = useState(editPost?.maxGroupMembers || 2);
  
  const [isSeniorRef, setIsSeniorRef] = useState(editPost?.isSeniorReference || false);
  const [githubLink, setGithubLink] = useState(editPost?.githubLink || '');
  const [docLink, setDocLink] = useState(editPost?.docLink || '');

  const [submitting, setSubmitting] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);

  const toastRef = useRef(null);

  const toggleDomain = (domain) => {
    if (selectedDomains.includes(domain)) {
      setSelectedDomains(selectedDomains.filter(d => d !== domain));
    } else {
      setSelectedDomains([...selectedDomains, domain]);
    }
  };

  const handleIncrementMembers = () => {
    if (maxGroupMembers < 5) {
      setMaxGroupMembers(maxGroupMembers + 1);
    }
  };

  const handleDecrementMembers = () => {
    if (maxGroupMembers > 2) {
      setMaxGroupMembers(maxGroupMembers - 1);
    }
  };

  const handleSubmit = async () => {
    // Validate inputs
    if (title.length < 10 || title.length > 100) {
      Alert.alert('Validation Error', 'Title must be between 10 and 100 characters.');
      return;
    }
    if (description.length < 50 || description.length > 2000) {
      Alert.alert('Validation Error', 'Description must be between 50 and 2000 characters.');
      return;
    }
    if (selectedDomains.length === 0) {
      Alert.alert('Validation Error', 'At least one domain must be selected.');
      return;
    }
    if (isSeniorRef) {
      if (githubLink && !githubLink.startsWith('http')) {
        Alert.alert('Validation Error', 'GitHub Link must start with http:// or https://');
        return;
      }
      if (docLink && !docLink.startsWith('http')) {
        Alert.alert('Validation Error', 'Documentation Link must start with http:// or https://');
        return;
      }
    }

    setSubmitting(true);

    const payload = {
      title,
      description,
      domains: selectedDomains,
      supervisorName: supervisorName.trim() || undefined,
      isGroupOpen,
      maxGroupMembers: isGroupOpen ? maxGroupMembers : 2,
      isSeniorReference: isSeniorRef,
      githubLink: isSeniorRef ? githubLink.trim() : undefined,
      docLink: isSeniorRef ? docLink.trim() : undefined,
    };

    try {
      if (isEditMode) {
        await api.put(`/fyp/${editPost._id}`, payload);
      } else {
        await api.post('/fyp', payload);
      }
      
      // Play Lottie Success
      setShowSuccessAnim(true);
    } catch (err) {
      console.error('Failed to submit post:', err);
      const errorMsg = err.response?.data?.error || 'Failed to save post. Please try again.';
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
        <Text style={styles.headerTitle}>{isEditMode ? 'Edit FYP Post' : 'Create FYP Post'}</Text>
        <View style={{ width: 40 }} />
      </View>

      {showSuccessAnim ? (
        <View style={styles.successContainer}>
          <LottieView
            source={require('../../../assets/success.json')}
            autoPlay
            loop={false}
            onAnimationFinish={() => {
              setShowSuccessAnim(false);
              navigation.goBack();
            }}
            style={styles.lottie}
          />
          <Text style={styles.successText}>Post Saved Successfully!</Text>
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
                <Text style={styles.counterText}>{title.length}/100</Text>
              </View>
              <TextInput
                value={title}
                onChangeText={setTitle}
                maxLength={100}
                placeholder="e.g. AI-Powered Smart Campus Navigation System"
                placeholderTextColor={colors.textSecondary}
                style={styles.textInput}
              />
            </View>

            {/* Description */}
            <View style={styles.inputContainer}>
              <View style={styles.inputLabelRow}>
                <Text style={styles.inputLabel}>Description</Text>
                <Text style={styles.counterText}>{description.length}/2000</Text>
              </View>
              <TextInput
                value={description}
                onChangeText={setDescription}
                maxLength={2000}
                multiline
                numberOfLines={6}
                placeholder="Describe your FYP idea, technologies needed, requirements..."
                placeholderTextColor={colors.textSecondary}
                style={[styles.textInput, styles.textArea]}
              />
            </View>

            {/* Domains Selection Grid */}
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Select Domains (Select at least one)</Text>
              <View style={styles.domainsGrid}>
                {DOMAINS.map((domain) => {
                  const isSelected = selectedDomains.includes(domain);
                  return (
                    <TouchableOpacity
                      key={domain}
                      style={[styles.gridChip, isSelected && styles.gridChipSelected]}
                      onPress={() => toggleDomain(domain)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.gridChipText, isSelected && styles.gridChipTextSelected]}>
                        {domain}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Supervisor Name */}
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Supervisor Name (Optional)</Text>
              <TextInput
                value={supervisorName}
                onChangeText={setSupervisorName}
                placeholder="e.g. Dr. Muhammad Ali"
                placeholderTextColor={colors.textSecondary}
                style={styles.textInput}
              />
            </View>

            {/* Forming Group Toggle */}
            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.toggleLabel}>Open to forming a group?</Text>
                <Text style={styles.toggleSub}>Allow other students to send requests to join.</Text>
              </View>
              <Switch
                value={isGroupOpen}
                onValueChange={setIsGroupOpen}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            {/* Max Group Members (Stepper) */}
            {isGroupOpen && (
              <View style={styles.stepperContainer}>
                <Text style={styles.stepperLabel}>Max Group Members (Including You)</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity style={styles.stepperBtn} onPress={handleDecrementMembers}>
                    <Feather name="minus" size={18} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={styles.stepperValue}>{maxGroupMembers}</Text>
                  <TouchableOpacity style={styles.stepperBtn} onPress={handleIncrementMembers}>
                    <Feather name="plus" size={18} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Completed FYP Reference Toggle */}
            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.toggleLabel}>Completed FYP Reference</Text>
                <Text style={styles.toggleSub}>Is this a completed project resource?</Text>
              </View>
              <Switch
                value={isSeniorRef}
                onValueChange={setIsSeniorRef}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>

            {/* GitHub and Doc Links */}
            {isSeniorRef && (
              <View style={styles.linksContainer}>
                <View style={styles.inputContainer}>
                  <Text style={styles.inputLabel}>GitHub Repository Link</Text>
                  <TextInput
                    value={githubLink}
                    onChangeText={setGithubLink}
                    placeholder="https://github.com/username/repo"
                    placeholderTextColor={colors.textSecondary}
                    autoCapitalize="none"
                    style={styles.textInput}
                  />
                </View>
                <View style={styles.inputContainer}>
                  <Text style={styles.inputLabel}>Documentation Link</Text>
                  <TextInput
                    value={docLink}
                    onChangeText={setDocLink}
                    placeholder="https://drive.google.com/..."
                    placeholderTextColor={colors.textSecondary}
                    autoCapitalize="none"
                    style={styles.textInput}
                  />
                </View>
              </View>
            )}

            {/* Submit Button */}
            <TouchableOpacity 
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
              onPress={handleSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>{isEditMode ? 'Update Post' : 'Publish Post'}</Text>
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
  textArea: { height: 120, textAlignVertical: 'top' },
  domainsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  gridChip: { 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    borderRadius: radii.full, 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border 
  },
  gridChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  gridChipText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  gridChipTextSelected: { color: '#fff' },
  
  toggleRow: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    paddingVertical: spacing.md, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border,
    marginBottom: spacing.md 
  },
  toggleLabel: { ...typography.body, fontWeight: '600', color: colors.text },
  toggleSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  
  stepperContainer: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.sm 
  },
  stepperLabel: { ...typography.bodySmall, fontWeight: '600', color: colors.text },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border },
  stepperBtn: { padding: spacing.sm },
  stepperValue: { paddingHorizontal: spacing.md, ...typography.body, fontWeight: '700', color: colors.text },

  linksContainer: { 
    backgroundColor: colors.surface, 
    borderRadius: radii.lg, 
    borderWidth: 1, 
    borderColor: colors.border, 
    padding: spacing.base, 
    marginBottom: spacing.lg 
  },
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
  successText: { ...typography.h3, fontWeight: '700', color: colors.text, marginTop: spacing.base }
});
