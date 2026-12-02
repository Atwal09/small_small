import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton, PrimaryButton, SecondaryButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

const PLANS = [
  {
    id: 'weekly',
    title: 'Affordating+ Weekly',
    price: '₹149 / week',
    badge: 'Try it out',
    perks: 'Unlimited rewinds & Open Chat notes for 7 days.',
  },
  {
    id: 'monthly',
    title: 'Affordating+ Monthly',
    price: '₹399 / month',
    badge: 'Most Popular',
    perks: 'Unlimited rewinds, see everyone who liked you, priority Blind Dates.',
  },
  {
    id: 'quarterly',
    title: 'Affordating+ 3 Months',
    price: '₹899 / 3 mo',
    badge: 'Save 25%',
    perks: 'Full Affordating+ access plus 3-day priority support.',
  },
] as const;

export default function UpgradeScreen() {
  const { freeRewindsRemaining, safetySettings } = useApp();
  const [selectedPlan, setSelectedPlan] = useState<'weekly' | 'monthly' | 'quarterly'>('monthly');

  const handleCheckoutPreview = () => {
    const chosen = PLANS.find((p) => p.id === selectedPlan);
    Alert.alert(
      'Upgrade Preview',
      `${chosen?.title} (${chosen?.price}) billing is coming soon via Play Store & workforme.space.`,
    );
  };

  return (
    <ScreenContainer scroll edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="close" size={22} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Close upgrade"
          size={40}
        />
        <Text style={styles.brand}>Affordating+</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.heroCard}>
        <View style={styles.crownCircle}>
          <Ionicons name="sparkles" size={30} color={Colors.accent} />
        </View>
        <Text style={styles.heroTitle}>Unlock Unlimited Rewinds & Plus</Text>
        <Text style={styles.heroSub}>
          You have {freeRewindsRemaining} of 3 free rewinds remaining
          {safetySettings.subscriptionTier === 'plus' ? ' (Plus active)' : ''}. Upgrade to rewind any skipped profile anytime and stand out nearby.
        </Text>
      </View>

      <View style={styles.perksCard}>
        {[
          { icon: 'refresh', label: 'Unlimited Rewinds on skipped cards' },
          { icon: 'heart', label: 'See everyone who already liked you' },
          { icon: 'chatbubbles', label: 'Unlimited Open Chat intro notes' },
          { icon: 'eye-off', label: 'Priority Blind Date Lounge matching' },
        ].map((item) => (
          <View key={item.label} style={styles.perkRow}>
            <View style={styles.perkIcon}>
              <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={18} color={Colors.primary} />
            </View>
            <Text style={styles.perkText}>{item.label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.plansList}>
        {PLANS.map((plan) => {
          const active = selectedPlan === plan.id;
          return (
            <Pressable
              key={plan.id}
              onPress={() => setSelectedPlan(plan.id)}
              style={[styles.planCard, active && styles.planCardActive]}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.planTop}>
                  <Text style={styles.planTitle}>{plan.title}</Text>
                  <View style={[styles.planBadge, active && styles.planBadgeActive]}>
                    <Text style={[styles.planBadgeText, active && { color: Colors.textOnPrimary }]}>
                      {plan.badge}
                    </Text>
                  </View>
                </View>
                <Text style={styles.planPerks}>{plan.perks}</Text>
              </View>
              <Text style={[styles.planPrice, active && { color: Colors.primary }]}>
                {plan.price}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <PrimaryButton
        title="Continue to Affordating+"
        onPress={handleCheckoutPreview}
        style={{ marginTop: Spacing.md }}
      />
      <SecondaryButton
        title="Not now"
        onPress={() => router.back()}
        style={{ marginTop: Spacing.sm, marginBottom: Spacing.xl }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
  },
  brand: {
    ...Typography.h2,
    color: Colors.primary,
  },
  heroCard: {
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  crownCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
    ...Shadows.card,
  },
  heroTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  heroSub: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  perksCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.md,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.md,
    ...Shadows.card,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  perkIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkText: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
    flex: 1,
  },
  plansList: {
    gap: Spacing.sm,
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  planCardActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.surfaceTinted,
  },
  planTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  planTitle: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  planBadge: {
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  planBadgeActive: {
    backgroundColor: Colors.primary,
  },
  planBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  planPerks: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  planPrice: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
});
