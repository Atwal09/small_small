import React from 'react';
import { Text, TextInput } from 'react-native';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from '../store/AppContext';
import { Colors } from '../theme/tokens';

// Clamp system font scaling across diverse Android/iOS display densities
// so cards, buttons, and tab bars never overflow or clip on large-font devices.
const textWithDefaults = Text as unknown as {
  defaultProps?: { maxFontSizeMultiplier?: number };
};
textWithDefaults.defaultProps = {
  ...(textWithDefaults.defaultProps || {}),
  maxFontSizeMultiplier: 1.12,
};

const inputWithDefaults = TextInput as unknown as {
  defaultProps?: { maxFontSizeMultiplier?: number };
};
inputWithDefaults.defaultProps = {
  ...(inputWithDefaults.defaultProps || {}),
  maxFontSizeMultiplier: 1.12,
};

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: Colors.background },
            animation: 'fade_from_bottom',
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="welcome" />
          <Stack.Screen name="auth" />
          <Stack.Screen name="auth-callback" />
          <Stack.Screen name="otp" />
          <Stack.Screen name="onboarding/step1" />
          <Stack.Screen name="onboarding/step2" />
          <Stack.Screen name="onboarding/step3" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="profile/[id]"
            options={{
              presentation: 'modal',
              animation: 'slide_from_bottom',
              animationDuration: 230,
            }}
          />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen
            name="create-hangout"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen name="settings" />
          <Stack.Screen
            name="upgrade"
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen name="edit-profile" />
          <Stack.Screen name="message-requests" />
          <Stack.Screen name="verification-status" />
          <Stack.Screen name="archives" />
          <Stack.Screen name="blind-date" />
        </Stack>
      </AppProvider>
    </SafeAreaProvider>
  );
}

