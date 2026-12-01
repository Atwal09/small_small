import React, { useState } from 'react';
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
            <View style={styles.columnBox}>
              <Text style={styles.colLabel}>Feet</Text>
              <ScrollView style={styles.wheelScroll} showsVerticalScrollIndicator={false}>
                {FEET_OPTIONS.map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => setFeet(f)}
                    style={[styles.wheelItem, f === feet && styles.wheelItemActive]}
                  >
                    <Text
                      style={[
                        styles.wheelText,
                        f === feet && styles.wheelTextActive,
                      ]}
                    >
                      {f} ft
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            <View style={styles.columnBox}>
              <Text style={styles.colLabel}>Inches</Text>
              <ScrollView style={styles.wheelScroll} showsVerticalScrollIndicator={false}>
                {INCH_OPTIONS.map((inc) => (
                  <Pressable
                    key={inc}
                    onPress={() => setInches(inc)}
                    style={[styles.wheelItem, inc === inches && styles.wheelItemActive]}
                  >
                    <Text
                      style={[
                        styles.wheelText,
                        inc === inches && styles.wheelTextActive,
                      ]}
                    >
                      {inc} in
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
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

const HOURS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const MINUTES = ['00', '15', '30', '45'];
const MERIDIEMS = ['AM', 'PM'];

interface TimePickerModalProps {
  visible: boolean;
  initialValue?: string;
  onClose: () => void;
  onSelect: (formattedTime: string) => void;
}

export function TimePickerModal({
  visible,
  initialValue,
  onClose,
  onSelect,
}: TimePickerModalProps) {
  const m = initialValue?.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  const [hour, setHour] = useState(m ? m[1].padStart(2, '0') : '06');
  const [minute, setMinute] = useState(
    m && MINUTES.includes(m[2]) ? m[2] : '00',
  );
  const [meridiem, setMeridiem] = useState(m ? m[3].toUpperCase() : 'PM');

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

          <View style={styles.columnsRow}>
            <View style={styles.columnBox}>
              <Text style={styles.colLabel}>Hour</Text>
              <ScrollView style={styles.wheelScroll} showsVerticalScrollIndicator={false}>
                {HOURS.map((h) => (
                  <Pressable
                    key={h}
                    onPress={() => setHour(h)}
                    style={[styles.wheelItem, h === hour && styles.wheelItemActive]}
                  >
                    <Text
                      style={[
                        styles.wheelText,
                        h === hour && styles.wheelTextActive,
                      ]}
                    >
                      {h}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            <View style={styles.columnBox}>
              <Text style={styles.colLabel}>Min</Text>
              <ScrollView style={styles.wheelScroll} showsVerticalScrollIndicator={false}>
                {MINUTES.map((min) => (
                  <Pressable
                    key={min}
                    onPress={() => setMinute(min)}
                    style={[styles.wheelItem, min === minute && styles.wheelItemActive]}
                  >
                    <Text
                      style={[
                        styles.wheelText,
                        min === minute && styles.wheelTextActive,
                      ]}
                    >
                      {min}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            <View style={styles.columnBox}>
              <Text style={styles.colLabel}>AM/PM</Text>
              <View style={styles.wheelScroll}>
                {MERIDIEMS.map((mer) => (
                  <Pressable
                    key={mer}
                    onPress={() => setMeridiem(mer)}
                    style={[styles.wheelItem, mer === meridiem && styles.wheelItemActive]}
                  >
                    <Text
                      style={[
                        styles.wheelText,
                        mer === meridiem && styles.wheelTextActive,
                      ]}
                    >
                      {mer}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          <View style={styles.footerRow}>
            <SecondaryButton title="Cancel" onPress={onClose} compact style={{ flex: 1 }} />
            <PrimaryButton
              title="Done"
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
    marginVertical: Spacing.sm,
  },
  columnsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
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
  wheelScroll: {
    height: 175,
    backgroundColor: Colors.background,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingVertical: 4,
  },
  wheelItem: {
    paddingVertical: 10,
    marginHorizontal: 6,
    marginVertical: 2,
    borderRadius: Radii.sm,
    alignItems: 'center',
  },
  wheelItemActive: {
    backgroundColor: Colors.primary,
  },
  wheelText: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  wheelTextActive: {
    color: Colors.textOnPrimary,
  },
  footerRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
});

