import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  TouchableWithoutFeedback,
  Linking,
  Platform
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii } from '../../theme';
import AnimatedButton from '../../components/animated/AnimatedButton';
import ShakeWrapper from '../../components/animated/ShakeWrapper';
import SuccessLottie from '../../components/animated/SuccessLottie';
import Toast from '../../components/animated/Toast';
import { useAuthStore } from '../../store/authStore';
import api from '../../utils/api';
import Svg, { Path, Circle } from 'react-native-svg';

export default function OTPVerificationScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();
  const { purpose = 'registration' } = route.params || {};
  const { pendingEmail, setAuth } = useAuthStore();
  const email = pendingEmail || route.params?.email || '';

  const toastRef = useRef(null);
  const shakeWrapperRef = useRef(null);
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 60-second countdown timer state computed from timestamp so backgrounding doesn't freeze timer
  const expiryTimestamp = useRef(Date.now() + 60 * 1000);
  const [countdown, setCountdown] = useState(60);
  const [canResend, setCanResend] = useState(false);

  // Refs for 6 text inputs
  const inputRefs = useRef([]);

  useEffect(() => {
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((expiryTimestamp.current - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining <= 0) {
        setCanResend(true);
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleOtpChange = (text, index) => {
    // Handle pasting of 6 digit code
    if (text.length > 1) {
      const pastedData = text.trim().slice(0, 6).split('');
      const newOtp = [...otp];
      for (let i = 0; i < 6; i++) {
        if (pastedData[i]) {
          newOtp[i] = pastedData[i];
        }
      }
      setOtp(newOtp);
      Keyboard.dismiss();
      return;
    }

    const newOtp = [...otp];
    newOtp[index] = text;
    setOtp(newOtp);

    // Auto-advance or dismiss keyboard on 6th digit
    if (text && index < 5) {
      inputRefs.current[index + 1].focus();
    } else if (text && index === 5) {
      Keyboard.dismiss();
    }
  };

  const handleKeyPress = (e, index) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1].focus();
      const newOtp = [...otp];
      newOtp[index - 1] = '';
      setOtp(newOtp);
    }
  };

  const getOtpString = () => otp.join('');

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `0${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleResend = async () => {
    if (!canResend) return;
    setErrorMsg('');
    try {
      const res = await api.post('/auth/resend-otp', { email, purpose });
      toastRef.current.show('A new verification code has been sent.', 'success');
      expiryTimestamp.current = Date.now() + 60 * 1000;
      setCountdown(60);
      setCanResend(false);
      setOtp(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to resend code';
      if (err.response?.status === 429) {
        const retry = err.response.data.retryAfter || 60;
        expiryTimestamp.current = Date.now() + retry * 1000;
        setCountdown(retry);
        setCanResend(false);
      }
      toastRef.current.show(msg, 'error');
    }
  };

  const handleVerify = async () => {
    Keyboard.dismiss();
    const otpCode = getOtpString();
    if (otpCode.length < 6) return;
    setLoading(true);
    setErrorMsg('');

    try {
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const response = await api.post('/auth/verify-otp', {
        email: cleanEmail,
        otp: otpCode,
        purpose
      });

      setLoading(false);

      if (purpose === 'registration') {
        const { accessToken, refreshToken, user } = response.data;
        setShowSuccessAnim(true);
        // Play success animation for 1.5s, then log in
        setTimeout(async () => {
          await setAuth(user, accessToken, refreshToken);
          navigation.replace('MainTab');
        }, 1500);
      } else {
        // password_reset - forward cleanEmail, verified otp, and signed resetToken
        navigation.navigate('ResetPassword', {
          email: cleanEmail,
          otp: otpCode,
          resetToken: response.data?.resetToken || '',
        });
      }
    } catch (err) {
      setLoading(false);
      const status = err.response ? err.response.status : 500;
      const errorText = err.response?.data?.message || err.response?.data?.error || 'Verification failed';

      // Shake effect on error
      shakeWrapperRef.current.shake();

      if (status === 410) {
        // Expired -> toast + auto-resend
        toastRef.current.show("Your code has expired. We've sent a new one.", "warning");
        setTimeout(() => {
          handleResend();
        }, 1000);
      } else {
        setErrorMsg(errorText);
        setOtp(['', '', '', '', '', '']);
        inputRefs.current[0].focus();
      }
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        {/* Back arrow */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom + 24, 36) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <View style={{ width: '100%', alignItems: 'center' }}>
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

          <Text style={styles.heading}>Verify Your Email</Text>
          <Text style={styles.subtext}>
            We sent a verification code to{'\n'}
            <Text style={{ fontWeight: '700', color: colors.text }}>{email}</Text>
          </Text>

          {/* Shake wrapper around inputs with spring pop wave */}
          <ShakeWrapper ref={shakeWrapperRef}>
            <View style={styles.otpContainer}>
              {otp.map((digit, index) => (
                <Animated.View key={index} entering={FadeInDown.delay(index * 60).springify()}>
                  <TextInput
                    ref={(ref) => (inputRefs.current[index] = ref)}
                    style={[
                      styles.otpInput,
                      digit ? styles.otpInputFilled : null,
                      errorMsg ? styles.otpInputError : null
                    ]}
                    maxLength={6} // allow paste
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="sms-otp"
                    onChangeText={(text) => handleOtpChange(text, index)}
                    onKeyPress={(e) => handleKeyPress(e, index)}
                    value={digit}
                    selectTextOnFocus
                  />
                </Animated.View>
              ))}
            </View>
          </ShakeWrapper>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          {/* Countdown */}
          <View style={styles.countdownContainer}>
            {canResend ? (
              <TouchableOpacity onPress={handleResend}>
                <Text style={styles.resendLink}>Resend Code</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.countdownText}>Resend in {formatTime(countdown)}</Text>
            )}
          </View>

          {/* Verify button */}
          <AnimatedButton
            title="Verify"
            onPress={handleVerify}
            loading={loading}
            disabled={getOtpString().length < 6}
            style={[styles.verifyBtn, getOtpString().length < 6 && { opacity: 0.5 }]}
          />

          {/* Open Email App button */}
          <TouchableOpacity 
            style={styles.openMailBtn} 
            onPress={() => {
              if (Platform.OS === 'ios') {
                Linking.openURL('message:').catch(() => Linking.openURL('mailto:'));
              } else {
                Linking.openURL('mailto:').catch(() => {});
              }
            }}
            activeOpacity={0.8}
          >
            <Feather name="mail" size={16} color={colors.primary} />
            <Text style={styles.openMailText}>Open Email App</Text>
          </TouchableOpacity>

          <Text style={styles.spamNotice}>Can't find the code? Please check your spam / junk folder.</Text>

          {/* Change email / go back */}
          <TouchableOpacity style={styles.goBackLink} onPress={() => navigation.goBack()}>
            <Text style={styles.goBackText}>Wrong email? Change email.</Text>
          </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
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
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.xxl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoContainer: {
    marginBottom: spacing.xl,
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
    marginBottom: spacing.xxl,
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: spacing.xs,
    marginBottom: spacing.base,
  },
  otpInput: {
    width: 44,
    height: 52,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    textAlign: 'center',
    ...typography.h2,
    fontWeight: '700',
    color: colors.text,
  },
  otpInputFilled: {
    borderColor: colors.borderFocus,
  },
  otpInputError: {
    borderColor: colors.danger,
    color: colors.danger,
  },
  errorText: {
    ...typography.bodySmall,
    color: colors.danger,
    fontWeight: '600',
    marginBottom: spacing.base,
  },
  countdownContainer: {
    marginVertical: spacing.base,
  },
  countdownText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  resendLink: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '700',
  },
  verifyBtn: {
    width: '100%',
    marginTop: spacing.sm,
  },
  openMailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginTop: spacing.md,
    width: '100%',
  },
  openMailText: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.primary,
  },
  spamNotice: {
    ...typography.caption,
    color: colors.textTertiary,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  goBackLink: {
    marginTop: spacing.lg,
  },
  goBackText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  successOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
});
