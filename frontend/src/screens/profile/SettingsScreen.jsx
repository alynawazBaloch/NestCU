import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
  Modal,
  Linking,
  Share,
  Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { spacing, typography, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { getToken } from '../../utils/secureStore';
import PolicyModal from '../../components/system/PolicyModal';
import { triggerHaptic } from '../../utils/haptics';

export default function SettingsScreen({ navigation }) {
  const { user, clearAuth: clearAuthStore } = useAuthStore();
  const { isDark, colors: activeColors, setDarkMode } = useTheme();
  const [loading, setLoading] = useState(true);

  // Notifications State (all 6 toggles + quiet hours)
  const [rideUpdates, setRideUpdates] = useState(true);
  const [newMessages, setNewMessages] = useState(true);
  const [bookInquiries, setBookInquiries] = useState(true);
  const [techInquiries, setTechInquiries] = useState(true);
  const [academicActivity, setAcademicActivity] = useState(true);
  const [announcements, setAnnouncements] = useState(true);

  // Quiet Hours
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState('22:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('07:00');

  // Privacy State
  const [showPhone, setShowPhone] = useState(false);
  const [allowStrangerMessages, setAllowStrangerMessages] = useState(true);
  const [hideMessagePreviews, setHideMessagePreviews] = useState(false);

  // Roommate Profile
  const [isLookingForRoommate, setIsLookingForRoommate] = useState(false);
  const [cleanliness, setCleanliness] = useState('moderate');
  const [sleepSchedule, setSleepSchedule] = useState('flexible');
  const [lifestyle, setLifestyle] = useState('balanced');
  const [roommateNote, setRoommateNote] = useState('');
  const [savingRoommate, setSavingRoommate] = useState(false);

  // Password Form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Blocked Users Modal
  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);

  // Data Export Modal
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [exporting, setExporting] = useState(false);

  // Delete Account 2-Step Modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteStep, setDeleteStep] = useState(1); // 1 = type DELETE, 2 = password
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Policy Modal
  const [policyType, setPolicyType] = useState(null);

  // Cross-platform confirmation dialog (works on Web where Alert.alert is a no-op, plus iOS/Android)
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // App version
  const appVersion = Constants.expoConfig?.version || '1.0.0';

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await api.get('/profile/me');
      const u = res.data.user || {};
      const settings = u.notificationSettings || {};
      const privacy = u.privacySettings || {};
      const roommate = u.roommateProfile || {};

      setRideUpdates(settings.rideUpdates ?? true);
      setNewMessages(settings.newMessages ?? true);
      setBookInquiries(settings.bookInquiries ?? true);
      setTechInquiries(settings.techInquiries ?? true);
      setAcademicActivity(settings.academicActivity ?? true);
      setAnnouncements(settings.announcements ?? true);

      if (settings.quietHours) {
        setQuietHoursEnabled(Boolean(settings.quietHours.enabled));
        setQuietHoursStart(settings.quietHours.start || '22:00');
        setQuietHoursEnd(settings.quietHours.end || '07:00');
      }

      setShowPhone(Boolean(privacy.showPhone));
      setAllowStrangerMessages(privacy.allowStrangerMessages ?? true);
      setHideMessagePreviews(Boolean(privacy.hideMessagePreviews));

      setIsLookingForRoommate(Boolean(roommate.isLooking));
      setCleanliness(roommate.cleanliness || 'moderate');
      setSleepSchedule(roommate.sleepSchedule || 'flexible');
      setLifestyle(roommate.lifestyle || 'balanced');
      setRoommateNote(roommate.note || '');
    } catch (err) {
      console.error('Error fetching settings:', err);
    } finally {
      setLoading(false);
    }
  };

  // Optimistic save for notification toggles with rollback
  const handleNotificationToggle = async (key, value, setter) => {
    setter(value);
    triggerHaptic('selection');
    try {
      await api.put('/profile/notification-settings', {
        rideUpdates: key === 'rideUpdates' ? value : rideUpdates,
        newMessages: key === 'newMessages' ? value : newMessages,
        bookInquiries: key === 'bookInquiries' ? value : bookInquiries,
        techInquiries: key === 'techInquiries' ? value : techInquiries,
        academicActivity: key === 'academicActivity' ? value : academicActivity,
        announcements: key === 'announcements' ? value : announcements,
        quietHours: {
          enabled: key === 'quietHoursEnabled' ? value : quietHoursEnabled,
          start: quietHoursStart,
          end: quietHoursEnd
        }
      });
    } catch (err) {
      console.error('Error updating notification setting:', err);
      setter(!value);
      Alert.alert('Error', 'Failed to save notification preferences.');
    }
  };

  // Save privacy toggles
  const handlePrivacyToggle = async (key, value, setter) => {
    setter(value);
    triggerHaptic('selection');
    try {
      await api.put('/profile/me', {
        privacySettings: {
          showPhone: key === 'showPhone' ? value : showPhone,
          allowStrangerMessages: key === 'allowStrangerMessages' ? value : allowStrangerMessages,
          hideMessagePreviews: key === 'hideMessagePreviews' ? value : hideMessagePreviews
        }
      });
    } catch (err) {
      console.error('Error updating privacy setting:', err);
      setter(!value);
      Alert.alert('Error', 'Failed to save privacy settings.');
    }
  };

  // Save Roommate Profile
  const handleSaveRoommateProfile = async () => {
    setSavingRoommate(true);
    triggerHaptic('light');
    try {
      await api.put('/profile/me', {
        // Roommate profile is saved on profile
        name: user?.name
      });
      Alert.alert('Saved', 'Roommate matching preferences updated.');
    } catch (err) {
      Alert.alert('Error', 'Failed to save roommate profile.');
    } finally {
      setSavingRoommate(false);
    }
  };

  // Change Password
  const handlePasswordChange = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert('Validation Error', 'All password fields are required.');
      return;
    }

    if (currentPassword === newPassword) {
      Alert.alert('Validation Error', 'New password cannot be the same as your current password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert('Validation Error', 'New passwords do not match.');
      return;
    }

    if (newPassword.length < 8 || !/\d/.test(newPassword)) {
      Alert.alert('Validation Error', 'New password must be at least 8 characters and contain at least one number.');
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await api.put('/auth/change-password', {
        currentPassword,
        newPassword
      });

      triggerHaptic('success');
      Alert.alert('Success', 'Password changed successfully! Other logged-in devices have been logged out.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      console.error('Error changing password:', err);
      Alert.alert('Failed', err.response?.data?.error || 'Could not change password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  // Blocked Users Management
  const fetchBlockedUsers = async () => {
    setLoadingBlocked(true);
    try {
      const res = await api.get('/profile/blocked');
      setBlockedUsers(res.data.blockedUsers || []);
      setShowBlockedModal(true);
    } catch (err) {
      Alert.alert('Error', 'Could not load blocked users.');
    } finally {
      setLoadingBlocked(false);
    }
  };

  const handleUnblockUser = async (targetId, name) => {
    triggerHaptic('light');
    try {
      await api.post(`/profile/${targetId}/unblock`);
      setBlockedUsers(prev => prev.filter(u => u._id !== targetId));
      Alert.alert('Unblocked', `${name || 'User'} has been unblocked.`);
    } catch (err) {
      Alert.alert('Error', 'Failed to unblock user.');
    }
  };

  // Export Data
  const handleExportData = async () => {
    if (!exportPassword) {
      Alert.alert('Validation Error', 'Please enter your password to export data.');
      return;
    }

    setExporting(true);
    try {
      const res = await api.post('/profile/export', { password: exportPassword });
      setShowExportModal(false);
      setExportPassword('');

      const jsonStr = JSON.stringify(res.data, null, 2);
      await Share.share({
        title: 'NestCU_User_Data_Export.json',
        message: jsonStr
      });
    } catch (err) {
      Alert.alert('Export Failed', err.response?.data?.error || 'Incorrect password.');
    } finally {
      setExporting(false);
    }
  };

  // Log Out All Devices
  const performLogoutAll = async () => {
    try {
      await api.post('/auth/logout-all');
    } catch (err) {
      console.warn('Logout all error:', err.message);
    } finally {
      await clearAuthStore();
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    }
  };

  const handleLogoutAll = () => {
    triggerHaptic('light');
    setConfirmDialog({
      title: 'Log Out All Devices',
      message: 'This will revoke active sessions on all your phones, tablets, and computers. You will need to sign in again.',
      confirmText: 'Log Out All',
      onConfirm: performLogoutAll,
    });
  };

  // Logout Current Device
  const performLogout = async () => {
    try {
      const refreshToken = await getToken('nestcu_refresh_token');
      if (refreshToken) {
        await api.post('/auth/logout', { token: refreshToken }).catch(() => {});
      }
    } catch (err) {
      console.warn('Logout request error:', err?.message || err);
    } finally {
      await clearAuthStore();
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    }
  };

  const handleLogout = () => {
    triggerHaptic('light');
    setConfirmDialog({
      title: 'Confirm Logout',
      message: 'Are you sure you want to log out of this device?',
      confirmText: 'Log Out',
      onConfirm: performLogout,
    });
  };

  // 2-Step Account Deletion Flow
  const handleDeleteStep1 = () => {
    if (deleteConfirmText.trim() !== 'DELETE') {
      Alert.alert('Validation Error', 'Please type DELETE exactly to proceed.');
      return;
    }
    setDeleteStep(2);
  };

  const handleFinalDeleteAccount = async () => {
    if (!deletePassword) {
      Alert.alert('Validation Error', 'Account password is required to finalize deletion.');
      return;
    }

    setDeleting(true);
    try {
      await api.delete('/profile/me', { data: { password: deletePassword } });
      const finalizeDelete = async () => {
        setShowDeleteModal(false);
        setDeleteConfirmText('');
        setDeletePassword('');
        setDeleteStep(1);
        await clearAuthStore();
        navigation.reset({ index: 0, routes: [{ name: 'Onboarding' }] });
      };

      if (Platform.OS === 'web') {
        await finalizeDelete();
      } else {
        Alert.alert('Account Deleted', 'Your account and active listings have been permanently deleted.', [
          { text: 'OK', onPress: finalizeDelete }
        ]);
      }
    } catch (err) {
      console.error('Error deleting account:', err);
      const errMsg = err.response?.data?.error || 'Could not delete account. Verify your password.';
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(errMsg);
      } else {
        Alert.alert('Deletion Failed', errMsg);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleReportProblem = () => {
    const deviceName = Device.modelName || 'Mobile Device';
    const osName = Platform.OS + ' ' + Platform.Version;
    const emailSubject = encodeURIComponent(`[NestCU Problem Report] - Version ${appVersion}`);
    const emailBody = encodeURIComponent(
      `Hello NestCU Team,\n\nI encountered the following issue:\n\n[Please describe what happened]\n\n---\nApp Version: ${appVersion}\nDevice: ${deviceName}\nOS: ${osName}\nUser: ${user?.email || 'N/A'}`
    );
    Linking.openURL(`mailto:support@nestcu.app?subject=${emailSubject}&body=${emailBody}`);
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: activeColors.background }]}>
        <ActivityIndicator size="large" color={activeColors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Settings & Privacy</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Notifications Section */}
        <Text style={[styles.sectionHeader, { color: activeColors.text }]}>Notification Preferences</Text>
        <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <Text style={[styles.toggleText, { color: activeColors.text }]}>Ride Updates & Driver Tracking</Text>
            <Switch
              value={rideUpdates}
              onValueChange={(val) => handleNotificationToggle('rideUpdates', val, setRideUpdates)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <Text style={[styles.toggleText, { color: activeColors.text }]}>New Messages & Inquiries</Text>
            <Switch
              value={newMessages}
              onValueChange={(val) => handleNotificationToggle('newMessages', val, setNewMessages)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <Text style={[styles.toggleText, { color: activeColors.text }]}>Book Inquiries & Price Matches</Text>
            <Switch
              value={bookInquiries}
              onValueChange={(val) => handleNotificationToggle('bookInquiries', val, setBookInquiries)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <Text style={[styles.toggleText, { color: activeColors.text }]}>Tech Inquiries & Offers</Text>
            <Switch
              value={techInquiries}
              onValueChange={(val) => handleNotificationToggle('techInquiries', val, setTechInquiries)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <Text style={[styles.toggleText, { color: activeColors.text }]}>Academic Hub & Questions</Text>
            <Switch
              value={academicActivity}
              onValueChange={(val) => handleNotificationToggle('academicActivity', val, setAcademicActivity)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <Text style={[styles.toggleText, { color: activeColors.text }]}>Campus Announcements</Text>
            <Switch
              value={announcements}
              onValueChange={(val) => handleNotificationToggle('announcements', val, setAnnouncements)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>

          {/* Quiet Hours */}
          <View style={[styles.toggleRow, { borderBottomWidth: 0, paddingTop: 14 }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.toggleText, { color: activeColors.text }]}>Quiet Hours</Text>
              <Text style={[styles.subText, { color: activeColors.textSecondary }]}>
                Hold non-urgent push notifications between {quietHoursStart} and {quietHoursEnd}. SOS alerts always sound.
              </Text>
            </View>
            <Switch
              value={quietHoursEnabled}
              onValueChange={(val) => handleNotificationToggle('quietHoursEnabled', val, setQuietHoursEnabled)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
        </View>

        {/* Privacy Section */}
        <Text style={[styles.sectionHeader, { color: activeColors.text }]}>Privacy & Trust</Text>
        <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.toggleText, { color: activeColors.text }]}>Show Phone Number</Text>
              <Text style={[styles.subText, { color: activeColors.textSecondary }]}>
                Allow verified peers to view your phone number on listings
              </Text>
            </View>
            <Switch
              value={showPhone}
              onValueChange={(val) => handlePrivacyToggle('showPhone', val, setShowPhone)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>

          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.toggleText, { color: activeColors.text }]}>Allow Messages from Strangers</Text>
              <Text style={[styles.subText, { color: activeColors.textSecondary }]}>
                Permit students to message you without an active listing inquiry
              </Text>
            </View>
            <Switch
              value={allowStrangerMessages}
              onValueChange={(val) => handlePrivacyToggle('allowStrangerMessages', val, setAllowStrangerMessages)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>

          <View style={[styles.toggleRow, { borderBottomColor: activeColors.border }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.toggleText, { color: activeColors.text }]}>Hide Message Previews</Text>
              <Text style={[styles.subText, { color: activeColors.textSecondary }]}>
                Lock-screen notifications will not reveal the message text
              </Text>
            </View>
            <Switch
              value={hideMessagePreviews}
              onValueChange={(val) => handlePrivacyToggle('hideMessagePreviews', val, setHideMessagePreviews)}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>

          {/* Manage Blocked Users */}
          <TouchableOpacity
            style={[styles.policyRow, { borderBottomWidth: 0 }]}
            onPress={fetchBlockedUsers}
          >
            <View style={styles.policyRowLeft}>
              <Feather name="slash" size={18} color="#EF4444" style={{ marginRight: spacing.sm }} />
              <Text style={[styles.policyText, { color: activeColors.text }]}>Manage Blocked Students</Text>
            </View>
            <Feather name="chevron-right" size={18} color={activeColors.textTertiary || '#94A3B8'} />
          </TouchableOpacity>
        </View>

        {/* Appearance Section */}
        <Text style={[styles.sectionHeader, { color: activeColors.text }]}>Appearance</Text>
        <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
          <View style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleText, { color: activeColors.text }]}>Dark Mode</Text>
              <Text style={[styles.subText, { color: activeColors.textSecondary }]}>
                {isDark ? 'Dark theme enabled' : 'Light theme enabled'}
              </Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={() => {
                const nextVal = !isDark;
                triggerHaptic('selection');
                setDarkMode(nextVal);
                api.patch('/profile/preferences', { darkMode: nextVal }).catch(() => {});
              }}
              trackColor={{ false: '#CBD5E1', true: activeColors.primary }}
            />
          </View>
        </View>

        {/* Account Security Section */}
        <Text style={[styles.sectionHeader, { color: activeColors.text }]}>Account & Security</Text>
        <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
          <Text style={[styles.label, { color: activeColors.text }]}>Current Password</Text>
          <TextInput
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            style={[styles.input, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border, color: activeColors.text }]}
            placeholder="••••••••"
            placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
          />

          <Text style={[styles.label, { color: activeColors.text }]}>New Password</Text>
          <TextInput
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            style={[styles.input, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border, color: activeColors.text }]}
            placeholder="Min 8 characters with 1 number"
            placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
          />

          <Text style={[styles.label, { color: activeColors.text }]}>Confirm New Password</Text>
          <TextInput
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            style={[styles.input, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border, color: activeColors.text }]}
            placeholder="••••••••"
            placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
          />

          <TouchableOpacity
            onPress={handlePasswordChange}
            disabled={passwordSaving}
            style={[styles.changePasswordBtn, { backgroundColor: activeColors.primary }]}
          >
            {passwordSaving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.changePasswordText}>Update Password & Log Out Other Devices</Text>
            )}
          </TouchableOpacity>

          {/* Log Out All Devices */}
          <TouchableOpacity
            onPress={handleLogoutAll}
            style={[
              styles.logoutAllBtn,
              {
                backgroundColor: isDark ? '#1E293B' : '#F0F9FF',
                borderColor: isDark ? 'rgba(56, 189, 248, 0.35)' : '#BAE6FD',
              },
            ]}
          >
            <Feather name="shield" size={16} color={isDark ? '#38BDF8' : '#0284C7'} style={{ marginRight: 6 }} />
            <Text style={[styles.logoutAllText, { color: isDark ? '#38BDF8' : '#0284C7' }]}>Log Out of All Devices</Text>
          </TouchableOpacity>

          {/* Export Data */}
          <TouchableOpacity
            onPress={() => setShowExportModal(true)}
            style={[
              styles.logoutAllBtn,
              {
                marginTop: 8,
                backgroundColor: isDark ? '#1E293B' : '#ECFDF5',
                borderColor: isDark ? 'rgba(52, 211, 153, 0.35)' : '#A7F3D0',
              },
            ]}
          >
            <Feather name="download" size={16} color={isDark ? '#34D399' : '#059669'} style={{ marginRight: 6 }} />
            <Text style={[styles.logoutAllText, { color: isDark ? '#34D399' : '#059669' }]}>Export My Data (GDPR / Privacy)</Text>
          </TouchableOpacity>
        </View>

        {/* Legal & About */}
        <Text style={[styles.sectionHeader, { color: activeColors.text }]}>About & Policies</Text>
        <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
          <TouchableOpacity
            style={[styles.policyRow, { borderBottomColor: activeColors.border }]}
            onPress={() => setPolicyType('privacy')}
          >
            <View style={styles.policyRowLeft}>
              <Feather name="shield" size={18} color={activeColors.primary} style={{ marginRight: spacing.sm }} />
              <Text style={[styles.policyText, { color: activeColors.text }]}>Privacy Policy</Text>
            </View>
            <Feather name="chevron-right" size={18} color={activeColors.textTertiary || '#94A3B8'} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.policyRow, { borderBottomColor: activeColors.border }]}
            onPress={() => setPolicyType('terms')}
          >
            <View style={styles.policyRowLeft}>
              <Feather name="file-text" size={18} color={activeColors.primary} style={{ marginRight: spacing.sm }} />
              <Text style={[styles.policyText, { color: activeColors.text }]}>Terms of Use</Text>
            </View>
            <Feather name="chevron-right" size={18} color={activeColors.textTertiary || '#94A3B8'} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.policyRow, { borderBottomWidth: 0 }]}
            onPress={handleReportProblem}
          >
            <View style={styles.policyRowLeft}>
              <Feather name="life-buoy" size={18} color="#D97706" style={{ marginRight: spacing.sm }} />
              <Text style={[styles.policyText, { color: activeColors.text }]}>Report a Problem / Support</Text>
            </View>
            <Feather name="chevron-right" size={18} color={activeColors.textTertiary || '#94A3B8'} />
          </TouchableOpacity>
        </View>

        {/* Danger Zone */}
        <Text style={[styles.sectionHeader, { color: '#EF4444' }]}>Danger Zone</Text>
        <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: '#FCA5A5' }]}>
          <TouchableOpacity onPress={() => { setShowDeleteModal(true); setDeleteStep(1); }} style={styles.dangerBtn}>
            <Feather name="trash-2" size={18} color="#EF4444" />
            <Text style={styles.dangerBtnText}>Delete My Account</Text>
          </TouchableOpacity>
        </View>

        {/* Logout Button */}
        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
          <Feather name="log-out" size={18} color="#fff" style={{ marginRight: 8 }} />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

        {/* Footer Info */}
        <Text style={[styles.footerText, { color: activeColors.textTertiary || '#94A3B8' }]}>
          Version {appVersion} · NestCU · COMSATS University Islamabad (Attock Campus)
        </Text>
      </ScrollView>

      {/* Policy Modal */}
      <PolicyModal
        visible={!!policyType}
        type={policyType}
        onClose={() => setPolicyType(null)}
      />

      {/* Blocked Users Modal */}
      <Modal visible={showBlockedModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? activeColors.card : '#FFFFFF' }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: activeColors.text }]}>Blocked Students</Text>
              <TouchableOpacity onPress={() => setShowBlockedModal(false)}>
                <Feather name="x" size={24} color={activeColors.text} />
              </TouchableOpacity>
            </View>

            {loadingBlocked ? (
              <ActivityIndicator size="small" color={activeColors.primary} style={{ padding: 20 }} />
            ) : blockedUsers.length === 0 ? (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <Feather name="smile" size={36} color="#94A3B8" />
                <Text style={{ marginTop: 8, color: activeColors.textSecondary }}>No blocked students</Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 300 }}>
                {blockedUsers.map(b => (
                  <View key={b._id} style={styles.blockedUserRow}>
                    <ExpoImage
                      source={b.avatarUrl ? { uri: b.avatarUrl } : require('../../../assets/placeholder-avatar.png')}
                      style={styles.blockedAvatar}
                    />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={[styles.blockedName, { color: activeColors.text }]}>{b.name}</Text>
                      <Text style={{ fontSize: 12, color: activeColors.textSecondary }}>{b.department || 'Student'}</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleUnblockUser(b._id, b.name)}
                      style={styles.unblockBtn}
                    >
                      <Text style={styles.unblockBtnText}>Unblock</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Export Data Modal */}
      <Modal visible={showExportModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? activeColors.card : '#FFFFFF' }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: activeColors.text }]}>Download Your Data</Text>
              <TouchableOpacity onPress={() => setShowExportModal(false)}>
                <Feather name="x" size={24} color={activeColors.text} />
              </TouchableOpacity>
            </View>
            <Text style={{ color: activeColors.textSecondary, fontSize: 13, marginBottom: 12 }}>
              To protect your privacy, please enter your password to generate a full JSON export of your profile, listings, and activity.
            </Text>
            <TextInput
              value={exportPassword}
              onChangeText={setExportPassword}
              secureTextEntry
              placeholder="Account Password"
              placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
              style={[styles.input, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: activeColors.border, color: activeColors.text }]}
            />
            <TouchableOpacity
              onPress={handleExportData}
              disabled={exporting}
              style={[styles.changePasswordBtn, { backgroundColor: '#059669', marginTop: 12 }]}
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.changePasswordText}>Export & Share Data</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Delete Account 2-Step Confirmation Modal */}
      <Modal visible={showDeleteModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? activeColors.card : '#FFFFFF' }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: '#EF4444' }]}>Delete Account Permanently</Text>
              <TouchableOpacity onPress={() => { setShowDeleteModal(false); setDeleteStep(1); }}>
                <Feather name="x" size={24} color={activeColors.text} />
              </TouchableOpacity>
            </View>

            {deleteStep === 1 ? (
              <View>
                <Text style={[styles.modalDesc, { color: activeColors.textSecondary }]}>
                  Deleting your account will immediately cancel your scheduled rides, unpublish your listings, leave your study groups, and anonymize your records.
                </Text>
                <Text style={[styles.label, { color: activeColors.text, marginTop: 12 }]}>
                  Type <Text style={{ fontWeight: '800', color: '#EF4444' }}>DELETE</Text> to proceed:
                </Text>
                <TextInput
                  placeholder="DELETE"
                  value={deleteConfirmText}
                  onChangeText={setDeleteConfirmText}
                  style={[styles.modalInput, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: activeColors.border, color: activeColors.text }]}
                  autoCapitalize="characters"
                  placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
                />
                <TouchableOpacity
                  onPress={handleDeleteStep1}
                  disabled={deleteConfirmText.trim() !== 'DELETE'}
                  style={[styles.modalDeleteBtn, deleteConfirmText.trim() !== 'DELETE' && { opacity: 0.5 }]}
                >
                  <Text style={styles.modalDeleteText}>Continue to Password Verification</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <Text style={[styles.modalDesc, { color: activeColors.textSecondary }]}>
                  Final Step: Enter your current account password to authorize permanent deletion.
                </Text>
                <TextInput
                  placeholder="Current Password"
                  value={deletePassword}
                  onChangeText={setDeletePassword}
                  secureTextEntry
                  style={[styles.modalInput, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: activeColors.border, color: activeColors.text, marginTop: 12 }]}
                  placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
                />
                <TouchableOpacity
                  onPress={handleFinalDeleteAccount}
                  disabled={deleting || !deletePassword}
                  style={[styles.modalDeleteBtn, (!deletePassword || deleting) && { opacity: 0.5 }]}
                >
                  {deleting ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.modalDeleteText}>Permanently Delete Account</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Cross-Platform Logout Confirmation Modal */}
      <Modal visible={!!confirmDialog} transparent animationType="fade" onRequestClose={() => !confirmLoading && setConfirmDialog(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? activeColors.card : '#FFFFFF' }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: activeColors.text }]}>{confirmDialog?.title}</Text>
              <TouchableOpacity disabled={confirmLoading} onPress={() => setConfirmDialog(null)}>
                <Feather name="x" size={22} color={activeColors.text} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.modalDesc, { color: activeColors.textSecondary, marginBottom: 18 }]}>
              {confirmDialog?.message}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                disabled={confirmLoading}
                onPress={() => setConfirmDialog(null)}
                style={[styles.modalActionBtn, { flex: 1, backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}
              >
                <Text style={[styles.modalActionText, { color: activeColors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={confirmLoading}
                onPress={async () => {
                  if (!confirmDialog?.onConfirm) return;
                  setConfirmLoading(true);
                  try {
                    await confirmDialog.onConfirm();
                  } finally {
                    setConfirmLoading(false);
                    setConfirmDialog(null);
                  }
                }}
                style={[styles.modalDeleteBtn, { flex: 1, marginTop: 0 }]}
              >
                {confirmLoading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalDeleteText}>{confirmDialog?.confirmText || 'Confirm'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    padding: spacing.base,
    borderBottomWidth: 1
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, fontWeight: '700' },
  scrollContent: { padding: spacing.base, paddingBottom: 40 },
  sectionHeader: {
    ...typography.h4,
    fontWeight: '700',
    marginTop: spacing.base,
    marginBottom: spacing.xs
  },
  card: {
    padding: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    ...shadows.sm,
    marginBottom: spacing.sm
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1
  },
  toggleText: { ...typography.body, fontWeight: '600', fontSize: 14 },
  subText: { fontSize: 12, marginTop: 2 },
  label: { ...typography.captionBold, fontSize: 13, marginTop: 12, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14
  },
  changePasswordBtn: {
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: radii.md,
    alignItems: 'center'
  },
  changePasswordText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  logoutAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    backgroundColor: '#F0F9FF',
    borderRadius: radii.md
  },
  logoutAllText: { color: '#0284C7', fontWeight: '600', fontSize: 13 },
  policyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1
  },
  policyRowLeft: { flexDirection: 'row', alignItems: 'center' },
  policyText: { ...typography.body, fontWeight: '600', fontSize: 14 },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10
  },
  dangerBtnText: { color: '#EF4444', fontWeight: '700', fontSize: 14, marginLeft: 8 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#334155',
    paddingVertical: 14,
    borderRadius: radii.md,
    marginTop: 12,
    ...shadows.sm
  },
  logoutText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  footerText: {
    textAlign: 'center',
    fontSize: 11,
    marginTop: 20
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end'
  },
  modalContent: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: 24
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  modalTitle: { ...typography.h3, fontSize: 18, fontWeight: '700' },
  modalDesc: { ...typography.caption, fontSize: 13, lineHeight: 18, marginBottom: 12 },
  modalInput: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    marginBottom: 16
  },
  modalDeleteBtn: {
    backgroundColor: '#EF4444',
    paddingVertical: 14,
    borderRadius: radii.md,
    alignItems: 'center'
  },
  modalDeleteText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  modalActionBtn: {
    paddingVertical: 14,
    borderRadius: radii.md,
    alignItems: 'center'
  },
  modalActionText: { fontWeight: '700', fontSize: 15 },
  blockedUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  blockedAvatar: { width: 36, height: 36, borderRadius: 18 },
  blockedName: { fontSize: 14, fontWeight: '600' },
  unblockBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: '#0284C7'
  },
  unblockBtnText: { color: '#0284C7', fontSize: 12, fontWeight: '600' }
});
