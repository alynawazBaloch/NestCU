import React, { useState, useRef, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  TextInput, 
  Modal, 
  ScrollView, 
  ActivityIndicator, 
  Keyboard 
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors, spacing, radii, typography } from '../../theme';
import api from '../../utils/api';
import GlassCard from '../glass/GlassCard';

const QUICK_SHORTCUTS = [
  { label: 'Find a Ride', icon: 'navigation', screen: 'RidesHome' },
  { label: 'Post a Campus Ride', icon: 'plus-circle', screen: 'PostRide' },
  { label: 'Browse Student Hostels', icon: 'home', screen: 'HostelList' },
  { label: 'Book Marketplace', icon: 'book', screen: 'BookMarketplace' },
  { label: 'Tech & Gadgets', icon: 'cpu', screen: 'TechMarketplace' },
  { label: 'Academic Hub & FYP', icon: 'award', screen: 'AcademicHub' },
];

export default function CommandPaletteModal({ visible, onClose }) {
  const navigation = useNavigation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setResults(null);
      setLoading(false);
    }
  }, [visible]);

  const handleQueryChange = (text) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!text.trim()) {
      setResults(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await api.get(`/home/search?q=${encodeURIComponent(text.trim())}`);
        setResults(res.data);
      } catch (err) {
        console.warn('Search error:', err?.message);
        setResults({ rides: [], hostels: [], books: [], tech: [] });
      } finally {
        setLoading(false);
      }
    }, 280);
  };

  const navigateTo = (screen, params) => {
    onClose();
    Keyboard.dismiss();
    navigation.navigate(screen, params);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity 
        activeOpacity={1} 
        onPress={onClose} 
        style={styles.backdrop}
      >
        <TouchableOpacity activeOpacity={1} style={styles.cardContainer}>
          <GlassCard style={styles.card}>
            {/* Header / Input Row */}
            <View style={styles.inputRow}>
              <Feather name="search" size={18} color="#94A3B8" style={{ marginRight: 10 }} />
              <TextInput
                style={styles.input}
                placeholder="Search rides, hostels, books, tech... (⌘K)"
                placeholderTextColor="#94A3B8"
                value={query}
                onChangeText={handleQueryChange}
                autoFocus
                returnKeyType="search"
              />
              {query.length > 0 && (
                <TouchableOpacity onPress={() => handleQueryChange('')} style={{ padding: 4 }}>
                  <Feather name="x" size={16} color="#64748B" />
                </TouchableOpacity>
              )}
            </View>

            {/* Content List */}
            <ScrollView 
              style={styles.scrollArea} 
              keyboardShouldPersistTaps="handled" 
              showsVerticalScrollIndicator={false}
            >
              {loading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="small" color="#181A1F" />
                  <Text style={styles.loadingText}>Searching across campus...</Text>
                </View>
              ) : !query.trim() ? (
                <View style={styles.shortcutsBox}>
                  <Text style={styles.sectionHeader}>Quick Actions</Text>
                  {QUICK_SHORTCUTS.map(sc => (
                    <TouchableOpacity
                      key={sc.screen}
                      style={styles.shortcutRow}
                      onPress={() => navigateTo(sc.screen)}
                    >
                      <View style={styles.shortcutIconWrap}>
                        <Feather name={sc.icon} size={15} color="#181A1F" />
                      </View>
                      <Text style={styles.shortcutLabel}>{sc.label}</Text>
                      <Feather name="arrow-right" size={14} color="#94A3B8" />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : results ? (
                <View style={styles.resultsBox}>
                  {/* Rides */}
                  {results.rides && results.rides.length > 0 && (
                    <View style={styles.moduleGroup}>
                      <Text style={styles.sectionHeader}>🚗 Rides</Text>
                      {results.rides.map(r => (
                        <TouchableOpacity
                          key={r._id}
                          style={styles.resultItem}
                          onPress={() => navigateTo('RideDetail', { id: r._id })}
                        >
                          <Feather name="navigation" size={15} color="#2563EB" style={{ marginRight: 10 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.resultTitle} numberOfLines={1}>
                              {r.from?.address || r.from} ➔ {r.to?.address || r.to}
                            </Text>
                            <Text style={styles.resultSub}>{r.time} · PKR {r.fare}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  {/* Hostels */}
                  {results.hostels && results.hostels.length > 0 && (
                    <View style={styles.moduleGroup}>
                      <Text style={styles.sectionHeader}>🏠 Hostels</Text>
                      {results.hostels.map(h => (
                        <TouchableOpacity
                          key={h._id}
                          style={styles.resultItem}
                          onPress={() => navigateTo('HostelDetail', { id: h._id })}
                        >
                          <Feather name="home" size={15} color="#10B981" style={{ marginRight: 10 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.resultTitle} numberOfLines={1}>{h.name}</Text>
                            <Text style={styles.resultSub}>{h.address} · PKR {h.pricePerMonth}/mo</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  {/* Books */}
                  {results.books && results.books.length > 0 && (
                    <View style={styles.moduleGroup}>
                      <Text style={styles.sectionHeader}>📚 Books</Text>
                      {results.books.map(b => (
                        <TouchableOpacity
                          key={b._id}
                          style={styles.resultItem}
                          onPress={() => navigateTo('BookDetail', { id: b._id })}
                        >
                          <Feather name="book" size={15} color="#8B5CF6" style={{ marginRight: 10 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.resultTitle} numberOfLines={1}>{b.title}</Text>
                            <Text style={styles.resultSub}>{b.author} · {b.exchangeOnly ? 'Exchange' : `PKR ${b.price}`}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  {/* Tech */}
                  {results.tech && results.tech.length > 0 && (
                    <View style={styles.moduleGroup}>
                      <Text style={styles.sectionHeader}>💻 Tech</Text>
                      {results.tech.map(t => (
                        <TouchableOpacity
                          key={t._id}
                          style={styles.resultItem}
                          onPress={() => navigateTo('TechItemDetail', { id: t._id })}
                        >
                          <Feather name="cpu" size={15} color="#F59E0B" style={{ marginRight: 10 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.resultTitle} numberOfLines={1}>{t.name}</Text>
                            <Text style={styles.resultSub}>{t.category} · PKR {t.price}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  {(!results.rides?.length && !results.hostels?.length && !results.books?.length && !results.tech?.length) && (
                    <View style={styles.emptyResults}>
                      <Feather name="search" size={32} color="#CBD5E1" />
                      <Text style={styles.emptyTitle}>No matching listings</Text>
                      <Text style={styles.emptySub}>Try searching with a different keyword or location</Text>
                    </View>
                  )}
                </View>
              ) : null}
            </ScrollView>
          </GlassCard>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  cardContainer: {
    maxHeight: '80%',
    width: '100%',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    paddingVertical: 4,
  },
  scrollArea: {
    marginTop: 10,
    maxHeight: 400,
  },
  loadingBox: {
    paddingVertical: 30,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  shortcutsBox: {
    paddingVertical: 6,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 6,
  },
  shortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  shortcutIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  shortcutLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  resultsBox: {
    paddingVertical: 6,
  },
  moduleGroup: {
    marginBottom: 14,
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    marginBottom: 6,
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  resultSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  emptyResults: {
    paddingVertical: 36,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
    marginTop: 6,
  },
  emptySub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    paddingHorizontal: 20,
  },
});
