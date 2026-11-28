import React from 'react';
import { View, Text, TouchableOpacity, Linking, StyleSheet } from 'react-native';

export function WebView({ source, style }) {
  const uri = source?.uri;

  if (!uri) {
    return (
      <View style={[styles.fallback, style]}>
        <Text style={styles.text}>No preview URL provided.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      <iframe
        src={uri}
        title="Document Preview"
        style={{ width: '100%', height: '100%', border: 'none', flex: 1 }}
      />
      <TouchableOpacity style={styles.openBtn} onPress={() => Linking.openURL(uri)}>
        <Text style={styles.openText}>Open in New Tab</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  text: {
    color: '#64748B',
    fontSize: 14,
  },
  openBtn: {
    padding: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
  },
  openText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
});

export default WebView;
