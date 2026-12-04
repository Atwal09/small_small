import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PrimaryButton, SecondaryButton } from './Buttons';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

const ITEM_HEIGHT = 40;
const WHEEL_HEIGHT = ITEM_HEIGHT * 5;
const WHEEL_PADDING = ITEM_HEIGHT * 2;

interface SpinnerColumnProps<T extends string | number> {
  label: string;
  options: T[];
  selectedValue: T;
  formatLabel?: (v: T) => string;
  isOptionDisabled?: (v: T) => boolean;
  onChange: (v: T) => void;
}

function SpinnerColumn<T extends string | number>({
  label,
  options,
  selectedValue,
  formatLabel,
  isOptionDisabled,
  onChange,
}: SpinnerColumnProps<T>) {
  const scrollRef = useRef<any>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  const selectedIdx = Math.max(0, options.indexOf(selectedValue));

  useEffect(() => {
    const targetY = selectedIdx * ITEM_HEIGHT;
    scrollRef.current?.scrollTo?.({ y: targetY, animated: false });
  }, [selectedIdx, options.length]);

  const snapToIndex = (rawIdx: number) => {
    if (options.length === 0) return;
    let clamped = Math.max(0, Math.min(options.length - 1, rawIdx));
    if (isOptionDisabled && isOptionDisabled(options[clamped])) {
      const nextValid = options.findIndex((o, idx) => idx >= clamped && !isOptionDisabled(o));
      const prevValid = options.findIndex((o) => !isOptionDisabled(o));
      clamped = nextValid >= 0 ? nextValid : prevValid >= 0 ? prevValid : clamped;
    }
    const val = options[clamped];
    if (val !== undefined) {
      onChange(val);
      scrollRef.current?.scrollTo?.({ y: clamped * ITEM_HEIGHT, animated: true });
    }
  };

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = e.nativeEvent.contentOffset.y;
    const idx = Math.round(offsetY / ITEM_HEIGHT);
    snapToIndex(idx);
  };

  return (
    <View style={styles.columnBox}>
      <Text style={styles.colLabel}>{label}</Text>
      <View style={styles.spinnerFrame}>
        <View pointerEvents="none" style={styles.centerHighlightBand} />
        <Animated.ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM_HEIGHT}
          decelerationRate="fast"
          bounces={false}
          contentContainerStyle={{ paddingVertical: WHEEL_PADDING }}
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: true },
          )}
          onMomentumScrollEnd={handleMomentumEnd}
          onScrollEndDrag={(e) => {
            if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) {
              handleMomentumEnd(e);
            }
          }}
        >
          {options.map((item, idx) => {
            const centerOffset = idx * ITEM_HEIGHT;
            const scale = scrollY.interpolate({
              inputRange: [
                centerOffset - ITEM_HEIGHT * 2,
                centerOffset - ITEM_HEIGHT,
                centerOffset,
                centerOffset + ITEM_HEIGHT,
                centerOffset + ITEM_HEIGHT * 2,
              ],
              outputRange: [0.8, 0.9, 1.12, 0.9, 0.8],
              extrapolate: 'clamp',
            });
            const opacity = scrollY.interpolate({
              inputRange: [
                centerOffset - ITEM_HEIGHT * 2,
                centerOffset - ITEM_HEIGHT,
                centerOffset,
                centerOffset + ITEM_HEIGHT,
                centerOffset + ITEM_HEIGHT * 2,
              ],
              outputRange: [0.3, 0.6, 1, 0.6, 0.3],
              extrapolate: 'clamp',
            });

            const disabled = isOptionDisabled ? isOptionDisabled(item) : false;
            const active = item === selectedValue && !disabled;

            return (
              <Pressable
                key={String(item)}
                disabled={disabled}
                onPress={() => snapToIndex(idx)}
                style={styles.spinnerItem}
              >
                <Animated.Text
                  style={[
                    styles.wheelText,
                    { transform: [{ scale }], opacity: disabled ? 0.22 : opacity },
                    active && styles.wheelTextActive,
                    disabled && styles.wheelTextDisabled,
                  ]}
                >
                  {formatLabel ? formatLabel(item) : String(item)}
                </Animated.Text>
              </Pressable>
            );
          })}
        </Animated.ScrollView>
      </View>
    </View>
  );
}

const FEET_OPTIONS = [4, 5, 6, 7];
const INCH_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

interface HeightPickerModalProps {
  visible: boolean;
  initialValue?: string;
  onClose: () => void;
  onSelect: (formattedHeight: string) => void;
}

