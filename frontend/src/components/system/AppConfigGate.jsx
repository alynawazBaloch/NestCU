import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import api from '../../utils/api';
import { colors, spacing, typography, radii, shadows } from '../../theme';

// Helper to compare semver strings e.g. "1.0.1" < "1.1.0"
const isVersionOlder = (current, minimum) => {
  if (!current || !minimum) return false;
  const currentParts = current.split('.').map(n => parseInt(n, 10) || 0);
  const minParts = minimum.split('.').map(n => parseInt(n, 10) || 0);

  for (let i = 0; i < 3; i++) {
    const c = currentParts[i] || 0;
    const m = minParts[i] || 0;
    if (c < m) return true;
    if (c > m) return false;
  }
  return false;
};

export default function AppConfigGate({ children }) {
  const [checking, setChecking] = useState(true);
  const [config, setConfig] = useState(null);
  const currentVersion = Constants.expoConfig?.version || '1.0.0';

  const checkAppConfig = async () => {
    try {
      setChecking(true);
      const res = await api.get('/app-config', {
        timeout: 6000,
        headers: {
          'X-Skip-Auth-Redirect': 'true',
          'X-Skip-Cold-Start-Retry': 'true',
        },
      });
      setConfig(res.data);
    } catch (err) {
      // In case of network errors during check, proceed gracefully to allow offline cached experiences
      console.warn('App-config check skipped (network error or offline):', err.message);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkAppConfig();
  }, []);

  if (checking) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // 1. Maintenance Mode Active
  if (config?.maintenance) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <View style={[styles.iconCircle, { backgroundColor: '#FEF3C7' }]}>
            <Feather name="tool" size={40} color="#D97706" />
          </View>
          <Text style={styles.title}>Under Maintenance</Text>
          <Text style={styles.message}>
            {config.message || 'NestCU is currently undergoing scheduled maintenance. Please check back shortly.'}
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={checkAppConfig}>
            <Feather name="refresh-cw" size={18} color="#fff" style={{ marginRight: 8 }} />
            <Text style={styles.primaryBtnText}>Retry Connection</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // 2. Minimum Version Gate Active
  if (config?.minVersion && isVersionOlder(currentVersion, config.minVersion)) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <View style={[styles.iconCircle, { backgroundColor: '#E0E7FF' }]}>
            <Feather name="download-cloud" size={40} color={colors.primary} />
          </View>
          <Text style={styles.title}>Update Required</Text>
          <Text style={styles.message}>
            A newer version of NestCU (v{config.minVersion}) is required to connect to the campus servers. You are running v{currentVersion}.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => Linking.openURL(config.updateUrl || 'https://github.com/alynawazBaloch/NestCU/releases')}
          >
            <Feather name="arrow-up-circle" size={18} color="#fff" style={{ marginRight: 8 }} />
            <Text style={styles.primaryBtnText}>Update Now</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return children;
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: spacing.xl
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.md
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.base
  },
  title: {
    ...typography.h2,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.xs,
    textAlign: 'center'
  },
  message: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing.xl
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: radii.md,
    width: '100%'
  },
  primaryBtnText: {
    ...typography.button,
    color: '#fff',
    fontWeight: '600'
  }
});
