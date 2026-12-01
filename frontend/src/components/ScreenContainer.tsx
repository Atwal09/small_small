import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '../theme/tokens';
import { useResponsive } from '../utils/responsive';

interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  constrainFormWidth?: boolean;
  backgroundColor?: string;
  contentStyle?: ViewStyle;
  keyboardAvoiding?: boolean;
}

/**
 * Root screen wrapper handling Android edge-to-edge safe-area insets,
 * status bar contrast, keyboard avoidance, and tablet max-width centering.
 */
export function ScreenContainer({
  children,
  scroll = false,
  edges = ['top', 'bottom'],
  constrainFormWidth = false,
  backgroundColor = Colors.background,
  contentStyle,
  keyboardAvoiding = true,
}: ScreenContainerProps) {
  const { horizontalPadding, formMaxWidth, isTablet } = useResponsive();

  const innerStyle: ViewStyle = {
    flexGrow: 1,
    width: '100%',
    maxWidth: constrainFormWidth && isTablet ? formMaxWidth : undefined,
    alignSelf: constrainFormWidth && isTablet ? 'center' : undefined,
    paddingHorizontal: horizontalPadding,
    ...contentStyle,
  };

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={innerStyle}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, innerStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor }]} edges={edges}>
      <StatusBar style="dark" />
      {keyboardAvoiding ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
});
