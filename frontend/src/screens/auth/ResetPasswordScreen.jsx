import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  TouchableOpacity
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import AnimatedInput from '../../components/animated/AnimatedInput';
import AnimatedButton from '../../components/animated/AnimatedButton';
import SuccessLottie from '../../components/animated/SuccessLottie';
import Toast from '../../components/animated/Toast';
import api from '../../utils/api';
import Svg, { Path, Circle } from 'react-native-svg';

export default function ResetPasswordScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();
  const { email = '', otp = '', resetToken = '' } = route.params || {};
  const toastRef = useRef(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [newPasswordError, setNewPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);

  const getPasswordStrength = (pass) => {
    if (!pass) return { label: '', color: 'transparent', width: '0%', level: 0 };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[^a-zA-Z0-9]/.test(pass)) score += 1;

    if (score === 1) return { label: 'Weak', color: colors.danger, width: '33%', level: 1 };
    if (score === 2) return { label: 'Medium', color: colors.warning, width: '66%', level: 2 };
    return { label: 'Strong', color: colors.accent, width: '100%', level: 3 };
  };

  const strength = getPasswordStrength(newPassword);

  const validateNewPassword = () => {
    if (!newPassword) {
      setNewPasswordError('Password is required');
      return false;
    }
    if (newPassword.length < 8) {
      setNewPasswordError('Password must be at least 8 characters');
      return false;
    }
    if (!/\d/.test(newPassword)) {
      setNewPasswordError('Password must contain at least 1 number');
      return false;
    }
    if (!/[^a-zA-Z0-9]/.test(newPassword)) {
      setNewPasswordError('Password must contain 1 special character');
      return false;
    }
    setNewPasswordError('');
    return true;
  };

  const validateConfirmPassword = () => {
    if (!confirmPassword) {
      setConfirmPasswordError('Please confirm your password');
      return false;
    }
    if (confirmPassword !== newPassword) {
      setConfirmPasswordError('Passwords do not match');
      return false;
    }
    setConfirmPasswordError('');
    return true;
  };

  const isFormValid = () => {
    return (
      newPassword.length >= 8 &&
      /\d/.test(newPassword) &&
      /[^a-zA-Z0-9]/.test(newPassword) &&
      confirmPassword === newPassword
    );
  };

  const handleSubmit = async () => {
    if (!isFormValid()) return;
    setLoading(true);

    try {
      await api.post('/auth/reset-password', {
        email: typeof email === 'string' ? email.trim().toLowerCase() : '',
        otp,
        resetToken,
        newPassword: newPassword.trim()
      });

      setLoading(false);
      setShowSuccessAnim(true);

      // Play success animation, show toast, and route cleanly to Login
      setTimeout(() => {
        toastRef.current?.show('Password reset successfully!', 'success');
        setTimeout(() => {
          navigation.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          });
        }, 1200);
      }, 900);
    } catch (error) {
      setLoading(false);
      const errorMsg =
        error.response?.data?.message ||
        error.response?.data?.error ||
        'Failed to reset password';

      toastRef.current?.show(errorMsg, 'error');
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.safeArea}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContainer,
            { paddingBottom: Math.max(insets.bottom + 24, 36) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View entering={FadeInDown.springify()} style={styles.formContainer}>
            {/* Progress indicator (3 pills, pill 3 active) */}
            <View style={styles.progressContainer}>
              <View style={[styles.progressPill, styles.progressPillInactive]} />
              <View style={[styles.progressPill, styles.progressPillInactive]} />
              <View style={[styles.progressPill, styles.progressPillActive]} />
            </View>

            {/* Logo */}
            <View style={styles.logoContainer}>
              <Svg width={40} height={40} viewBox="0 0 100 100" fill="none">
                <Path 
                  d="M15 45 C 15 20, 85 20, 85 45 C 85 75, 55 90, 50 90 C 45 90, 15 75, 15 45 Z" 
                  stroke={colors.primary} 
                  strokeWidth="8" 
                  strokeLinejoin="round"
                />
                <Circle cx="38" cy="50" r="8" fill={colors.primary} />
                <Circle cx="50" cy="45" r="9" fill={colors.primary} />
                <Circle cx="62" cy="52" r="8" fill={colors.primary} />
                <Path d="M25 72 L75 72" stroke={colors.primary} strokeWidth="5" strokeLinecap="round" />
              </Svg>
            </View>

            <Text style={styles.heading}>Reset Password</Text>
            <Text style={styles.subtext}>
              Set a strong, secure new password for your account.
            </Text>

            {/* New Password Field */}
            <View>
              <AnimatedInput
                label="New Password"
                value={newPassword}
                onChangeText={setNewPassword}
                onBlur={validateNewPassword}
                secureTextEntry={!showNewPassword}
                placeholder="8+ chars, number, special char"
                error={newPasswordError}
              />
              <TouchableOpacity 
                style={styles.eyeToggle} 
                onPress={() => setShowNewPassword(!showNewPassword)}
              >
                <Feather name={showNewPassword ? "eye-off" : "eye"} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
              
              {/* Strength bar */}
              {newPassword.length > 0 && (
                <View style={styles.strengthContainer}>
                  <View style={styles.strengthBarOuter}>
                    <View style={[styles.strengthBarInner, { width: strength.width, backgroundColor: strength.color }]} />
                  </View>
                  <Text style={[styles.strengthText, { color: strength.color }]}>{strength.label}</Text>
                </View>
              )}
            </View>

            {/* Confirm Password Field */}
            <View style={{ position: 'relative' }}>
              <AnimatedInput
                label="Confirm Password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                onBlur={validateConfirmPassword}
                secureTextEntry={!showConfirmPassword}
                placeholder="Confirm new password"
                error={confirmPasswordError}
              />
              <TouchableOpacity 
                style={styles.eyeToggle} 
                onPress={() => setShowConfirmPassword(!showConfirmPassword)}
              >
                <Feather name={showConfirmPassword ? "eye-off" : "eye"} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Submit Button */}
            <AnimatedButton
              title="Reset Password"
              onPress={handleSubmit}
              loading={loading}
              disabled={!isFormValid()}
              style={[styles.submitBtn, !isFormValid() && { opacity: 0.5 }]}
            />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Success Lottie animation popup */}
      {showSuccessAnim && (
        <View style={styles.successOverlay}>
          <SuccessLottie 
            visible={showSuccessAnim} 
            onAnimationFinish={() => {}} 
          />
        </View>
      )}

      {/* Toast notifications */}
      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.base,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    justifyContent: 'center',
  },
  formContainer: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.xl,
    ...shadows.card,
  },
  progressContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  progressPill: {
    height: 6,
    borderRadius: radii.full,
  },
  progressPillActive: {
    width: 24,
    backgroundColor: colors.primary,
  },
  progressPillInactive: {
    width: 12,
    backgroundColor: colors.border,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: spacing.base,
  },
  heading: {
    ...typography.h2,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  subtext: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  eyeToggle: {
    position: 'absolute',
    right: spacing.base,
    top: 18,
    zIndex: 2,
  },
  strengthContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: -spacing.xs,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  strengthBarOuter: {
    flex: 1,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: radii.full,
    marginRight: spacing.sm,
  },
  strengthBarInner: {
    height: '100%',
    borderRadius: radii.full,
  },
  strengthText: {
    ...typography.bodySmall,
    fontWeight: '700',
    minWidth: 50,
    textAlign: 'right',
  },
  submitBtn: {
    width: '100%',
    marginTop: spacing.sm,
  },
  successOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
});
