// src/theme/index.js
export const colors = {
  primary: '#2563EB',
  primaryDark: '#1D4ED8',
  primaryLight: '#DBEAFE',
  primarySoft: 'rgba(37,99,235,0.12)',      // for glass-tinted primary surfaces
  accent: '#10B981',
  accentLight: '#D1FAE5',
  danger: '#EF4444',
  dangerLight: '#FEE2E2',
  warning: '#F59E0B',
  warningLight: '#FEF3C7',

  // Backgrounds are no longer flat white — they carry a very subtle gradient
  // that the glass surfaces sit on top of
  backgroundGradient: ['#F8FAFC', '#EEF2FF'],
  backgroundGradientDark: ['#0B1120', '#111827'],

  text: '#0F172A',
  textSecondary: '#64748B',
  textTertiary: '#94A3B8',
  textMuted: '#94A3B8',

  // Default surface and layout tokens
  background: '#F8FAFC',
  backgroundAlt: '#EEF2FF',
  surface: '#FFFFFF',
  surfaceAlt: '#F8FAFC',
  border: '#E2E8F0',
  borderFocus: '#2563EB',
  card: '#FFFFFF',
  white: '#FFFFFF',
  inputBg: '#FFFFFF',

  // Glass surface tokens — crisp contrast on light and dark backgrounds
  glassLight: '#FFFFFF',
  glassLightBorder: '#E2E8F0',
  glassDark: 'rgba(30,41,59,0.85)',
  glassDarkBorder: 'rgba(255,255,255,0.14)',

  // Dark pill button & action colors matching modern reference
  darkButton: '#181A1F',
  darkButtonText: '#FFFFFF',
  pillInactive: '#F1F5F9',
  pillInactiveText: '#64748B',

  overlay: 'rgba(15,23,42,0.4)',

  dark: {
    background: '#0B1120',
    surface: 'rgba(30,41,59,0.85)',
    surfaceAlt: 'rgba(30, 41, 59, 0.95)',
    text: '#F1F5F9',
    textSecondary: '#94A3B8',
    textTertiary: '#64748B',
    border: 'rgba(255,255,255,0.12)',
  },
  light: {
    background: '#F8FAFC',
    surface: 'rgba(255,255,255,0.75)',
    surfaceAlt: 'rgba(255, 255, 255, 0.90)',
    text: '#0F172A',
    textSecondary: '#64748B',
    textTertiary: '#94A3B8',
    border: 'rgba(226,232,240,0.8)',
  },
};

export const typography = {
  h1: { fontSize: 28, lineHeight: 38, fontWeight: '700', fontFamily: 'Inter-Bold', letterSpacing: -0.6, includeFontPadding: false },
  h2: { fontSize: 22, lineHeight: 30, fontWeight: '600', fontFamily: 'Inter-SemiBold', letterSpacing: -0.4, includeFontPadding: false },
  h3: { fontSize: 18, lineHeight: 25, fontWeight: '600', fontFamily: 'Inter-SemiBold', letterSpacing: -0.2, includeFontPadding: false },
  subtitle: { fontSize: 16, lineHeight: 22, fontWeight: '600', fontFamily: 'Inter-Medium', includeFontPadding: false },
  bodyLarge: { fontSize: 16, lineHeight: 22, fontFamily: 'Inter-Regular', includeFontPadding: false },
  body: { fontSize: 14, lineHeight: 20, fontFamily: 'Inter-Regular', includeFontPadding: false },
  bodySmall: { fontSize: 12, lineHeight: 17, fontFamily: 'Inter-Regular', color: '#64748B', includeFontPadding: false },
  caption: { fontSize: 11, lineHeight: 16, fontFamily: 'Inter-Regular', color: '#94A3B8', includeFontPadding: false },
  label: { fontSize: 11, lineHeight: 16, fontWeight: '600', fontFamily: 'Inter-Medium', letterSpacing: 0.6, textTransform: 'uppercase', includeFontPadding: false },
  code: { fontSize: 13, lineHeight: 19, fontFamily: 'JetBrainsMono-Regular', includeFontPadding: false },
};

// Spacing scale nudged up slightly — glass minimalism needs more breathing room
export const spacing = { xs:4, sm:8, md:14, base:18, lg:24, xl:28, xxl:36, xxxl:52 };
export const radii = { sm:10, md:16, lg:20, xl:28, full:9999 }; // rounder than the original flat spec

export const shadows = {
  card: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  elevated: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.12, shadowRadius: 14, elevation: 5 },
};

// Theme helper to retrieve current theme values based on dark mode status
export const getTheme = (isDark) => {
  return {
    colors: {
      ...colors,
      background: isDark ? '#0B1120' : '#F8FAFC',
      card: isDark ? '#1E293B' : '#FFFFFF',
      surface: isDark ? '#1E293B' : '#FFFFFF',
      surfaceAlt: isDark ? '#0F172A' : '#F1F5F9',
      inputBg: isDark ? '#1E293B' : '#F8FAFC',
      text: isDark ? '#F8FAFC' : '#0F172A',
      textSecondary: isDark ? '#94A3B8' : '#64748B',
      textTertiary: isDark ? '#64748B' : '#94A3B8',
      border: isDark ? 'rgba(255, 255, 255, 0.12)' : '#E2E8F0',
      tabBarBg: isDark ? 'rgba(15, 23, 42, 0.95)' : '#FFFFFF',
    },
    typography,
    spacing,
    radii,
    shadows,
  };
};
