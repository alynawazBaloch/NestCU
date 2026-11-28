import React, { useState, useRef, useEffect } from 'react';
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
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';

const SEMESTERS = ['1', '2', '3', '4', '5', '6', '7', '8'];
const TYPES = ['Past Paper', 'Notes', 'Summary', 'Slides', 'Other'];

export default function UploadResourceScreen({ navigation }) {
  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('1');
  const [selectedType, setSelectedType] = useState('Notes');
  const [description, setDescription] = useState('');
  
  // File State
  const [attachedFile, setAttachedFile] = useState(null); // { name, size, type, url }
  
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleSelectFileMock = () => {
    // Mock selecting a PDF file
    const mockFile = {
      name: `Semester_${selectedSemester}_${selectedType.replace(' ', '_')}_Resource.pdf`,
      size: '2.4 MB',
      fileType: 'pdf',
      fileUrl: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf' // standard public dummy PDF
    };
    setAttachedFile(mockFile);
  };

  const handleRemoveFile = () => {
    setAttachedFile(null);
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      Alert.alert('Validation Error', 'Title is required.');
      return;
    }
    if (!courseCode.trim()) {
      Alert.alert('Validation Error', 'Course code is required.');
      return;
    }
    if (!attachedFile) {
      Alert.alert('Validation Error', 'Please attach a resource file.');
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);

    // Simulate progress bar upload animation
    const interval = setInterval(() => {
      setUploadProgress(prev => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 10;
      });
    }, 150);

    // Wait for upload animation
    setTimeout(async () => {
      try {
        const formData = new FormData();
        formData.append('title', title.trim());
        formData.append('courseCode', courseCode.trim().toUpperCase());
        formData.append('semester', String(selectedSemester));
        formData.append('type', selectedType);
        if (description.trim()) {
          formData.append('description', description.trim());
        }

        formData.append('file', {
          uri: attachedFile.uri || (Platform.OS === 'android' ? 'file:///dummy.pdf' : 'dummy.pdf'),
          name: attachedFile.name || 'document.pdf',
          type: 'application/pdf'
        });

        const res = await api.post('/resources', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        clearInterval(interval);
        
        Alert.alert('Success', 'Resource uploaded successfully!');
        navigation.replace('ResourceDetail', { id: res.data.resource._id });
      } catch (err) {
        clearInterval(interval);
        console.error('Failed to upload resource:', err);
        Alert.alert('Error', err.response?.data?.error || 'Failed to upload resource.');
        setSubmitting(false);
        setUploadProgress(0);
      }
    }, 1600);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Upload Resource</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView 
        style={{ flex: 1 }} 
        behavior={Platform.OS === 'ios' ? 'padding' : null}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          
          {/* Title */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Midterm Past Paper CS201 - Spring 2025"
              placeholderTextColor={colors.textSecondary}
              style={styles.textInput}
            />
          </View>

          {/* Course Code */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Course Code</Text>
            <TextInput
              value={courseCode}
              onChangeText={setCourseCode}
              placeholder="e.g. CS201"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              style={styles.textInput}
            />
          </View>

          {/* Semester (Pill Row) */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Semester</Text>
            <View style={styles.semesterRow}>
              {SEMESTERS.map((sem) => {
                const isSelected = selectedSemester === sem;
                return (
                  <TouchableOpacity
                    key={sem}
                    onPress={() => setSelectedSemester(sem)}
                    style={[styles.semChip, isSelected && styles.semChipSelected]}
                  >
                    <Text style={[styles.semChipText, isSelected && styles.semChipTextSelected]}>
                      {sem}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Type (5-card Radio) */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Resource Type</Text>
            <View style={styles.typesContainer}>
              {TYPES.map((type) => {
                const isSelected = selectedType === type;
                return (
                  <TouchableOpacity
                    key={type}
                    onPress={() => setSelectedType(type)}
                    style={[styles.typeCard, isSelected && styles.typeCardSelected]}
                  >
                    <Feather 
                      name={isSelected ? 'check-circle' : 'circle'} 
                      size={18} 
                      color={isSelected ? colors.primary : colors.textSecondary} 
                    />
                    <Text style={[styles.typeCardText, isSelected && { fontWeight: '700', color: colors.primary }]}>
                      {type}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* File Attachment */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>File Attachment (PDF, DOC, PPT up to 20MB)</Text>
            {attachedFile ? (
              <View style={styles.attachedCard}>
                <Feather name="file-text" size={24} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachedFileName} numberOfLines={1}>{attachedFile.name}</Text>
                  <Text style={styles.attachedFileSize}>{attachedFile.size}</Text>
                </View>
                <TouchableOpacity onPress={handleRemoveFile}>
                  <Feather name="x" size={20} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.uploadBtn} onPress={handleSelectFileMock}>
                <Feather name="plus-circle" size={24} color={colors.primary} />
                <Text style={styles.uploadBtnText}>Select Document File</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Description */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Description (Optional)</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Provide a brief description of what this resource contains..."
              placeholderTextColor={colors.textSecondary}
              multiline
              numberOfLines={4}
              style={[styles.textInput, styles.textArea]}
            />
          </View>

          {/* Progress Bar during submit */}
          {submitting && (
            <View style={styles.progressContainer}>
              <Text style={styles.progressText}>Uploading resource... {uploadProgress}%</Text>
              <View style={styles.progressBarBg}>
                <View style={[styles.progressBarFill, { width: `${uploadProgress}%` }]} />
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
              <Text style={styles.submitBtnText}>Upload Resource</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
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
  inputLabel: { ...typography.body, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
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
  textArea: { height: 100, textAlignVertical: 'top' },
  semesterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  semChip: { 
    width: 40, 
    height: 40, 
    borderRadius: radii.full, 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  semChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  semChipText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '700' },
  semChipTextSelected: { color: '#fff' },

  typesContainer: { gap: spacing.xs },
  typeCard: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.base, 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    padding: spacing.md 
  },
  typeCardSelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  typeCardText: { ...typography.body, color: colors.textSecondary },

  attachedCard: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.base, 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    padding: spacing.base 
  },
  attachedFileName: { ...typography.body, fontWeight: '600', color: colors.text },
  attachedFileSize: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  uploadBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.sm, 
    paddingVertical: spacing.lg, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.primary, 
    borderStyle: 'dashed',
    backgroundColor: colors.primaryLight 
  },
  uploadBtnText: { ...typography.bodySmall, fontWeight: '700', color: colors.primary },

  progressContainer: { marginVertical: spacing.md },
  progressText: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: 4 },
  progressBarBg: { height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: colors.primary },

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
  submitBtnText: { ...typography.body, fontWeight: '700', color: '#fff' }
});