export function HeightPickerModal({
  visible,
  initialValue,
  onClose,
  onSelect,
}: HeightPickerModalProps) {
  const match = initialValue?.match(/(\d)\s*'\s*(\d{1,2})/);
  const [feet, setFeet] = useState(match ? Number(match[1]) : 5);
  const [inches, setInches] = useState(match ? Number(match[2]) : 6);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>Select Height</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={Colors.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.previewValue}>
            {feet}&apos; {inches}&quot;
          </Text>

          <View style={styles.columnsRow}>
            <SpinnerColumn
              label="Feet"
              options={FEET_OPTIONS}
              selectedValue={feet}
              formatLabel={(f) => `${f} ft`}
              onChange={setFeet}
            />
            <SpinnerColumn
              label="Inches"
              options={INCH_OPTIONS}
              selectedValue={inches}
              formatLabel={(inc) => `${inc} in`}
              onChange={setInches}
            />
          </View>

          <View style={styles.footerRow}>
            <SecondaryButton title="Cancel" onPress={onClose} compact style={{ flex: 1 }} />
            <PrimaryButton
              title="Done"
              onPress={() => {
                onSelect(`${feet}' ${inches}"`);
                onClose();
              }}
              compact
              style={{ flex: 1 }}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const HOURS = ['12', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'];
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const MERIDIEMS = ['AM', 'PM'];

function toMinutes24(hour12: string, min: string, mer: string): number {
  const hNum = Number(hour12) % 12;
  const h24 = mer === 'PM' ? hNum + 12 : hNum;
  return h24 * 60 + Number(min);
}

interface TimePickerModalProps {
  visible: boolean;
  initialValue?: string;
  selectedDateMmDdYyyy?: string;
  onClose: () => void;
  onSelect: (formattedTime: string) => void;
}

export function TimePickerModal({
  visible,
  initialValue,
  selectedDateMmDdYyyy,
  onClose,
  onSelect,
}: TimePickerModalProps) {
  const now = new Date();
  const isToday = useMemo(() => {
    if (!selectedDateMmDdYyyy) return false;
    const m = selectedDateMmDdYyyy.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) return false;
    return (
      Number(m[1]) === now.getMonth() + 1 &&
      Number(m[2]) === now.getDate() &&
      Number(m[3]) === now.getFullYear()
    );
  }, [selectedDateMmDdYyyy, now]);

  const minAllowedMinutes = isToday ? now.getHours() * 60 + now.getMinutes() + 1 : 0;

  const parsed = initialValue?.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  const [hour, setHour] = useState(parsed ? parsed[1].padStart(2, '0') : '06');
  const [minute, setMinute] = useState(parsed ? parsed[2].padStart(2, '0') : '00');
  const [meridiem, setMeridiem] = useState(parsed ? parsed[3].toUpperCase() : 'PM');

  useEffect(() => {
    if (!visible || !isToday) return;
    const currentTotal = toMinutes24(hour, minute, meridiem);
    if (currentTotal < minAllowedMinutes) {
      const targetMin = Math.min(23 * 60 + 59, minAllowedMinutes + 15);
      const h24 = Math.floor(targetMin / 60);
      const min = targetMin % 60;
      const mer = h24 >= 12 ? 'PM' : 'AM';
      const h12 = String(h24 % 12 === 0 ? 12 : h24 % 12).padStart(2, '0');
      setMeridiem(mer);
      setHour(h12);
      setMinute(String(min).padStart(2, '0'));
    }
  }, [visible, isToday, minAllowedMinutes, hour, minute, meridiem]);

  const isMeridiemDisabled = (mer: string) => {
    if (!isToday) return false;
    const maxMinInMer = mer === 'AM' ? 11 * 60 + 59 : 23 * 60 + 59;
    return maxMinInMer < minAllowedMinutes;
  };

  const isHourDisabled = (h: string) => {
    if (!isToday) return false;
    return toMinutes24(h, '59', meridiem) < minAllowedMinutes;
  };

  const isMinuteDisabled = (min: string) => {
    if (!isToday) return false;
    return toMinutes24(hour, min, meridiem) < minAllowedMinutes;
  };

  const isCurrentInvalid = isToday && toMinutes24(hour, minute, meridiem) < minAllowedMinutes;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>Select Time</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={Colors.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.previewValue}>
            {hour}:{minute} {meridiem}
          </Text>
          {isToday ? (
            <Text style={styles.todayHint}>Past times earlier than now are disabled for today</Text>
          ) : null}

          <View style={styles.columnsRow}>
            <SpinnerColumn
              label="Hour"
              options={HOURS}
              selectedValue={hour}
              isOptionDisabled={isHourDisabled}
              onChange={setHour}
            />
            <SpinnerColumn
              label="Min"
              options={MINUTES}
              selectedValue={minute}
              isOptionDisabled={isMinuteDisabled}
              onChange={setMinute}
            />
            <SpinnerColumn
              label="AM/PM"
              options={MERIDIEMS}
              selectedValue={meridiem}
              isOptionDisabled={isMeridiemDisabled}
              onChange={setMeridiem}
            />
          </View>

          <View style={styles.footerRow}>
            <SecondaryButton title="Cancel" onPress={onClose} compact style={{ flex: 1 }} />
            <PrimaryButton
              title="Done"
              disabled={isCurrentInvalid}
              onPress={() => {
                onSelect(`${hour}:${minute} ${meridiem}`);
                onClose();
              }}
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
  },
  title: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  previewValue: {
    ...Typography.h1,
    color: Colors.primary,
    textAlign: 'center',
    marginTop: Spacing.xs,
    marginBottom: 4,
  },
  todayHint: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  columnsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  columnBox: {
    flex: 1,
  },
  colLabel: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: 6,
  },
  spinnerFrame: {
    height: WHEEL_HEIGHT,
    backgroundColor: Colors.background,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    overflow: 'hidden',
    position: 'relative',
  },
  centerHighlightBand: {
    position: 'absolute',
    left: 6,
    right: 6,
    top: WHEEL_PADDING,
    height: ITEM_HEIGHT,
    borderRadius: Radii.sm,
    backgroundColor: Colors.surfaceTinted,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  spinnerItem: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelText: {
    ...Typography.bodyMedium,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  wheelTextActive: {
    color: Colors.primary,
    fontWeight: '800',
  },
  wheelTextDisabled: {
    color: Colors.disabled,
  },
  footerRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
});
