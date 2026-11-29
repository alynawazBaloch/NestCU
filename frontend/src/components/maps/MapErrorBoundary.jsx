import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, radii, typography } from '../../theme';

const CAMPUS_PRESETS = [
  { address: 'COMSATS University Islamabad, Attock Campus', lat: 33.7830, lng: 72.3526 },
  { address: 'COMSATS Attock Main Gate', lat: 33.7660, lng: 72.3600 },
  { address: 'Attock City Center / Kacheri', lat: 33.7710, lng: 72.3580 },
];

/**
 * Catches native MapView/tile rendering errors and renders an interactive fallback UI.
 */
export default class MapErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      manualAddress: props.fallbackAddress || 'COMSATS University Islamabad, Attock Campus',
      manualLat: String(props.fallbackCoords?.latitude ?? 33.7830),
      manualLng: String(props.fallbackCoords?.longitude ?? 72.3526),
    };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.warn('MapView error caught by MapErrorBoundary:', error?.message || error);
  }

  handleRetry = () => {
    this.setState({ hasError: false });
  };

  handleApplyManual = () => {
    const parsedLat = parseFloat(this.state.manualLat);
    const parsedLng = parseFloat(this.state.manualLng);
    const lat = Number.isFinite(parsedLat) ? parsedLat : 33.7830;
    const lng = Number.isFinite(parsedLng) ? parsedLng : 72.3526;
    const address = this.state.manualAddress.trim() || `Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    this.props.onSelectFallbackLocation?.({ address, lat, lng });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { fallbackTitle = 'Map Preview Unavailable', fallbackCoords, onSelectFallbackLocation, style } = this.props;
    const lat = fallbackCoords?.latitude ?? 33.7830;
    const lng = fallbackCoords?.longitude ?? 72.3526;

    return (
      <View style={[styles.container, style]}>
        <View style={styles.iconWrap}>
          <Feather name="map-pin" size={24} color={colors.primary} />
        </View>
        <Text style={styles.title}>{fallbackTitle}</Text>
        <Text style={styles.coords}>
          Coordinates: {Number(lat).toFixed(4)}, {Number(lng).toFixed(4)}
        </Text>

        {onSelectFallbackLocation ? (
          <View style={styles.pickerBox}>
            <TextInput
              style={styles.input}
              value={this.state.manualAddress}
              onChangeText={(t) => this.setState({ manualAddress: t })}
              placeholder="Enter street or campus landmark"
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.presetRow}>
              {CAMPUS_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset.address}
                  style={styles.presetBtn}
                  onPress={() => {
                    this.setState({
                      manualAddress: preset.address,
                      manualLat: String(preset.lat),
                      manualLng: String(preset.lng),
                    });
                    onSelectFallbackLocation(preset);
                  }}
                >
                  <Text style={styles.presetText} numberOfLines={1}>
                    {preset.address.split(',')[0]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.applyBtn} onPress={this.handleApplyManual}>
              <Text style={styles.applyBtnText}>Use Coordinates</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={styles.retryBtn} onPress={this.handleRetry}>
            <Feather name="refresh-cw" size={14} color={colors.primary} />
            <Text style={styles.retryText}>Retry Map</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 180,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.base,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    ...typography.body,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  coords: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  pickerBox: {
    width: '100%',
    maxWidth: 340,
    gap: spacing.xs,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
    color: colors.text,
    ...typography.bodySmall,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  applyBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: spacing.xs + 3,
    alignItems: 'center',
    marginTop: 4,
  },
  applyBtnText: {
    ...typography.bodySmall,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.full,
  },
  retryText: {
    ...typography.bodySmall,
    color: colors.primary,
    fontWeight: '700',
  },
});
