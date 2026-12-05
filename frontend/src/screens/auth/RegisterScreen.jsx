import React, { useState, useRef } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  KeyboardAvoidingView, 
  ScrollView, 
  Platform, 
  TouchableOpacity,
  Pressable
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import AnimatedInput from '../../components/animated/AnimatedInput';
import AnimatedButton from '../../components/animated/AnimatedButton';
import BottomSheet from '../../components/animated/BottomSheet';
import Toast from '../../components/animated/Toast';
import Svg, { Path, Circle } from 'react-native-svg';
import { useAuthStore } from '../../store/authStore';
import api from '../../utils/api';
import PolicyModal from '../../components/system/PolicyModal';

const generalEmailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const campusEmailRegex = /^(fa|sp)\d{2}-[a-z]{2,5}-\d{3}@cuiatk\.edu\.pk$/i;

export default function RegisterScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { isDark, colors: activeColors } = useTheme();
  const { setPendingEmail } = useAuthStore();
  const toastRef = useRef(null);
  const deptSheetRef = useRef(null);
  const yearSheetRef = useRef(null);

  // Form fields state
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [department, setDepartment] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('');

  // Password visibility
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Field validation errors & statuses
  const [emailError, setEmailError] = useState('');
  const [emailValid, setEmailValid] = useState(false);
  const [nameError, setNameError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');

  const [loading, setLoading] = useState(false);
  const [policyType, setPolicyType] = useState(null);

  // Password strength calculation
  const getPasswordStrength = (pass) => {
    if (!pass) return { label: '', color: 'transparent', width: '0%', level: 0 };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[a-zA-Z]/.test(pass) && /[^a-zA-Z0-9]/.test(pass)) score += 1;

    if (score === 1) return { label: 'Weak', color: colors.danger, width: '33%', level: 1 };
    if (score === 2) return { label: 'Medium', color: colors.warning, width: '66%', level: 2 };
    return { label: 'Strong', color: colors.accent, width: '100%', level: 3 };
  };

  const strength = getPasswordStrength(password);

  // Validations on blur
  const validateEmail = () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setEmailError('Email is required');
      setEmailValid(false);
    } else if (!generalEmailRegex.test(cleanEmail)) {
      setEmailError('Invalid email format');
      setEmailValid(false);
    } else if (!campusEmailRegex.test(cleanEmail)) {
      setEmailError('Only @cuiatk.edu.pk campus emails (e.g. fa23-bcs-001@cuiatk.edu.pk) are allowed');
      setEmailValid(false);
    } else {
      setEmailError('');
      setEmailValid(true);
    }
  };

  const validateName = () => {
    if (!name) {
      setNameError('Name is required');
    } else if (name.trim().length < 3) {
      setNameError('Name must be at least 3 characters');
    } else {
      setNameError('');
    }
  };

  const COMMON_PASSWORDS = ['password', '12345678', '123456789', 'password123', 'qwerty123', 'student123', 'comsats123'];

  const validatePassword = () => {
    const cleanEmail = email.trim().toLowerCase();
    const emailPrefix = cleanEmail.split('@')[0] || '';
    const cleanName = name.trim().toLowerCase();
    const cleanPass = password.trim();
    const lowerPass = cleanPass.toLowerCase();

    if (!cleanPass) {
      setPasswordError('Password is required');
    } else if (cleanPass.length < 8) {
      setPasswordError('Password must be at least 8 characters');
    } else if (!/\d/.test(cleanPass)) {
      setPasswordError('Password must contain at least 1 number');
    } else if (COMMON_PASSWORDS.includes(lowerPass)) {
      setPasswordError('Password is too common. Choose a stronger password');
    } else if (cleanName.length >= 3 && lowerPass.includes(cleanName)) {
      setPasswordError('Password must not contain your name');
    } else if (emailPrefix.length >= 4 && lowerPass.includes(emailPrefix)) {
      setPasswordError('Password must not contain your email prefix / roll number');
    } else {
      setPasswordError('');
    }
  };

  const validateConfirmPassword = () => {
    if (!confirmPassword) {
      setConfirmPasswordError('Please confirm your password');
    } else if (confirmPassword.trim() !== password.trim()) {
      setConfirmPasswordError('Passwords do not match');
    } else {
      setConfirmPasswordError('');
    }
  };

  const isFormValid = () => {
    const cleanEmail = email.trim().toLowerCase();
    const isEmailValidFormat = generalEmailRegex.test(cleanEmail) && campusEmailRegex.test(cleanEmail);
    const emailPrefix = cleanEmail.split('@')[0] || '';
    const cleanName = name.trim().toLowerCase();
    const cleanPass = password.trim();
    const lowerPass = cleanPass.toLowerCase();

    const isPassStrong = cleanPass.length >= 8 &&
      /\d/.test(cleanPass) &&
      !COMMON_PASSWORDS.includes(lowerPass) &&
      !(cleanName.length >= 3 && lowerPass.includes(cleanName)) &&
      !(emailPrefix.length >= 4 && lowerPass.includes(emailPrefix));

    return (
      isEmailValidFormat &&
      name.trim().length >= 3 &&
      isPassStrong &&
      confirmPassword.trim() === cleanPass &&
      department &&
      yearOfStudy
    );
  };

  const handleSubmit = async () => {
    if (!isFormValid()) return;
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    try {
      const response = await api.post('/auth/register', {
        email: cleanEmail,
        name: name.trim(),
        password: cleanPassword,
        department,
        yearOfStudy
      });

      setPendingEmail(cleanEmail);
      setLoading(false);
      
      navigation.navigate('OTPVerification', { 
        purpose: 'registration', 
        email: cleanEmail
      });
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
            : 'Cannot connect to NestCU server. Check network connection.'
          : 'Something went wrong. Please try again.');

      if (status === 409) {
        toastRef.current.show(serverMsg || "An account with this email already exists. Heading to Login...", "warning");
        setTimeout(() => {
          navigation.navigate('Login', { email: cleanEmail });
        }, 1200);
      } else if (status === 403) {
        toastRef.current.show(serverMsg || "Only COMSATS Attock students can register", "error");
      } else {
        toastRef.current.show(errorMsg, "error");
      }
    }
  };

  const departments = ['BCS', 'BSE', 'BEE', 'MBA', 'BBA', 'BSCS', 'other'];
  const years = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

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
            <Svg width={50} height={50} viewBox="0 0 100 100" fill="none">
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
          <Text style={[styles.heading, { color: activeColors.text }]}>Create Account</Text>

          {/* Campus notice chip */}
          <View style={[styles.warningChip, isDark && { backgroundColor: 'rgba(245, 158, 11, 0.16)' }]}>
            <Feather 
              name="shield" 
              size={16} 
              color={colors.warning} 
              style={{ marginRight: 6 }} 
            />
            <Text style={[styles.warningText, isDark && { color: '#FDE68A' }]}>
              Only COMSATS Attock (@cuiatk.edu.pk) students.
            </Text>
          </View>

          {/* Fields */}
          <View style={styles.fields}>
            {/* Email Field */}
            <View>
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
              {emailValid && !emailError && (
                <View style={styles.validCheck}>
                  <Feather name="check-circle" size={16} color={colors.accent} />
                </View>
              )}
            </View>

            {/* Name Field */}
            <AnimatedInput
              label="Full Name"
              value={name}
              onChangeText={setName}
              onBlur={validateName}
              placeholder="Enter your name"
              error={nameError}
            />

            {/* Password Field */}
            <View>
              <AnimatedInput
                label="Password"
                value={password}
                onChangeText={setPassword}
                onBlur={validatePassword}
                secureTextEntry={!showPassword}
                placeholder="Minimum 8 characters"
                error={passwordError}
              />
              <TouchableOpacity 
                style={styles.eyeToggle} 
                onPress={() => setShowPassword(!showPassword)}
              >
                <Feather name={showPassword ? "eye-off" : "eye"} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
              
              {/* Morphing strength bar */}
              {password.length > 0 && (
                <View style={styles.strengthContainer}>
                  <View style={styles.strengthBarOuter}>
                    <View 
                      style={[
                        styles.strengthBarInner, 
                        { 
                          width: strength.width, 
                          backgroundColor: strength.color,
                          borderRadius: strength.score >= 3 ? 8 : (strength.score >= 2 ? 4 : 2)
                        }
                      ]} 
                    />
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
                placeholder="Repeat password"
                error={confirmPasswordError}
              />
              <TouchableOpacity 
                style={styles.eyeToggle} 
                onPress={() => setShowConfirmPassword(!showConfirmPassword)}
              >
                <Feather name={showConfirmPassword ? "eye-off" : "eye"} size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Department Selector */}
            <Pressable style={[styles.selector, { borderColor: activeColors.border, backgroundColor: activeColors.inputBg }]} onPress={() => deptSheetRef.current.show()}>
              <Text style={[styles.selectorLabel, { color: activeColors.textSecondary }]}>Department</Text>
              <View style={styles.selectorValueContainer}>
                <Text style={[styles.selectorValue, { color: department ? activeColors.text : activeColors.textTertiary }]}>
                  {department || 'Select Department'}
                </Text>
                <Feather name="chevron-down" size={18} color={activeColors.textSecondary} />
              </View>
            </Pressable>

            {/* Year of Study Selector */}
            <Pressable style={[styles.selector, { borderColor: activeColors.border, backgroundColor: activeColors.inputBg }]} onPress={() => yearSheetRef.current.show()}>
              <Text style={[styles.selectorLabel, { color: activeColors.textSecondary }]}>Year of Study</Text>
              <View style={styles.selectorValueContainer}>
                <Text style={[styles.selectorValue, { color: yearOfStudy ? activeColors.text : activeColors.textTertiary }]}>
                  {yearOfStudy || 'Select Year'}
                </Text>
                <Feather name="chevron-down" size={18} color={activeColors.textSecondary} />
              </View>
            </Pressable>

            {/* Consent Line */}
            <Text style={[styles.consentText, { color: activeColors.textSecondary }]}>
              By creating an account, you agree to NestCU's{' '}
              <Text style={styles.consentLink} onPress={() => setPolicyType('terms')}>Terms of Use</Text>
              {' '}and{' '}
              <Text style={styles.consentLink} onPress={() => setPolicyType('privacy')}>Privacy Policy</Text>.
            </Text>

            {/* Submit Button */}
            <AnimatedButton
              title="Create Account"
              onPress={handleSubmit}
              loading={loading}
              disabled={!isFormValid()}
              style={[styles.submitBtn, !isFormValid() && { opacity: 0.5 }]}
            />

            {/* Navigate to Login */}
            <TouchableOpacity 
              style={styles.loginLink} 
              onPress={() => navigation.navigate('Login')}
            >
              <Text style={[styles.loginLinkText, { color: activeColors.textSecondary }]}>
                Already have an account? <Text style={{ color: activeColors.primary, fontWeight: '700' }}>Login</Text>
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </ScrollView>

      {/* Policy Modal */}
      <PolicyModal 
        visible={!!policyType} 
        type={policyType} 
        onClose={() => setPolicyType(null)} 
      />

      {/* Bottom Sheet for Department */}
      <BottomSheet ref={deptSheetRef} title="Select Department">
        {departments.map((dept, index) => (
          <TouchableOpacity 
            key={index} 
            style={[styles.sheetItem, { borderBottomColor: activeColors.border }]}
            onPress={() => {
              setDepartment(dept);
              deptSheetRef.current.hide();
            }}
          >
            <Text style={[styles.sheetItemText, { color: activeColors.text }, department === dept && { color: activeColors.primary, fontWeight: '700' }]}>
              {dept}
            </Text>
            {department === dept && <Feather name="check" size={18} color={activeColors.primary} />}
          </TouchableOpacity>
        ))}
      </BottomSheet>

      {/* Bottom Sheet for Year */}
      <BottomSheet ref={yearSheetRef} title="Select Year of Study">
        {years.map((yr, index) => (
          <TouchableOpacity 
            key={index} 
            style={[styles.sheetItem, { borderBottomColor: activeColors.border }]}
            onPress={() => {
              setYearOfStudy(yr);
              yearSheetRef.current.hide();
            }}
          >
            <Text style={[styles.sheetItemText, { color: activeColors.text }, yearOfStudy === yr && { color: activeColors.primary, fontWeight: '700' }]}>
              {yr}
            </Text>
            {yearOfStudy === yr && <Feather name="check" size={18} color={activeColors.primary} />}
          </TouchableOpacity>
        ))}
      </BottomSheet>

      {/* Toast popup */}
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
  warningChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warningLight,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: radii.sm,
    marginBottom: spacing.xl,
  },
  warningText: {
    ...typography.bodySmall,
    color: '#854D0E', // Dark warning text
    fontWeight: '600',
  },
  fields: {
    gap: spacing.xs,
  },
  validCheck: {
    position: 'absolute',
    right: spacing.base,
    top: 20,
    zIndex: 2,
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
  selector: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    height: 56,
    paddingHorizontal: spacing.base,
    justifyContent: 'center',
    marginBottom: spacing.base,
  },
  selectorLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginBottom: 2,
  },
  selectorValueContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  selectorValue: {
    ...typography.bodyLarge,
    color: colors.text,
  },
  consentText: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.base,
    lineHeight: 18,
    paddingHorizontal: spacing.sm,
  },
  consentLink: {
    color: colors.primary,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  submitBtn: {
    marginTop: spacing.xs,
  },
  loginLink: {
    alignItems: 'center',
    marginTop: spacing.base,
    paddingVertical: spacing.xs,
  },
  loginLinkText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  sheetItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetItemText: {
    ...typography.bodyLarge,
    color: colors.text,
  },
});
