import React from 'react';
import { StyleSheet, View, TextInput, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, radii, spacing, typography, shadows } from '../../theme';
import { useAuthStore } from '../../store/authStore';

export default function PillSearchBar({
  value,
  onChangeText,
  onSubmitEditing,
  onFilterPress,
  placeholder = "Search places, rides, books...",
  style,
  autoFocus = false
}) {
  const { isDark } = useAuthStore();

  return (
    <View style={[
      styles.container, 
      isDark ? styles.containerDark : styles.containerLight,
      style
    ]}>
      {/* Search Icon */}
      <Feather 
        name="search" 
        size={18} 
        color={isDark ? '#94A3B8' : '#94A3B8'} 
        style={styles.searchIcon} 
      />

      {/* Input */}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
        autoFocus={autoFocus}
        style={[
          styles.input,
          { color: isDark ? '#F1F5F9' : '#0F172A' }
        ]}
      />

      {/* Clear Button */}
      {value ? (
        <TouchableOpacity onPress={() => onChangeText('')} style={styles.clearBtn}>
          <Feather name="x" size={16} color={colors.textTertiary} />
        </TouchableOpacity>
      ) : null}

      {/* Vertical Divider */}
      <View style={[styles.divider, isDark ? styles.dividerDark : styles.dividerLight]} />

      {/* Filter Button */}
      <TouchableOpacity 
        onPress={onFilterPress} 
        style={styles.filterBtn}
        activeOpacity={0.7}
      >
        <Feather 
          name="sliders" 
          size={18} 
          color={isDark ? '#F1F5F9' : '#181A1F'} 
        />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderRadius: 26,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  containerLight: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  containerDark: {
    backgroundColor: 'rgba(30, 41, 59, 0.85)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  searchIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
    marginRight: 4,
  },
  divider: {
    width: 1,
    height: 22,
    marginHorizontal: 8,
  },
  dividerLight: {
    backgroundColor: '#E2E8F0',
  },
  dividerDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  filterBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
