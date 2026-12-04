import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PrimaryButton, SecondaryButton } from './Buttons';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

interface DatePickerModalProps {
  visible: boolean;
  mode: 'dob' | 'future';
  initialValue?: string;
  maxDaysAhead?: number;
  title?: string;
  onClose: () => void;
  onSelect: (formattedMmDdYyyy: string, computedAge?: number) => void;
}

function parseInitial(val?: string, mode: 'dob' | 'future' = 'dob') {
  const now = new Date();
  if (val) {
    const m = val.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) {
      return {
        month: Math.max(0, Math.min(11, Number(m[1]) - 1)),
        day: Math.max(1, Math.min(31, Number(m[2]))),
        year: Number(m[3]),
      };
    }
  }
  return mode === 'dob'
    ? { month: 0, day: 15, year: now.getFullYear() - 22 }
    : { month: now.getMonth(), day: now.getDate(), year: now.getFullYear() };
}

export function DatePickerModal({
  visible,
  mode,
  initialValue,
  maxDaysAhead,
  title,
  onClose,
  onSelect,
}: DatePickerModalProps) {
  const parsed = parseInitial(initialValue, mode);
  const now = useMemo(() => new Date(), []);
  const startOfToday = useMemo(
    () => new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
    [now],
  );
  const maxFutureMs = useMemo(() => {
    if (mode !== 'future' || !maxDaysAhead) return null;
    return startOfToday + maxDaysAhead * 24 * 60 * 60 * 1000;
  }, [mode, maxDaysAhead, startOfToday]);

  const maxDobYear = now.getFullYear() - 18;
  const minDobYear = now.getFullYear() - 80;

  const [year, setYear] = useState(parsed.year);
  const [month, setMonth] = useState(parsed.month);
  const [day, setDay] = useState(parsed.day);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);

  const years = useMemo(() => {
    const list: number[] = [];
    if (mode === 'dob') {
      for (let y = maxDobYear; y >= minDobYear; y--) list.push(y);
    } else {
      const maxY = maxFutureMs ? new Date(maxFutureMs).getFullYear() : now.getFullYear() + 2;
      for (let y = now.getFullYear(); y <= maxY; y++) list.push(y);
    }
    return list;
  }, [mode, maxDobYear, minDobYear, maxFutureMs, now]);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  const safeDay = Math.min(day, daysInMonth);

  const isCellDisabled = (cell: number | null) => {
    if (cell === null) return true;
    if (mode !== 'future') return false;
    const cellTs = new Date(year, month, cell).getTime();
    if (cellTs < startOfToday) return true;
    if (maxFutureMs !== null && cellTs > maxFutureMs) return true;
    return false;
  };

  const cells = useMemo(() => {
    const arr: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) arr.push(d);
    while (arr.length % 7 !== 0) arr.push(null);
    return arr;
  }, [firstWeekday, daysInMonth]);

  const changeMonth = (delta: number) => {
    let nextM = month + delta;
    let nextY = year;
    if (nextM < 0) {
      nextM = 11;
      nextY -= 1;
    } else if (nextM > 11) {
      nextM = 0;
      nextY += 1;
    }
    if (mode === 'dob' && (nextY > maxDobYear || nextY < minDobYear)) return;
    if (mode === 'future') {
      if (nextY < now.getFullYear() || (nextY === now.getFullYear() && nextM < now.getMonth())) {
        return;
      }
      if (maxFutureMs !== null) {
        const firstOfNextMonth = new Date(nextY, nextM, 1).getTime();
        if (firstOfNextMonth > maxFutureMs) return;
      }
    }
    setMonth(nextM);
    setYear(nextY);
  };

  const computeAge = (y: number, m: number, d: number) => {
    let age = now.getFullYear() - y;
    const md = now.getMonth() - m;
    if (md < 0 || (md === 0 && now.getDate() < d)) age--;
    return age;
  };

  const selectedDateObj = new Date(year, month, safeDay);
  const fullDayLabel = `${WEEKDAYS[selectedDateObj.getDay()]}, ${safeDay} ${SHORT_MONTHS[month]} ${year}`;

  const handleConfirm = () => {
    if (isCellDisabled(safeDay)) return;
    const mm = String(month + 1).padStart(2, '0');
    const dd = String(safeDay).padStart(2, '0');
    const formatted = `${mm}/${dd}/${year}`;
    const age = computeAge(year, month, safeDay);
    onSelect(formatted, age);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {title || (mode === 'dob' ? 'Select Date of Birth' : 'Select Date')}
            </Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={Colors.textPrimary} />
            </Pressable>
          </View>

          {/* Full Day + Date + Month + Year Preview */}
          <View style={styles.selectedDateBanner}>
            <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
            <Text style={styles.selectedDateText}>{fullDayLabel}</Text>
          </View>

          {/* Month + Year Switcher */}
          <View style={styles.monthBar}>
            <Pressable onPress={() => changeMonth(-1)} style={styles.navBtn}>
              <Ionicons name="chevron-back" size={18} color={Colors.textPrimary} />
            </Pressable>

            <Pressable
              onPress={() => setYearPickerOpen((v) => !v)}
              style={styles.monthYearBtn}
            >
              <Text style={styles.monthYearText}>
                {MONTHS[month]} {year}
              </Text>
              <Ionicons
                name={yearPickerOpen ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={Colors.primary}
              />
            </Pressable>

            <Pressable onPress={() => changeMonth(1)} style={styles.navBtn}>
              <Ionicons name="chevron-forward" size={18} color={Colors.textPrimary} />
            </Pressable>
          </View>

          {yearPickerOpen ? (
            <ScrollView style={styles.yearGridScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.yearGrid}>
                {years.map((y) => (
                  <Pressable
                    key={y}
                    onPress={() => {
                      setYear(y);
                      setYearPickerOpen(false);
                    }}
                    style={[styles.yearPill, y === year && styles.yearPillActive]}
                  >
                    <Text
                      style={[
                        styles.yearPillText,
                        y === year && styles.yearPillTextActive,
                      ]}
                    >
                      {y}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          ) : (
            <>
              <View style={styles.weekRow}>
                {WEEKDAYS.map((w) => (
                  <Text key={w} style={styles.weekDay}>
                    {w}
                  </Text>
                ))}
              </View>

              <View style={styles.daysGrid}>
                {cells.map((cell, idx) => {
                  const disabled = isCellDisabled(cell);
                  const selected = cell === safeDay && !disabled;
                  return (
                    <Pressable
                      key={idx}
                      disabled={disabled}
                      onPress={() => cell !== null && !disabled && setDay(cell)}
                      style={styles.dayCell}
                    >
                      {cell !== null ? (
                        <View
                          style={[
                            styles.dayCircle,
                            selected && styles.dayCircleSelected,
                          ]}
                        >
                          <Text
                            style={[
                              styles.dayText,
                              disabled && styles.dayTextDisabled,
                              selected && styles.dayTextSelected,
                            ]}
                          >
                            {cell}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}

          {mode === 'dob' ? (
            <Text style={styles.ageHint}>
              Selected age: {computeAge(year, month, safeDay)} years old
            </Text>
          ) : maxDaysAhead ? (
            <Text style={styles.ageHint}>
              Schedule up to 1.5 months ({maxDaysAhead} days) ahead
            </Text>
          ) : null}

          <View style={styles.footerRow}>
            <SecondaryButton title="Cancel" onPress={onClose} compact style={{ flex: 1 }} />
            <PrimaryButton
              title="Done"
              onPress={handleConfirm}
              disabled={isCellDisabled(safeDay)}
              compact
              style={{ flex: 1 }}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    ...Shadows.elevated,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  title: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  selectedDateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.surfaceTinted,
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    marginBottom: Spacing.sm,
  },
  selectedDateText: {
    ...Typography.bodyMedium,
    fontWeight: '700',
    color: Colors.primary,
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthYearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceTinted,
  },
  monthYearText: {
    ...Typography.bodyMedium,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekDay: {
    flex: 1,
    textAlign: 'center',
    ...Typography.captionBold,
    color: Colors.textSecondary,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.285%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleSelected: {
    backgroundColor: Colors.primary,
  },
  dayText: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
    includeFontPadding: false,
    color: Colors.textPrimary,
  },
  dayTextDisabled: {
    color: Colors.disabled,
  },
  dayTextSelected: {
    color: Colors.textOnPrimary,
    fontWeight: '700',
  },
  yearGridScroll: {
    maxHeight: 220,
    marginBottom: Spacing.sm,
  },
  yearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    justifyContent: 'center',
  },
  yearPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  yearPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  yearPillText: {
    ...Typography.label,
    color: Colors.textPrimary,
  },
  yearPillTextActive: {
    color: Colors.textOnPrimary,
  },
  ageHint: {
    ...Typography.captionBold,
    color: Colors.primary,
    textAlign: 'center',
    marginTop: Spacing.sm,
  },
  footerRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
});
