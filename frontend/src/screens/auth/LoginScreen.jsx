import React, { useState, useEffect, useRef } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  KeyboardAvoidingView, 
  ScrollView, 
  Platform, 
  TouchableOpacity,
  Alert 
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import AnimatedInput from '../../components/animated/AnimatedInput';
import AnimatedButton from '../../components/animated/AnimatedButton';
import ShakeWrapper from '../../components/animated/ShakeWrapper';
import Toast from '../../components/animated/Toast';
import { useAuthStore } from '../../store/authStore';
import api from '../../utils/api';
import { getToken, deleteToken } from '../../utils/secureStore';
import Svg, { Path, Circle } from 'react-native-svg';

export default function LoginScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const { colors: activeColors } = useTheme();
  const { setAuth, setPendingEmail } = useAuthStore();
  const toastRef = useRef(null);
  
  const emailShakeRef = useRef(null);
  const passwordShakeRef = useRef(null);

  const [email, setEmail] = useState(route?.params?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Field error texts
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Biometrics availability
  const [hasBiometrics, setHasBiometrics] = useState(false);

  // Rate limiting lock state
  const [lockCountdown, setLockCountdown] = useState(0);

  useEffect(() => {
    // Check if biometric hardware and enrollment are available
    const checkBiometrics = async () => {
      try {
        // Clean up legacy insecure credentials storage if present
        await deleteToken('nestcu_biometric_credentials');

        if (Platform.OS === 'web') {
          setHasBiometrics(false);
          return;
        }

        const compatible = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        const storedRefreshToken = await getToken('nestcu_refresh_token');
        // Only show biometrics if hardware is capable, enrolled, and a stored session token exists to unlock
        setHasBiometrics(compatible && enrolled && Boolean(storedRefreshToken));
      } catch (e) {
        setHasBiometrics(false);
      }
    };
    checkBiometrics();
  }, []);

  useEffect(() => {
    let interval;
    if (lockCountdown > 0) {
      interval = setInterval(() => {
        setLockCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [lockCountdown]);

  const handleLogin = async (overrideEmail = '', overridePassword = '') => {
    const rawEmail = overrideEmail || email;
    const rawPassword = overridePassword || password;
    const activeEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    const activePassword = typeof rawPassword === 'string' ? rawPassword.trim() : '';

    // Reset errors
    setEmailError('');
    setPasswordError('');

    let hasErrors = false;

    if (!activeEmail) {
      setEmailError('Email is required');
      emailShakeRef.current?.shake?.();
      hasErrors = true;
    }
    if (!activePassword) {
      setPasswordError('Password is required');
      passwordShakeRef.current?.shake?.();
      hasErrors = true;
    }

    if (hasErrors) return;

    setLoading(true);

    try {
      const response = await api.post('/auth/login', {
        email: activeEmail,
        password: activePassword
      });

      const { accessToken, refreshToken, user } = response.data;
      
      // Clean up legacy credentials - NEVER store password on device!
      await deleteToken('nestcu_biometric_credentials');

      setLoading(false);

      await setAuth(user, accessToken, refreshToken);
      
      if (user.role === 'admin') {
        navigation.replace('AdminDashboard');
      } else {
        navigation.replace('MainTab');
      }
    } catch (error) {
      setLoading(false);
      const status = error.response ? error.response.status : null;
      const isTimeout = error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '');
      const serverMsg = error.response?.data?.message || error.response?.data?.error;
      const errorMsg =
        serverMsg ||
        (!error.response
          ? isTimeout
            ? 'Server is taking longer than expected to respond (it may be waking up). Please try again.'
            : 'Cannot connect to NestCU server. Check your internet connection and try again.'
          : 'Login failed');

      if (status === 401) {
        toastRef.current.show('Incorrect email or password', 'error');
        passwordShakeRef.current?.shake?.();
        setPassword(''); // Clear password
      } else if (status === 403) {
        const reason = error.response?.data?.reason;
        if (reason === 'suspended') {
          Alert.alert('Account Suspended', 'Your account has been suspended. Please contact campus administration.');
        } else if (reason === 'banned') {
          Alert.alert('Account Banned', 'Your account has been permanently banned from NestCU for policy violations.');
        } else if (reason === 'unverified') {
          setPendingEmail(activeEmail);
          Alert.alert(
            'Account Unverified',
            'Your university email has not been verified yet. Would you like us to send a new verification code?',
            [
              { text: 'Cancel', style: 'cancel' },
              { 
                text: 'Send Code', 
                onPress: async () => {
                  try {
                    await api.post('/auth/resend-otp', { email: activeEmail, purpose: 'registration' });
                    toastRef.current.show('Verification code sent!', 'success');
                    navigation.navigate('OTPVerification', { 
                      purpose: 'registration', 
                      email: activeEmail
                    });
                  } catch (resendErr) {
                    const rMsg =
                      resendErr.response?.data?.message ||
                      resendErr.response?.data?.error ||
                      (!resendErr.response
                        ? 'Cannot reach NestCU server. Check your internet connection and try again.'
                        : 'Failed to send code.');
                    toastRef.current.show(rMsg, 'error');
                  }
                } 
              }
            ]
          );
        } else {
          toastRef.current.show(errorMsg, 'error');
        }
      } else if (status === 429) {
        const retryAfter = error.response?.data?.retryAfter || 60;
        setLockCountdown(retryAfter);
        toastRef.current.show(`Too many attempts. Please wait ${retryAfter} seconds.`, 'error');
      } else {
        toastRef.current.show(errorMsg, 'error');
      }
    }
  };

  const handleBiometricAuth = async () => {
    try {
      const storedRefreshToken = await getToken('nestcu_refresh_token');
      if (!storedRefreshToken) {
        toastRef.current.show('Please log in with your password first.', 'warning');
        return;
      }

      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock NestCU with Biometrics',
        fallbackLabel: 'Use password instead',
        disableDeviceFallback: false,
      });

      if (result.success) {
        setLoading(true);
        // Use stored refresh token to unlock session directly without storing or replaying passwords!
        try {
          const res = await api.post('/auth/refresh-token', { token: storedRefreshToken });
          const { accessToken, refreshToken: newRefreshToken } = res.data;
          
          // Fetch current user details with fresh access token
          const userRes = await api.get('/auth/verify-token', {
            headers: { Authorization: `Bearer ${accessToken}` }
          });
          const user = userRes.data.user;

          await setAuth(user, accessToken, newRefreshToken);
          setLoading(false);

          if (user.role === 'admin') {
            navigation.replace('AdminDashboard');
          } else {
            navigation.replace('MainTab');
          }
        } catch (refreshErr) {
          setLoading(false);
          const status = refreshErr.response?.status;
          if (status === 401 || status === 403) {
            await deleteToken('nestcu_refresh_token');
            setHasBiometrics(false);
            toastRef.current.show('Session expired. Please log in with your password.', 'warning');
          } else {
            const rMsg =
              refreshErr.response?.data?.message ||
              refreshErr.response?.data?.error ||
              'Cannot reach server (it may be waking up or offline). Please try again.';
            toastRef.current.show(rMsg, 'error');
          }
        }
      } else {
        toastRef.current.show('Biometric unlock cancelled. Use password instead.', 'info');
      }
    } catch (e) {
      console.error('Biometric Auth Error:', e);
      setLoading(false);
      toastRef.current.show('Biometric unlock failed', 'error');
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 0}
        style={[styles.container, { backgroundColor: activeColors.background }]}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContainer,
            { paddingBottom: Math.max(insets.bottom + 24, 36) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <Animated.View entering={FadeInDown.springify()} style={[styles.formContainer, { backgroundColor: activeColors.card, borderWidth: 1, borderColor: activeColors.border }]}>
          {/* Logo */}
          <View style={styles.logoContainer}>
            <Svg width={55} height={55} viewBox="0 0 100 100" fill="none">
              <Path 
                d="M15 45 C 15 20, 85 20, 85 45 C 85 75, 55 90, 50 90 C 45 90, 15 75, 15 45 Z" 
                stroke={activeColors.primary} 
                strokeWidth="8" 
                strokeLinejoin="round"
              />
              <Circle cx="38" cy="50" r="8" fill={activeColors.primary} />
              <Circle cx="50" cy="45" r="9" fill={activeColors.primary} />
              <Circle cx="62" cy="52" r="8" fill={activeColors.primary} />
              <Path d="M25 72 L75 72" stroke={activeColors.primary} strokeWidth="5" strokeLinecap="round" />
            </Svg>
            <Text style={[styles.logoText, { color: activeColors.text }]}>NestCU</Text>
          </View>

          {/* Heading */}
          <Text style={[styles.heading, { color: activeColors.text }]}>Welcome Back</Text>
          <Text style={[styles.subtext, { color: activeColors.textSecondary }]}>Log in to access your campus portal</Text>

          {/* Fields */}
          <View style={styles.fields}>
            {/* Email Field */}
            <ShakeWrapper ref={emailShakeRef}>
              <AnimatedInput
                label="University Email"
                value={email}
                onChangeText={setEmail}
                placeholder="faXX-XXX-XXX@cuiatk.edu.pk"
                keyboardType="email-address"
                autoCapitalize="none"
                error={emailError}
              />
            </ShakeWrapper>

            {/* Password Field */}
            <View>
              <ShakeWrapper ref={passwordShakeRef}>
                <AnimatedInput
                  label="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  placeholder="Enter your password"
                  error={passwordError}
                />
              </ShakeWrapper>
              <TouchableOpacity 
                style={styles.eyeToggle} 
                onPress={() => setShowPassword(!showPassword)}
              >
                <Feather name={showPassword ? "eye-off" : "eye"} size={20} color={activeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Forgot Password Link */}
            <TouchableOpacity 
              style={styles.forgotLink}
              onPress={() => navigation.navigate('ForgotPassword')}
            >
              <Text style={styles.forgotLinkText}>Forgot Password?</Text>
            </TouchableOpacity>

            {/* Submit Button */}
            <AnimatedButton
              title={lockCountdown > 0 ? `Locked (${lockCountdown}s)` : 'Login'}
              onPress={() => handleLogin()}
              loading={loading}
              disabled={lockCountdown > 0 || loading}
              style={styles.submitBtn}
            />

            {/* Biometric Button */}
            {hasBiometrics && (
              <View style={styles.biometricSection}>
                <View style={styles.dividerContainer}>
                  <View style={[styles.dividerLine, { backgroundColor: activeColors.border }]} />
                  <Text style={[styles.dividerText, { color: activeColors.textSecondary }]}>or</Text>
                  <View style={[styles.dividerLine, { backgroundColor: activeColors.border }]} />
                </View>

                <TouchableOpacity 
                  style={styles.bioButton}
                  onPress={handleBiometricAuth}
                  activeOpacity={0.8}
                >
                  <Feather name="aperture" size={32} color={activeColors.primary} />
                  <Text style={styles.bioButtonText}>Log in with biometrics</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Register Link */}
            <TouchableOpacity 
              style={styles.registerLink} 
              onPress={() => navigation.navigate('Register')}
            >
              <Text style={[styles.registerLinkText, { color: activeColors.textSecondary }]}>
                New student? <Text style={{ color: activeColors.primary, fontWeight: '700' }}>Register here</Text>
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </ScrollView>

      {/* Toast notifications */}
      <Toast ref={toastRef} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContainer: {
    flexGrow: 1,
    padding: spacing.xl,
    justifyContent: 'center',
  },
  formContainer: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.xl,
    ...shadows.card,
  },
  logoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.base,
  },
  logoText: {
    ...typography.h2,
    color: colors.text,
    marginLeft: spacing.sm,
    fontWeight: '800',
  },
  heading: {
    ...typography.h1,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  subtext: {
    ...typography.body,
    color: colors.textSecondary,
    marginBottom: spacing.xl,
  },
  fields: {
    gap: spacing.xs,
  },
  eyeToggle: {
    position: 'absolute',
    right: spacing.base,
    top: 18,
    zIndex: 2,
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginBottom: spacing.base,
  },
  forgotLinkText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '600',
  },
  submitBtn: {
    width: '100%',
  },
  biometricSection: {
    alignItems: 'center',
    marginTop: spacing.base,
    width: '100%',
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.base,
    width: '100%',
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginHorizontal: spacing.base,
  },
  bioButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radii.md,
    width: '100%',
    gap: spacing.sm,
  },
  bioButtonText: {
    ...typography.bodyLarge,
    color: colors.primary,
    fontWeight: '600',
  },
  registerLink: {
    alignItems: 'center',
    marginTop: spacing.xl,
    paddingVertical: spacing.xs,
  },
  registerLinkText: {
    ...typography.body,
    color: colors.textSecondary,
  },
});
