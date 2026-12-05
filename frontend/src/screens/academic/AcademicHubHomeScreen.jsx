import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';
import ExpandableFAB from '../../components/animated/ExpandableFAB';

export default function AcademicHubHomeScreen({ navigation }) {
  const { colors: activeColors } = useTheme();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ fypCount: 0, codingCount: 0, resourceCount: 0 });
  const [activity, setActivity] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    try {
      await fetchWithCache(
        'academic:stats',
        async () => {
          const res = await api.get('/academic/stats');
          return {
            stats: {
              fypCount: res.data.fypCount,
              codingCount: res.data.codingCount,
              resourceCount: res.data.resourceCount,
            },
            activity: res.data.recentActivity || [],
          };
        },
        {
          onData: (cached) => {
            if (cached?.stats) setStats(cached.stats);
            if (cached?.activity) setActivity(cached.activity);
            setLoading(false);
          },
        }
      );
    } catch (err) {
      console.error('Error fetching academic hub home data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const renderActivityIcon = (type) => {
    switch (type) {
      case 'fyp': return <Feather name="layers" size={18} color="#3B82F6" />;
      case 'coding': return <Feather name="code" size={18} color="#8B5CF6" />;
      case 'resource': return <Feather name="book-open" size={18} color="#F59E0B" />;
      default: return <Feather name="bell" size={18} color={colors.primary} />;
    }
  };

  const handleActivityPress = (item) => {
    if (item.activityType === 'fyp') {
      navigation.navigate('FYPPostDetail', { id: item._id });
    } else if (item.activityType === 'coding') {
      navigation.navigate('QuestionDetail', { id: item._id });
    } else if (item.activityType === 'resource') {
      navigation.navigate('ResourceDetail', { id: item._id });
    }
  };

  const fabActions = [
    { 
      icon: <Feather name="file-plus" size={18} color="#FFF" />, 
      onPress: () => navigation.navigate('UploadResource') 
    },
    { 
      icon: <Feather name="code" size={18} color="#FFF" />, 
      onPress: () => navigation.navigate('AskQuestion') 
    },
    { 
      icon: <Feather name="plus-circle" size={18} color="#FFF" />, 
      onPress: () => navigation.navigate('CreateFYPPost') 
    }
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity 
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTab')} 
          style={styles.backBtn}
          hitSlop={10}
        >
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Academic Hub</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={activeColors.primary} />
        </View>
      ) : (
        <ScrollView 
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColors.primary} />}
        >
          {/* Staggered Section Cards */}
          <View style={styles.cardsContainer}>
            {/* FYP Board */}
            <TouchableOpacity 
              activeOpacity={0.9} 
              onPress={() => navigation.navigate('FYPBoard')}
            >
              <LinearGradient 
                colors={['#3B82F6', '#1D4ED8']} 
                style={styles.sectionCard}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <View style={styles.cardInfo}>
                  <View style={styles.cardIconBox}>
                    <Feather name="layers" size={24} color="#FFF" />
                  </View>
                  <View>
                    <Text style={styles.cardTitle}>FYP Discussion Board</Text>
                    <Text style={styles.cardSubtitle}>Active: {stats.fypCount} posts</Text>
                  </View>
                </View>
                <Feather name="chevron-right" size={20} color="#fff" />
              </LinearGradient>
            </TouchableOpacity>

            {/* Coding Help */}
            <TouchableOpacity 
              activeOpacity={0.9} 
              onPress={() => navigation.navigate('CodingHelp')}
            >
              <LinearGradient 
                colors={['#8B5CF6', '#6D28D9']} 
                style={styles.sectionCard}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <View style={styles.cardInfo}>
                  <View style={styles.cardIconBox}>
                    <Feather name="code" size={24} color="#FFF" />
                  </View>
                  <View>
                    <Text style={styles.cardTitle}>Coding Help Forum</Text>
                    <Text style={styles.cardSubtitle}>Active: {stats.codingCount} questions</Text>
                  </View>
                </View>
                <Feather name="chevron-right" size={20} color="#fff" />
              </LinearGradient>
            </TouchableOpacity>

            {/* Exam Prep */}
            <TouchableOpacity 
              activeOpacity={0.9} 
              onPress={() => navigation.navigate('ExamPrep')}
            >
              <LinearGradient 
                colors={['#F59E0B', '#D97706']} 
                style={styles.sectionCard}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <View style={styles.cardInfo}>
                  <View style={styles.cardIconBox}>
                    <Feather name="book-open" size={24} color="#FFF" />
                  </View>
                  <View>
                    <Text style={styles.cardTitle}>Exam Prep & Resources</Text>
                    <Text style={styles.cardSubtitle}>Active: {stats.resourceCount} resources</Text>
                  </View>
                </View>
                <Feather name="chevron-right" size={20} color="#fff" />
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* Recent Activity Feed */}
          <Text style={[styles.sectionHeader, { color: activeColors.text }]}>Recent Activity</Text>
          {activity.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>No recent activity found.</Text>
            </View>
          ) : (
            activity.map((item) => (
              <TouchableOpacity 
                key={item._id} 
                style={[styles.activityItem, { backgroundColor: activeColors.card, borderColor: activeColors.border }]} 
                onPress={() => handleActivityPress(item)}
                activeOpacity={0.7}
              >
                <View style={[styles.activityIconBg, { backgroundColor: activeColors.surfaceAlt }]}>
                  {renderActivityIcon(item.activityType)}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.activityTitle, { color: activeColors.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.activityMeta, { color: activeColors.textSecondary }]}>
                    By {item.author?.name || item.uploader?.name || 'Anonymous'} • {item.activityType.toUpperCase()}
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={activeColors.textSecondary} />
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}

      {/* Expandable FAB */}
      <ExpandableFAB actions={fabActions} mainIcon="+" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    padding: spacing.base, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: spacing.base, paddingBottom: 100 },
  cardsContainer: { gap: spacing.base, marginBottom: spacing.xl },
  sectionCard: { 
    height: 120, 
    borderRadius: radii.lg, 
    padding: spacing.lg, 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between',
    ...shadows.card 
  },
  cardInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardIconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  cardEmoji: { fontSize: 32 },
  cardTitle: { ...typography.h4, color: '#fff', fontWeight: '700' },
  cardSubtitle: { ...typography.bodySmall, color: 'rgba(255, 255, 255, 0.8)', marginTop: 4 },
  sectionHeader: { ...typography.h3, color: colors.text, fontWeight: '700', marginBottom: spacing.base },
  emptyContainer: { padding: spacing.xl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...typography.body, color: colors.textSecondary },
  activityItem: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.base, 
    padding: spacing.base, 
    backgroundColor: colors.surface, 
    borderRadius: radii.md, 
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card 
  },
  activityIconBg: { 
    width: 40, 
    height: 40, 
    borderRadius: radii.full, 
    backgroundColor: colors.backgroundAlt, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  activityIcon: { fontSize: 20 },
  activityTitle: { ...typography.body, fontWeight: '600', color: colors.text },
  activityMeta: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 }
});
