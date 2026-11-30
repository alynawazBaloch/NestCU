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
import Toast from '../../components/animated/Toast';
import api from '../../utils/api';
import Svg, { Path, Circle } from 'react-native-svg';

const generalEmailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const campusEmailRegex = /^(fa|sp)\d{2}-[a-z]{2,5}-\d{3}@cuiatk\.edu\.pk$/i;

export default function ForgotPasswordScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const toastRef = useRef(null);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [loading, setLoading] = useState(false);

  const validateEmail = () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setEmailError('Email is required');
      return false;
    } else if (!generalEmailRegex.test(cleanEmail)) {
      setEmailError('Invalid email format');
      return false;
    } else if (!campusEmailRegex.test(cleanEmail)) {
      setEmailError('Only @cuiatk.edu.pk campus emails are allowed');
      return false;
    }
    setEmailError('');
    return true;
  };

  const handleSubmit = async () => {
    if (!validateEmail()) return;
    const cleanEmail = email.trim().toLowerCase();
    setLoading(true);

    try {
      await api.post('/auth/forgot-password', { email: cleanEmail });
      setLoading(false);
      
      toastRef.current.show('Password reset code sent.', 'success');
      setTimeout(() => {
        navigation.navigate('OTPVerification', { 
          purpose: 'password_reset', 
          email: cleanEmail
        });
      }, 1000);
    } catch (error) {
      setLoading(false);
      const status = error.response ? error.response.status : 500;

      // No email enumeration: even if 404 is returned, show success and navigate
      if (status === 404) {
        toastRef.current.show('Password reset code sent.', 'success');
        setTimeout(() => {
          navigation.navigate('OTPVerification', { purpose: 'password_reset', email: cleanEmail });
        }, 1000);
      } else {
        const errorMsg = error.response?.data?.message || error.response?.data?.error || 'Something went wrong. Please try again.';
        toastRef.current.show(errorMsg, 'error');
      }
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
            {/* Progress indicator (3 pills, pill 1 active) */}
            <View style={styles.progressContainer}>
              <View style={[styles.progressPill, styles.progressPillActive]} />
              <View style={[styles.progressPill, styles.progressPillInactive]} />
              <View style={[styles.progressPill, styles.progressPillInactive]} />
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

            <Text style={styles.heading}>Forgot Password?</Text>
            <Text style={styles.subtext}>
              Enter your registered university email to receive a password reset code.
            </Text>

            {/* Email Field */}
            <AnimatedInput
              label="University Email"
              value={email}
              onChangeText={setEmail}
              onBlur={validateEmail}
              placeholder="faXX-XXX-XXX@cuiatk.edu.pk"
              keyboardType="email-address"
              autoCapitalize="none"
              error={emailError}
            />

            {/* Submit Button */}
            <AnimatedButton
              title="Send Reset Code"
              onPress={handleSubmit}
              loading={loading}
              style={styles.submitBtn}
            />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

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
  submitBtn: {
    width: '100%',
    marginTop: spacing.sm,
  },
});
