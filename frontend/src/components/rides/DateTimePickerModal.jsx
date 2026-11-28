import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Platform,
  TouchableWithoutFeedback,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import GlassCard from '../glass/GlassCard';
import AnimatedButton from '../animated/AnimatedButton';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const QUICK_TIME_PRESETS = [
  '08:00 AM',
  '08:30 AM',
  '09:00 AM',
  '01:30 PM',
  '03:30 PM',
  '04:30 PM',
  '05:00 PM',
];

export default function DateTimePickerModal({
  visible,
  mode = 'date', // 'date' | 'time'
  currentValue = '',
  onClose,
  onConfirm,
}) {
  const insets = useSafeAreaInsets();

  // Date picker state
  const [selectedDateStr, setSelectedDateStr] = useState('');
  const [activeMonthOffset, setActiveMonthOffset] = useState(0); // 0 = current month, 1 = next month

  // Time picker state
  const [selectedHour, setSelectedHour] = useState('08');
  const [selectedMinute, setSelectedMinute] = useState('30');
  const [selectedPeriod, setSelectedPeriod] = useState('AM');

  useEffect(() => {
    if (visible) {
      if (mode === 'date') {
        if (currentValue && !isNaN(new Date(currentValue).getTime())) {
          setSelectedDateStr(currentValue);
        } else {
          const today = new Date();
          const yyyy = today.getFullYear();
          const mm = String(today.getMonth() + 1).padStart(2, '0');
          const dd = String(today.getDate()).padStart(2, '0');
          setSelectedDateStr(`${yyyy}-${mm}-${dd}`);
        }
      } else {
        if (currentValue && currentValue.includes(':')) {
          const [timePart, periodPart] = currentValue.split(' ');
          const [h, m] = timePart.split(':');
          setSelectedHour(h.padStart(2, '0'));
          setSelectedMinute(m.padStart(2, '0'));
          setSelectedPeriod(periodPart || 'AM');
        } else {
          setSelectedHour('08');
          setSelectedMinute('30');
          setSelectedPeriod('AM');
        }
      }
    }
  }, [visible, mode, currentValue]);

  // Generate calendar days for selected month
  const calendarData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const targetDate = new Date(today.getFullYear(), today.getMonth() + activeMonthOffset, 1);
    const monthName = targetDate.toLocaleString('default', { month: 'long', year: 'numeric' });
    const year = targetDate.getFullYear();
    const month = targetDate.getMonth();

    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 = Sun
    const totalDays = new Date(year, month + 1, 0).getDate();

    const days = [];
    // Padding before 1st day
    for (let i = 0; i < firstDayIndex; i++) {
      days.push(null);
    }
    // Month days
    for (let d = 1; d <= totalDays; d++) {
      const dateObj = new Date(year, month, d);
      dateObj.setHours(0, 0, 0, 0);
      const isPast = dateObj < today;
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      days.push({
        day: d,
        dateStr,
        isPast,
        isToday: dateObj.getTime() === today.getTime(),
      });
    }

    return { monthName, days };
  }, [activeMonthOffset]);

  const handleSelectQuickDate = (offsetDays) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setSelectedDateStr(`${yyyy}-${mm}-${dd}`);
  };

  const handleConfirm = () => {
    if (mode === 'date') {
      onConfirm(selectedDateStr);
    } else {
      onConfirm(`${selectedHour}:${selectedMinute} ${selectedPeriod}`);
    }
    onClose();
  };

  const formattedSelectedTime = `${selectedHour}:${selectedMinute} ${selectedPeriod}`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={StyleSheet.absoluteFillObject} />
        </TouchableWithoutFeedback>

        <View
          style={[
            styles.bottomSheet,
            {
              paddingBottom: Math.max(insets.bottom, spacing.base),
              maxHeight: SCREEN_HEIGHT * 0.85,
            },
          ]}
        >
          <GlassCard style={styles.sheetCard}>
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Feather
                  name={mode === 'date' ? 'calendar' : 'clock'}
                  size={20}
                  color={colors.primary}
                />
                <Text style={styles.headerTitle}>
                  {mode === 'date' ? 'Select Ride Date' : 'Select Departure Time'}
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Feather name="x" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.scrollableContent}
              contentContainerStyle={{ paddingBottom: spacing.base }}
              showsVerticalScrollIndicator={false}
            >
              {mode === 'date' ? (
                <>
                  {/* Quick Pick Chips */}
                  <View style={styles.quickPickRow}>
                    <TouchableOpacity
                      style={[
                        styles.quickChip,
                        selectedDateStr === calendarData.days.find((d) => d?.isToday)?.dateStr &&
                          styles.quickChipActive,
                      ]}
                      onPress={() => handleSelectQuickDate(0)}
                    >
                      <Text style={styles.quickChipText}>Today</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.quickChip}
                      onPress={() => handleSelectQuickDate(1)}
                    >
                      <Text style={styles.quickChipText}>Tomorrow</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.quickChip}
                      onPress={() => handleSelectQuickDate(2)}
                    >
                      <Text style={styles.quickChipText}>In 2 Days</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Month Navigation */}
                  <View style={styles.monthNavRow}>
                    <TouchableOpacity
                      disabled={activeMonthOffset === 0}
                      onPress={() => setActiveMonthOffset(activeMonthOffset - 1)}
                      style={[styles.navArrow, activeMonthOffset === 0 && { opacity: 0.3 }]}
                    >
                      <Feather name="chevron-left" size={20} color={colors.text} />
                    </TouchableOpacity>

                    <Text style={styles.monthNavTitle}>{calendarData.monthName}</Text>

                    <TouchableOpacity
                      disabled={activeMonthOffset >= 2}
                      onPress={() => setActiveMonthOffset(activeMonthOffset + 1)}
                      style={[styles.navArrow, activeMonthOffset >= 2 && { opacity: 0.3 }]}
                    >
                      <Feather name="chevron-right" size={20} color={colors.text} />
                    </TouchableOpacity>
                  </View>

                  {/* Day Names Row */}
                  <View style={styles.weekHeader}>
                    {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((w, idx) => (
                      <Text key={idx} style={styles.weekHeaderText}>
                        {w}
                      </Text>
                    ))}
                  </View>

                  {/* Calendar Grid */}
                  <View style={styles.calendarGrid}>
                    {calendarData.days.map((item, idx) => {
                      if (!item) {
                        return <View key={idx} style={styles.emptyDayCell} />;
                      }
                      const isSelected = item.dateStr === selectedDateStr;

                      return (
                        <TouchableOpacity
                          key={idx}
                          disabled={item.isPast}
                          onPress={() => setSelectedDateStr(item.dateStr)}
                          style={[
                            styles.dayCell,
                            item.isPast && styles.dayCellDisabled,
                            isSelected && styles.dayCellSelected,
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.dayText,
                              item.isPast && styles.dayTextDisabled,
                              item.isToday && styles.dayTextToday,
                              isSelected && styles.dayTextSelected,
                            ]}
                          >
                            {item.day}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  {/* Quick Time Presets */}
                  <Text style={styles.sectionLabel}>Popular Campus Times</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.timePresetsRow}
                  >
                    {QUICK_TIME_PRESETS.map((t, idx) => (
                      <TouchableOpacity
                        key={idx}
                        style={[
                          styles.timePresetChip,
                          formattedSelectedTime === t && styles.timePresetChipActive,
                        ]}
                        onPress={() => {
                          const [tp, pp] = t.split(' ');
                          const [hh, mm] = tp.split(':');
                          setSelectedHour(hh);
                          setSelectedMinute(mm);
                          setSelectedPeriod(pp);
                        }}
                      >
                        <Text
                          style={[
                            styles.timePresetText,
                            formattedSelectedTime === t && styles.timePresetTextActive,
                          ]}
                        >
                          {t}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  {/* Custom Time Selector */}
                  <Text style={[styles.sectionLabel, { marginTop: spacing.base }]}>
                    Custom Time
                  </Text>
                  <View style={styles.customTimeContainer}>
                    {/* Hours */}
                    <View style={styles.timeColumn}>
                      <Text style={styles.timeColumnHeader}>Hour</Text>
                      <ScrollView style={styles.timeScrollColumn} showsVerticalScrollIndicator={false}>
                        {['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((h) => (
                          <TouchableOpacity
                            key={h}
                            onPress={() => setSelectedHour(h)}
                            style={[
                              styles.timeValuePill,
                              selectedHour === h && styles.timeValuePillActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeValueText,
                                selectedHour === h && styles.timeValueTextActive,
                              ]}
                            >
                              {h}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>

                    <Text style={styles.timeColon}>:</Text>

                    {/* Minutes */}
                    <View style={styles.timeColumn}>
                      <Text style={styles.timeColumnHeader}>Minute</Text>
                      <ScrollView style={styles.timeScrollColumn} showsVerticalScrollIndicator={false}>
                        {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map((m) => (
                          <TouchableOpacity
                            key={m}
                            onPress={() => setSelectedMinute(m)}
                            style={[
                              styles.timeValuePill,
                              selectedMinute === m && styles.timeValuePillActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeValueText,
                                selectedMinute === m && styles.timeValueTextActive,
                              ]}
                            >
                              {m}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>

                    {/* AM / PM Toggle */}
                    <View style={styles.periodColumn}>
                      <Text style={styles.timeColumnHeader}>Period</Text>
                      <View style={styles.periodToggleBox}>
                        <TouchableOpacity
                          onPress={() => setSelectedPeriod('AM')}
                          style={[
                            styles.periodBtn,
                            selectedPeriod === 'AM' && styles.periodBtnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.periodBtnText,
                              selectedPeriod === 'AM' && styles.periodBtnTextActive,
                            ]}
                          >
                            AM
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => setSelectedPeriod('PM')}
                          style={[
                            styles.periodBtn,
                            selectedPeriod === 'PM' && styles.periodBtnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.periodBtnText,
                              selectedPeriod === 'PM' && styles.periodBtnTextActive,
                            ]}
                          >
                            PM
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </>
              )}
            </ScrollView>

            {/* Bottom Confirm Action */}
            <View style={styles.confirmRow}>
              <AnimatedButton
                title={`Confirm ${mode === 'date' ? selectedDateStr : formattedSelectedTime}`}
                variant="primary"
                onPress={handleConfirm}
                style={{ width: '100%' }}
              />
            </View>
          </GlassCard>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    width: '100%',
  },
  sheetCard: {
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    padding: spacing.base,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    ...shadows.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  headerTitle: {
    ...typography.bodyLarge,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  closeBtn: {
    padding: spacing.xs,
  },
  scrollableContent: {
    marginTop: spacing.sm,
    maxHeight: 340,
  },
  quickPickRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.base,
  },
  quickChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  quickChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryLight,
  },
  quickChipText: {
    ...typography.bodySmall,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  monthNavTitle: {
    ...typography.body,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  navArrow: {
    padding: spacing.xs,
  },
  weekHeader: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 6,
  },
  weekHeaderText: {
    width: 42,
    textAlign: 'center',
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  dayCell: {
    width: (SCREEN_WIDTH - 50) / 7,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    marginVertical: 2,
  },
  emptyDayCell: {
    width: (SCREEN_WIDTH - 50) / 7,
    height: 42,
  },
  dayCellSelected: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
  },
  dayCellDisabled: {
    opacity: 0.25,
  },
  dayText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  dayTextDisabled: {
    color: colors.textTertiary,
  },
  dayTextToday: {
    color: colors.accent,
    fontWeight: '800',
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  sectionLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.xs,
  },
  timePresetsRow: {
    gap: spacing.sm,
    paddingVertical: 4,
    marginBottom: spacing.sm,
  },
  timePresetChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  timePresetChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryLight,
  },
  timePresetText: {
    ...typography.bodySmall,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  timePresetTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  customTimeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: 180,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: radii.lg,
    padding: spacing.sm,
  },
  timeColumn: {
    alignItems: 'center',
    width: 60,
  },
  periodColumn: {
    alignItems: 'center',
    width: 75,
  },
  timeColumnHeader: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: 6,
    fontWeight: '700',
  },
  timeScrollColumn: {
    height: 130,
  },
  timeValuePill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radii.sm,
    marginVertical: 3,
    alignItems: 'center',
  },
  timeValuePillActive: {
    backgroundColor: colors.primary,
  },
  timeValueText: {
    ...typography.bodyLarge,
    color: '#E2E8F0',
    fontWeight: '600',
  },
  timeValueTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  timeColon: {
    ...typography.h2,
    color: '#FFFFFF',
    fontWeight: '700',
    marginTop: 18,
  },
  periodToggleBox: {
    gap: spacing.xs,
    marginTop: 6,
  },
  periodBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  periodBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  periodBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  periodBtnTextActive: {
    color: '#FFFFFF',
  },
  confirmRow: {
    marginTop: spacing.base,
  },
});
