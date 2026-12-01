import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';
import { PrimaryButton, SecondaryButton } from './Buttons';

const REPORT_REASONS = [
  'Fake profile or impersonation',
  'Harassment or disrespectful messages',
  'Inappropriate photos or bio',
  'Spam or solicitation',
  'Safety concern',
];

interface SafetyActionSheetProps {
  visible: boolean;
  userName: string;
  onClose: () => void;
  onBlock: () => void;
  onReport: (reason: string) => void;
}

export function SafetyActionSheet({
  visible,
  userName,
  onClose,
  onBlock,
  onReport,
}: SafetyActionSheetProps) {
  const [reportingMode, setReportingMode] = useState(false);
  const [selectedReason, setSelectedReason] = useState(REPORT_REASONS[0]);

  const handleClose = () => {
    setReportingMode(false);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          {!reportingMode ? (
            <>
              <Text style={styles.title}>Safety & Actions</Text>
              <Text style={styles.subtitle}>
                Manage your interaction with {userName}. Blocking removes them from your Discover, Connections, Messages, and Explore feeds.
              </Text>

              <Pressable
                style={styles.optionRow}
                onPress={() => setReportingMode(true)}
              >
                <Ionicons name="flag-outline" size={20} color={Colors.error} />
                <Text style={[styles.optionText, { color: Colors.error }]}>
                  Report {userName}
                </Text>
              </Pressable>

              <Pressable
                style={styles.optionRow}
                onPress={() => {
                  onBlock();
                  handleClose();
                }}
              >
                <Ionicons name="ban-outline" size={20} color={Colors.error} />
                <Text style={[styles.optionText, { color: Colors.error }]}>
                  Block {userName}
                </Text>
              </Pressable>

              <SecondaryButton
                title="Cancel"
                onPress={handleClose}
                style={{ marginTop: Spacing.sm }}
              />
            </>
          ) : (
            <>
              <Text style={styles.title}>Report {userName}</Text>
              <Text style={styles.subtitle}>
                Select a reason. Reporting also blocks this user immediately.
              </Text>
              <View style={styles.reasonsList}>
                {REPORT_REASONS.map((reason) => {
                  const active = selectedReason === reason;
                  return (
                    <Pressable
                      key={reason}
                      onPress={() => setSelectedReason(reason)}
                      style={[
                        styles.reasonItem,
                        active && styles.reasonItemActive,
                      ]}
                    >
                      <Ionicons
                        name={active ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={active ? Colors.primary : Colors.textSecondary}
                      />
                      <Text style={styles.reasonText}>{reason}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.actionsRow}>
                <SecondaryButton
                  title="Back"
                  onPress={() => setReportingMode(false)}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  title="Submit Report"
                  onPress={() => {
                    onReport(selectedReason);
                    handleClose();
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
    padding: Spacing.md,
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    ...Shadows.elevated,
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
    marginBottom: Spacing.xxs,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  optionText: {
    ...Typography.bodyMedium,
  },
  reasonsList: {
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  reasonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  reasonItemActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.surfaceTinted,
  },
  reasonText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});

