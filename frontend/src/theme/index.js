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
  surface: 'rgba(255,255,255,0.75)',
  surfaceAlt: 'rgba(255,255,255,0.90)',
  border: 'rgba(226,232,240,0.8)',
  borderFocus: '#2563EB',
  card: 'rgba(255,255,255,0.75)',
  white: '#FFFFFF',
  inputBg: 'rgba(255,255,255,0.75)',

  // Glass surface tokens — used instead of `surface`/`border`
  glassLight: 'rgba(255,255,255,0.55)',      // fill for light-mode glass cards
  glassLightBorder: 'rgba(255,255,255,0.35)',
  glassDark: 'rgba(30,41,59,0.45)',          // fill for dark-mode glass cards
  glassDarkBorder: 'rgba(255,255,255,0.08)',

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
  h1: { fontSize: 28, lineHeight: 36, fontWeight: '700', fontFamily: 'Inter-Bold', letterSpacing: -0.6 },
  h2: { fontSize: 22, lineHeight: 28, fontWeight: '600', fontFamily: 'Inter-SemiBold', letterSpacing: -0.4 },
  h3: { fontSize: 18, lineHeight: 24, fontWeight: '600', fontFamily: 'Inter-SemiBold', letterSpacing: -0.2 },
  subtitle: { fontSize: 16, lineHeight: 22, fontWeight: '600', fontFamily: 'Inter-Medium' },
  bodyLarge: { fontSize: 16, lineHeight: 22, fontFamily: 'Inter-Regular' },
  body: { fontSize: 14, lineHeight: 20, fontFamily: 'Inter-Regular' },
  bodySmall: { fontSize: 12, lineHeight: 16, fontFamily: 'Inter-Regular', color: '#64748B' },
  caption: { fontSize: 11, lineHeight: 14, fontFamily: 'Inter-Regular', color: '#94A3B8' },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '600', fontFamily: 'Inter-Medium', letterSpacing: 0.6, textTransform: 'uppercase' },
  code: { fontSize: 13, lineHeight: 18, fontFamily: 'JetBrainsMono-Regular' },
};

// Spacing scale nudged up slightly — glass minimalism needs more breathing room
export const spacing = { xs:4, sm:8, md:14, base:18, lg:24, xl:28, xxl:36, xxxl:52 };
export const radii = { sm:10, md:16, lg:20, xl:28, full:9999 }; // rounder than the original flat spec

// Maintaining empty shadows object for compatibility, as shadow is replaced by border in glass
export const shadows = {
  card: { shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0 },
  elevated: { shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0 },
};

// Theme helper to retrieve current theme values based on dark mode status
export const getTheme = (isDark) => {
  return {
    colors: {
      ...colors,
      background: isDark ? colors.backgroundGradientDark[0] : colors.backgroundGradient[0],
      surface: isDark ? colors.glassDark : colors.glassLight,
      surfaceAlt: isDark ? 'rgba(30, 41, 59, 0.65)' : 'rgba(255, 255, 255, 0.75)',
      text: isDark ? '#F1F5F9' : colors.text,
      textSecondary: isDark ? '#94A3B8' : colors.textSecondary,
      border: isDark ? colors.glassDarkBorder : colors.glassLightBorder,
    },
    typography,
    spacing,
    radii,
    shadows,
  };
};
