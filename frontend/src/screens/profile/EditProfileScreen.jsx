import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Switch,
  Alert,
  Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, spacing, typography, radii, shadows, getTheme } from '../../theme';
import api, { resolveMediaUrl } from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { triggerHaptic } from '../../utils/haptics';
import { pickImagesFromLibrarySafely, takePhotoWithCameraSafely } from '../../utils/mediaPickerHelper';

const DEPARTMENTS = ['BCS', 'BSE', 'BEE', 'MBA', 'BBA', 'BSCS', 'other'];
const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

export default function EditProfileScreen({ navigation }) {
  const { user: authUser, setUser: setAuthUser, updateUser, isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [initialData, setInitialData] = useState(null);
  const skipBeforeRemoveRef = useRef(false);

  const showNotice = (title, message) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}: ${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  // Form Fields
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('BCS');
  const [yearOfStudy, setYearOfStudy] = useState('1st Year');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('unspecified');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [showPhone, setShowPhone] = useState(false);
  const [allowStrangerMessages, setAllowStrangerMessages] = useState(true);
  const [photoUri, setPhotoUri] = useState(null);
  const [photoAsset, setPhotoAsset] = useState(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  // Inline Validation Errors
  const [errors, setErrors] = useState({});

  // Dropdown UI state
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [showYearModal, setShowYearModal] = useState(false);
  const [showGenderModal, setShowGenderModal] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await api.get('/profile/me');
      const user = res.data.user;

      setName(user.name || '');
      setDepartment(user.department || 'BCS');
      setYearOfStudy(user.yearOfStudy || '1st Year');
      setPhone(user.phone || '');
      setGender(user.gender || 'unspecified');
      setEmergencyContactName(user.emergencyContactName || '');
      setEmergencyContactPhone(user.emergencyContactPhone || '');
      setAvatarUrl(user.avatarUrl || '');
      setShowPhone(user.privacySettings?.showPhone || false);
      setAllowStrangerMessages(user.privacySettings?.allowStrangerMessages ?? true);

      setInitialData({
        name: user.name || '',
        department: user.department || 'BCS',
        yearOfStudy: user.yearOfStudy || '1st Year',
        phone: user.phone || '',
        gender: user.gender || 'unspecified',
        emergencyContactName: user.emergencyContactName || '',
        emergencyContactPhone: user.emergencyContactPhone || '',
        avatarUrl: user.avatarUrl || '',
        showPhone: user.privacySettings?.showPhone || false,
        allowStrangerMessages: user.privacySettings?.allowStrangerMessages ?? true
      });
    } catch (err) {
      console.error('Error fetching profile:', err);
      Alert.alert('Error', 'Failed to load profile details.');
    } finally {
      setLoading(false);
    }
  };

  const hasChanges = useCallback(() => {
    if (!initialData) return false;
    return (
      name !== initialData.name ||
      department !== initialData.department ||
      yearOfStudy !== initialData.yearOfStudy ||
      phone !== initialData.phone ||
      gender !== initialData.gender ||
      emergencyContactName !== initialData.emergencyContactName ||
      emergencyContactPhone !== initialData.emergencyContactPhone ||
      avatarUrl !== initialData.avatarUrl ||
      showPhone !== initialData.showPhone ||
      allowStrangerMessages !== initialData.allowStrangerMessages ||
      photoChanged
    );
  }, [
    initialData,
    name,
    department,
    yearOfStudy,
    phone,
    gender,
    emergencyContactName,
    emergencyContactPhone,
    avatarUrl,
    showPhone,
    allowStrangerMessages,
    photoChanged
  ]);

  // Prompt confirmation on back if there are unsaved changes
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (skipBeforeRemoveRef.current || !hasChanges() || saving) {
        return;
      }
      e.preventDefault();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const confirmed = window.confirm('Discard Changes?\n\nYou have unsaved changes. Are you sure you want to discard them and leave?');
        if (confirmed) {
          navigation.dispatch(e.data.action);
        }
        return;
      }
      Alert.alert(
        'Discard Changes?',
        'You have unsaved changes. Are you sure you want to discard them and leave?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => navigation.dispatch(e.data.action)
          }
        ]
      );
    });
    return unsubscribe;
  }, [navigation, hasChanges, saving]);

  const formatPakistaniPhone = (text) => {
    const cleaned = text.replace(/\D/g, '');
    let formatted = cleaned;
    if (cleaned.length > 4) {
      formatted = `${cleaned.slice(0, 4)}-${cleaned.slice(4, 11)}`;
    }
    return formatted;
  };

  const handlePhoneChange = (text) => {
    const formatted = formatPakistaniPhone(text);
    setPhone(formatted);
    validateField('phone', formatted);
  };

  const handleEmergencyPhoneChange = (text) => {
    const formatted = formatPakistaniPhone(text);
    setEmergencyContactPhone(formatted);
    validateField('emergencyContactPhone', formatted);
  };

  const validateField = (field, value) => {
    const newErrors = { ...errors };
    const pakistaniPhoneRegex = /^(03[0-9]{2}-?[0-9]{7})$/;

    if (field === 'name') {
      if (!value || value.trim().length < 3 || value.trim().length > 50) {
        newErrors.name = 'Name must be 3 to 50 characters';
      } else {
        delete newErrors.name;
      }
    }

    if (field === 'phone') {
      if (value && value.trim() !== '' && !pakistaniPhoneRegex.test(value.trim())) {
        newErrors.phone = 'Format must be 03XX-XXXXXXX';
      } else {
        delete newErrors.phone;
      }
    }

    if (field === 'emergencyContactPhone') {
      if (value && value.trim() !== '') {
        if (!pakistaniPhoneRegex.test(value.trim())) {
          newErrors.emergencyContactPhone = 'Format must be 03XX-XXXXXXX';
        } else if (phone && value.replace(/\D/g, '') === phone.replace(/\D/g, '')) {
          newErrors.emergencyContactPhone = 'Cannot be your own phone number';
        } else {
          delete newErrors.emergencyContactPhone;
        }
      } else {
        delete newErrors.emergencyContactPhone;
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handlePickImage = async () => {
    const res = await pickImagesFromLibrarySafely({
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!res.granted && res.error) {
      Alert.alert('Permission Denied', res.error);
      return;
    }
    if (!res.canceled && res.assets.length > 0 && res.assets[0]?.uri) {
      const asset = res.assets[0];
      setPhotoUri(asset.uri);
      setPhotoAsset(asset);
      setPhotoChanged(true);
      setUploadError(null);
      setAvatarLoadError(false);
    }
  };

  const handleTakePhoto = async () => {
    const res = await takePhotoWithCameraSafely({
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!res.granted && res.error) {
      showNotice('Permission Denied', res.error);
      return;
    }
    if (!res.canceled && res.assets.length > 0 && res.assets[0]?.uri) {
      const asset = res.assets[0];
      setPhotoUri(asset.uri);
      setPhotoAsset(asset);
      setPhotoChanged(true);
      setUploadError(null);
      setAvatarLoadError(false);
    }
  };

  const handlePhotoPress = () => {
    if (Platform.OS === 'web') {
      handlePickImage();
      return;
    }
    Alert.alert(
      'Profile Photo',
      'Choose an option:',
      [
        { text: 'Take Photo', onPress: handleTakePhoto },
        { text: 'Choose from Library', onPress: handlePickImage },
        {
          text: 'Remove Photo',
          style: 'destructive',
          onPress: () => {
            setAvatarUrl('');
            setPhotoUri(null);
            setPhotoAsset(null);
            setPhotoChanged(true);
            setAvatarLoadError(false);
          }
        },
        { text: 'Cancel', style: 'cancel' }
      ]
    );
  };

  const uploadPhotoFile = async (assetOrUri) => {
    setUploading(true);
    setUploadError(null);
    try {
      const uri = typeof assetOrUri === 'string' ? assetOrUri : assetOrUri?.uri;
      const rawMime = typeof assetOrUri === 'object' ? assetOrUri?.mimeType : '';
      const mimeType = rawMime && rawMime.includes('/') ? rawMime : 'image/jpeg';
      const rawName = (typeof assetOrUri === 'object' && assetOrUri?.fileName) || 'avatar.jpg';
      const fileName = rawName.includes('.') ? rawName : 'avatar.jpg';

      const formData = new FormData();
      let uploadedUrl = '';
      if (Platform.OS === 'web') {
        let fileOrBlob = typeof assetOrUri === 'object' ? assetOrUri?.file : null;
        if (!fileOrBlob && uri) {
          const response = await fetch(uri);
          fileOrBlob = await response.blob();
        }
        if (!fileOrBlob) {
          throw new Error('Could not read selected image');
        }
        formData.append('avatar', fileOrBlob, fileName);
        const res = await api.post('/users/avatar', formData, {
          headers: { 'Content-Type': undefined },
          transformRequest: (data) => data
        });
        uploadedUrl = res.data?.avatarUrl || res.data?.url || '';
      } else {
        formData.append('avatar', {
          uri,
          name: fileName,
          type: mimeType
        });

        const res = await api.post('/users/avatar', formData, {
          headers: { 'Content-Type': undefined },
          transformRequest: (data) => data,
          timeout: 60000
        });
        uploadedUrl = res.data?.avatarUrl || res.data?.url || '';
      }

      if (!uploadedUrl || typeof uploadedUrl !== 'string' || uploadedUrl.startsWith('file://')) {
        throw new Error('Server did not return a permanent image URL');
      }
      updateUser({ avatarUrl: uploadedUrl });
      return uploadedUrl;
    } catch (err) {
      console.warn('Photo upload failed:', err?.response?.data?.error || err?.message || err);
      setUploadError(err.response?.data?.error || 'Photo upload failed');
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    // Validate all fields
    const isNameValid = validateField('name', name);
    const isPhoneValid = validateField('phone', phone);
    const isEmergencyValid = validateField('emergencyContactPhone', emergencyContactPhone);

    if (!isNameValid || !isPhoneValid || !isEmergencyValid) {
      showNotice('Validation Error', 'Please correct the errors in the form before saving.');
      return;
    }

    setSaving(true);
    try {
      let finalAvatarUrl = avatarUrl;

      // If photo was changed to a local file URI, upload it first
      if (photoChanged && photoUri) {
        try {
          finalAvatarUrl = await uploadPhotoFile(photoAsset || photoUri);
        } catch (uploadErr) {
          if (Platform.OS === 'web') {
            showNotice('Upload Failed', 'Could not upload profile photo. Your changes have been preserved.');
          } else {
            Alert.alert(
              'Upload Failed',
              'Could not upload profile photo. Your changes have been preserved. Would you like to retry?',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Retry', onPress: handleSave }
              ]
            );
          }
          setSaving(false);
          return;
        }
      }

      const updatePayload = {
        name: name.trim(),
        department,
        yearOfStudy,
        phone: phone ? phone.trim() : '',
        gender,
        emergencyContactName: emergencyContactName.trim(),
        emergencyContactPhone: emergencyContactPhone ? emergencyContactPhone.trim() : '',
        privacySettings: {
          showPhone,
          allowStrangerMessages
        }
      };

      if (photoChanged) {
        updatePayload.avatarUrl = finalAvatarUrl || '';
      }

      const res = await api.put('/profile/me', updatePayload);
      const savedUser = res.data?.user;
      if (savedUser) {
        updateUser(savedUser, { allowClearAvatar: photoChanged && !finalAvatarUrl });
      } else if (photoChanged) {
        updateUser({ avatarUrl: finalAvatarUrl || '' }, { allowClearAvatar: !finalAvatarUrl });
      }

      // Sync baseline state so hasChanges() becomes false and never triggers "Discard Changes?"
      const syncedSnapshot = {
        name: savedUser?.name ?? updatePayload.name,
        department: savedUser?.department ?? updatePayload.department,
        yearOfStudy: savedUser?.yearOfStudy ?? updatePayload.yearOfStudy,
        phone: savedUser?.phone ?? updatePayload.phone,
        gender: savedUser?.gender ?? updatePayload.gender,
        emergencyContactName: savedUser?.emergencyContactName ?? updatePayload.emergencyContactName,
        emergencyContactPhone: savedUser?.emergencyContactPhone ?? updatePayload.emergencyContactPhone,
        avatarUrl: savedUser?.avatarUrl ?? finalAvatarUrl ?? '',
        showPhone: savedUser?.privacySettings?.showPhone ?? showPhone,
        allowStrangerMessages: savedUser?.privacySettings?.allowStrangerMessages ?? allowStrangerMessages,
      };
      skipBeforeRemoveRef.current = true;
      setName(syncedSnapshot.name);
      setDepartment(syncedSnapshot.department);
      setYearOfStudy(syncedSnapshot.yearOfStudy);
      setPhone(syncedSnapshot.phone);
      setGender(syncedSnapshot.gender);
      setEmergencyContactName(syncedSnapshot.emergencyContactName);
      setEmergencyContactPhone(syncedSnapshot.emergencyContactPhone);
      setAvatarUrl(syncedSnapshot.avatarUrl);
      setShowPhone(syncedSnapshot.showPhone);
      setAllowStrangerMessages(syncedSnapshot.allowStrangerMessages);
      setPhotoUri(null);
      setPhotoAsset(null);
      setPhotoChanged(false);
      setAvatarLoadError(false);
      setInitialData(syncedSnapshot);

      triggerHaptic('success');
      if (Platform.OS === 'web') {
        navigation.goBack();
      } else {
        Alert.alert('Success', 'Profile updated successfully!', [
          { text: 'OK', onPress: () => navigation.goBack() }
        ]);
      }
    } catch (err) {
      console.warn('Error saving profile:', err?.response?.data?.error || err?.message || err);
      showNotice('Update Failed', err.response?.data?.error || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: activeColors.background }]}>
        <ActivityIndicator size="large" color={activeColors.primary} />
      </View>
    );
  }

  const isSaveDisabled = !hasChanges() || saving || uploading || Object.keys(errors).length > 0;
  const resolvedSavedAvatar = resolveMediaUrl(avatarUrl);
  const activeAvatarUri = photoUri || (!avatarLoadError ? resolvedSavedAvatar : null);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: isDark ? activeColors.background : '#FFFFFF' }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: isDark ? activeColors.border : '#F1F5F9' }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[
            styles.headerIconBtn,
            { backgroundColor: isDark ? activeColors.surface : '#F8FAFC', borderColor: isDark ? activeColors.border : '#E2E8F0' }
          ]}
        >
          <Feather name="arrow-left" size={20} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Edit Profile</Text>
        <TouchableOpacity
          onPress={handleSave}
          disabled={isSaveDisabled}
          style={[
            styles.saveBtn,
            { backgroundColor: isDark ? activeColors.primary : '#181A1F' },
            isSaveDisabled && styles.saveBtnDisabled
          ]}
        >
          {saving || uploading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.saveBtnText}>Save</Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Avatar Section */}
        <View style={styles.avatarSection}>
          <TouchableOpacity
            style={styles.avatarWrapper}
            onPress={handlePhotoPress}
            activeOpacity={0.8}
            disabled={uploading}
          >
            {activeAvatarUri ? (
              <ExpoImage
                source={{ uri: activeAvatarUri }}
                style={styles.avatarImage}
                contentFit="cover"
                transition={200}
                onError={() => setAvatarLoadError(true)}
              />
            ) : (
              <View style={[styles.avatarPlaceholder, { backgroundColor: isDark ? '#1E293B' : '#DBEAFE' }]}>
                <Text style={[styles.avatarPlaceholderText, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>
                  {(name || authUser?.name || 'N').trim().charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            {uploading ? (
              <View style={styles.uploadOverlay}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            ) : (
              <View style={[styles.cameraIconBadge, { backgroundColor: isDark ? activeColors.primary : '#181A1F' }]}>
                <Feather name="camera" size={14} color="#fff" />
              </View>
            )}
          </TouchableOpacity>

          <View style={styles.photoActionRow}>
            <TouchableOpacity onPress={handlePhotoPress}>
              <Text style={[styles.changePhotoText, { color: activeColors.primary }]}>
                {uploading ? 'Uploading Photo...' : 'Change Profile Photo'}
              </Text>
            </TouchableOpacity>
            {Platform.OS === 'web' && (photoUri || avatarUrl) ? (
              <TouchableOpacity
                onPress={() => {
                  setAvatarUrl('');
                  setPhotoUri(null);
                  setPhotoAsset(null);
                  setPhotoChanged(true);
                  setAvatarLoadError(false);
                }}
              >
                <Text style={styles.removePhotoText}>Remove</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {uploadError && (
            <View style={styles.uploadErrorRow}>
              <Text style={styles.uploadErrorText}>{uploadError}</Text>
              <TouchableOpacity onPress={() => uploadPhotoFile(photoAsset || photoUri)}>
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Input Fields */}
        <View style={styles.formContainer}>
          {/* Display Name */}
          <Text style={[styles.label, { color: activeColors.text }]}>Display Name *</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDark ? activeColors.card : '#F8FAFC', borderColor: errors.name ? '#EF4444' : activeColors.border }]}>
            <Feather name="user" size={18} color={activeColors.textSecondary} />
            <TextInput
              value={name}
              onChangeText={(t) => { setName(t); validateField('name', t); }}
              placeholder="e.g. Ali Ahmed"
              placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
              style={[styles.input, { color: activeColors.text }]}
              maxLength={50}
            />
          </View>
          {errors.name && <Text style={styles.errorText}>{errors.name}</Text>}

          {/* Gender Selector */}
          <Text style={[styles.label, { color: activeColors.text }]}>Gender (for same-gender carpools)</Text>
          <TouchableOpacity
            onPress={() => setShowGenderModal(!showGenderModal)}
            style={[styles.dropdownBtn, { backgroundColor: isDark ? activeColors.card : '#F8FAFC', borderColor: activeColors.border }]}
          >
            <View style={styles.dropdownValueWrapper}>
              <Feather name="shield" size={18} color={activeColors.textSecondary} />
              <Text style={[styles.dropdownText, { color: activeColors.text }]}>
                {gender === 'male' ? '👨 Male' : gender === 'female' ? '👩 Female' : gender === 'other' ? 'Other' : 'Prefer not to say'}
              </Text>
            </View>
            <Feather name={showGenderModal ? 'chevron-up' : 'chevron-down'} size={18} color={activeColors.textSecondary} />
          </TouchableOpacity>
          {showGenderModal && (
            <View style={[styles.dropdownList, { backgroundColor: isDark ? activeColors.card : '#FFFFFF', borderColor: activeColors.border }]}>
              {[
                { key: 'male', label: '👨 Male' },
                { key: 'female', label: '👩 Female' },
                { key: 'other', label: 'Other' },
                { key: 'unspecified', label: 'Prefer not to say' }
              ].map((g) => (
                <TouchableOpacity
                  key={g.key}
                  onPress={() => { setGender(g.key); setShowGenderModal(false); }}
                  style={[styles.dropdownItem, { borderBottomColor: activeColors.border }]}
                >
                  <Text style={[styles.dropdownItemText, { color: activeColors.text }, gender === g.key && { color: activeColors.primary, fontWeight: '700' }]}>
                    {g.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Department Selector */}
          <Text style={[styles.label, { color: activeColors.text }]}>Department</Text>
          <TouchableOpacity
            onPress={() => setShowDeptModal(!showDeptModal)}
            style={[styles.dropdownBtn, { backgroundColor: isDark ? activeColors.card : '#F8FAFC', borderColor: activeColors.border }]}
          >
            <View style={styles.dropdownValueWrapper}>
              <Feather name="book-open" size={18} color={activeColors.textSecondary} />
              <Text style={[styles.dropdownText, { color: activeColors.text }]}>{department}</Text>
            </View>
            <Feather name={showDeptModal ? 'chevron-up' : 'chevron-down'} size={18} color={activeColors.textSecondary} />
          </TouchableOpacity>
          {showDeptModal && (
            <View style={[styles.dropdownList, { backgroundColor: isDark ? activeColors.card : '#FFFFFF', borderColor: activeColors.border }]}>
              {DEPARTMENTS.map((dept) => (
                <TouchableOpacity
                  key={dept}
                  onPress={() => { setDepartment(dept); setShowDeptModal(false); }}
                  style={[styles.dropdownItem, { borderBottomColor: activeColors.border }]}
                >
                  <Text style={[styles.dropdownItemText, { color: activeColors.text }, department === dept && { color: activeColors.primary, fontWeight: '700' }]}>
                    {dept}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Year Selector */}
          <Text style={[styles.label, { color: activeColors.text }]}>Year of Study</Text>
          <TouchableOpacity
            onPress={() => setShowYearModal(!showYearModal)}
            style={[styles.dropdownBtn, { backgroundColor: isDark ? activeColors.card : '#F8FAFC', borderColor: activeColors.border }]}
          >
            <View style={styles.dropdownValueWrapper}>
              <Feather name="calendar" size={18} color={activeColors.textSecondary} />
              <Text style={[styles.dropdownText, { color: activeColors.text }]}>{yearOfStudy}</Text>
            </View>
            <Feather name={showYearModal ? 'chevron-up' : 'chevron-down'} size={18} color={activeColors.textSecondary} />
          </TouchableOpacity>
          {showYearModal && (
            <View style={[styles.dropdownList, { backgroundColor: isDark ? activeColors.card : '#FFFFFF', borderColor: activeColors.border }]}>
              {YEARS.map((y) => (
                <TouchableOpacity
                  key={y}
                  onPress={() => { setYearOfStudy(y); setShowYearModal(false); }}
                  style={[styles.dropdownItem, { borderBottomColor: activeColors.border }]}
                >
                  <Text style={[styles.dropdownItemText, { color: activeColors.text }, yearOfStudy === y && { color: activeColors.primary, fontWeight: '700' }]}>
                    {y}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Phone Number */}
          <Text style={[styles.label, { color: activeColors.text }]}>Mobile Phone (Pakistani 03XX-XXXXXXX)</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDark ? activeColors.card : '#F8FAFC', borderColor: errors.phone ? '#EF4444' : activeColors.border }]}>
            <Feather name="phone" size={18} color={activeColors.textSecondary} />
            <TextInput
              value={phone}
              onChangeText={handlePhoneChange}
              placeholder="e.g. 0300-1234567"
              placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
              keyboardType="phone-pad"
              maxLength={12}
              style={[styles.input, { color: activeColors.text }]}
            />
          </View>
          {errors.phone && <Text style={styles.errorText}>{errors.phone}</Text>}

          {/* Emergency Contact Section */}
          <Text style={[styles.sectionHeader, { color: activeColors.text, marginTop: 24 }]}>Emergency Contact (SOS)</Text>
          <Text style={styles.fieldHint}>Alerted automatically if you trigger an emergency SOS during a ride.</Text>

          <Text style={[styles.label, { color: activeColors.text }]}>Emergency Contact Name</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDark ? activeColors.card : '#F8FAFC', borderColor: activeColors.border }]}>
            <Feather name="user-check" size={18} color={activeColors.textSecondary} />
            <TextInput
              value={emergencyContactName}
              onChangeText={setEmergencyContactName}
              placeholder="e.g. Parent or Guardian Name"
              placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
              style={[styles.input, { color: activeColors.text }]}
            />
          </View>

          <Text style={[styles.label, { color: activeColors.text }]}>Emergency Contact Phone (Must not be your own)</Text>
          <View style={[styles.inputWrapper, { backgroundColor: isDark ? activeColors.card : '#F8FAFC', borderColor: errors.emergencyContactPhone ? '#EF4444' : activeColors.border }]}>
            <Feather name="phone-call" size={18} color={activeColors.textSecondary} />
            <TextInput
              value={emergencyContactPhone}
              onChangeText={handleEmergencyPhoneChange}
              placeholder="e.g. 0300-7654321"
              placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
              keyboardType="phone-pad"
              maxLength={12}
              style={[styles.input, { color: activeColors.text }]}
            />
          </View>
          {errors.emergencyContactPhone && <Text style={styles.errorText}>{errors.emergencyContactPhone}</Text>}

          {/* Privacy Toggles */}
          <Text style={[styles.sectionHeader, { color: activeColors.text, marginTop: 24 }]}>Privacy Preferences</Text>
          
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.toggleTitle, { color: activeColors.text }]}>Show Phone Number</Text>
              <Text style={styles.toggleDesc}>Display your phone number on listings and rides for confirmed peers</Text>
            </View>
            <Switch
              value={showPhone}
              onValueChange={setShowPhone}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>

          <View style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.toggleTitle, { color: activeColors.text }]}>Allow Messages from Strangers</Text>
              <Text style={styles.toggleDesc}>Let other verified students message you without an active listing</Text>
            </View>
            <Switch
              value={allowStrangerMessages}
              onValueChange={setAllowStrangerMessages}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  headerBtn: { padding: 4 },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerTitle: { ...typography.h3, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  saveBtn: {
    backgroundColor: '#181A1F',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: radii.full
  },
  saveBtnDisabled: {
    backgroundColor: '#94A3B8',
    opacity: 0.6
  },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  scrollContent: { paddingBottom: 48 },
  avatarSection: { alignItems: 'center', paddingVertical: 22 },
  avatarWrapper: {
    width: 100,
    height: 100,
    borderRadius: 50,
    position: 'relative',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    ...shadows.md
  },
  avatarImage: { width: '100%', height: '100%', borderRadius: 50 },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarPlaceholderText: { fontSize: 34, fontWeight: '800' },
  uploadOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cameraIconBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#181A1F',
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center'
  },
  photoActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 10
  },
  changePhotoText: { fontSize: 14, fontWeight: '700' },
  removePhotoText: { fontSize: 13, fontWeight: '600', color: '#EF4444' },
  uploadErrorRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  uploadErrorText: { fontSize: 12, color: '#EF4444', marginRight: 8 },
  retryText: { fontSize: 12, color: '#2563EB', fontWeight: '700' },
  formContainer: { paddingHorizontal: 20 },
  label: { ...typography.captionBold, fontSize: 13, marginBottom: 6, marginTop: 14 },
  sectionHeader: { ...typography.h3, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  fieldHint: { fontSize: 12, color: '#64748B', marginBottom: 10 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 48
  },
  input: { flex: 1, marginLeft: 10, fontSize: 14 },
  errorText: { color: '#EF4444', fontSize: 11, marginTop: 4, marginLeft: 4 },
  dropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 48
  },
  dropdownValueWrapper: { flexDirection: 'row', alignItems: 'center' },
  dropdownText: { marginLeft: 10, fontSize: 14 },
  dropdownList: {
    borderWidth: 1,
    borderRadius: radii.md,
    marginTop: 4,
    overflow: 'hidden',
    ...shadows.sm
  },
  dropdownItem: { paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1 },
  dropdownItemText: { fontSize: 14 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  toggleTitle: { ...typography.bodyBold, fontSize: 14 },
  toggleDesc: { ...typography.caption, fontSize: 12, color: '#64748B', marginTop: 2 }
});
