import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import {
  IconCircleButton,
  PrimaryButton,
  SecondaryButton,
} from '../components/Buttons';
import { api } from '../services/api';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

interface BlindPartner {
  id: string;
  firstName: string;
  age: number;
  city: string;
  interests: string[];
  bio: string;
  photoUrl: string | null;
}

export default function BlindDateScreen() {
  const { session, refreshAll } = useApp();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'idle' | 'paired'>('idle');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [myRevealed, setMyRevealed] = useState(false);
  const [partner, setPartner] = useState<BlindPartner | null>(null);

  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await api.getBlindDateStatus(token);
        if (cancelled) return;
        setStatus(res.status);
        setConversationId(res.conversationId);
        setRevealed(res.revealed);
        setMyRevealed(Boolean(res.myRevealed));
        setPartner(res.partner);
      } catch {
        // Ignore transient error
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleJoin = async () => {
    if (!session?.token) return;
    setBusy(true);
    try {
      const res = await api.joinBlindDate(session.token);
      setStatus(res.status);
      setConversationId(res.conversationId);
      setRevealed(res.revealed);
      setMyRevealed(res.myRevealed);
      setPartner(res.partner);
      await refreshAll();
    } catch (err) {
      Alert.alert(
        'Blind Date',
        err instanceof Error ? err.message : 'Could not start a Blind Date right now.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReveal = async () => {
    if (!session?.token) return;
    setBusy(true);
    try {
      const res = await api.revealBlindDate(session.token);
      setRevealed(res.revealed);
      setMyRevealed(res.myRevealed);
      setPartner(res.partner);
      await refreshAll();
      if (res.revealed) {
        Alert.alert('Photos Revealed!', `You and ${res.partner?.firstName} are now matched!`);
      }
    } catch (err) {
      Alert.alert(
        'Reveal Failed',
        err instanceof Error ? err.message : 'Unable to reveal right now.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!session?.token) return;
    setBusy(true);
    try {
      await api.leaveBlindDate(session.token);
      setStatus('idle');
      setConversationId(null);
      setPartner(null);
      setRevealed(false);
      setMyRevealed(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer scroll edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Back"
          size={40}
        />
        <Text style={styles.title}>Blind Date</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centerCard}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.body}>Checking Blind Date lounge...</Text>
        </View>
      ) : status === 'idle' || !partner ? (
        <View style={styles.centerCard}>
          <View style={styles.mysteryCircle}>
            <Ionicons name="eye-off" size={42} color={Colors.primary} />
          </View>
          <Text style={styles.cardTitle}>Connect before seeing photos</Text>
          <Text style={styles.body}>
            Get paired with someone compatible nearby based on vibe and shared interests. Photos stay hidden until you both tap Reveal!
          </Text>
          <PrimaryButton
            title="Start Blind Date"
            onPress={() => void handleJoin()}
            loading={busy}
            style={{ width: '100%', marginTop: Spacing.sm }}
          />
        </View>
      ) : (
        <View style={styles.centerCard}>
          {revealed && partner.photoUrl ? (
            <Image source={{ uri: partner.photoUrl }} style={styles.revealedAvatar} />
          ) : (
            <View style={styles.mysteryCircle}>
              <Ionicons name="sparkles" size={40} color={Colors.primary} />
            </View>
          )}

          <Text style={styles.cardTitle}>
            {partner.firstName}, {partner.age}
          </Text>
          <Text style={styles.metaText}>{partner.city}</Text>

          {partner.bio ? <Text style={styles.body}>{partner.bio}</Text> : null}

          <View style={styles.chipsRow}>
            {partner.interests.map((tag) => (
              <View key={tag} style={styles.chip}>
                <Text style={styles.chipText}>{tag}</Text>
              </View>
            ))}
          </View>

          {conversationId ? (
            <PrimaryButton
              title={revealed ? 'Chat Now' : 'Open Mystery Chat'}
              onPress={() =>
                router.push({ pathname: '/chat/[id]', params: { id: conversationId } })
              }
              style={{ width: '100%', marginTop: Spacing.sm }}
            />
          ) : null}

          {!revealed ? (
            <SecondaryButton
              title={myRevealed ? 'Waiting for Reveal...' : 'Reveal Photos'}
              onPress={() => void handleReveal()}
              disabled={myRevealed || busy}
              style={{ width: '100%' }}
            />
          ) : null}

          <SecondaryButton
            title="Leave Blind Date"
            onPress={() => void handleLeave()}
            disabled={busy}
            compact
            style={{ width: '100%' }}
          />
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.md,
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  centerCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  mysteryCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  revealedAvatar: {
    width: 108,
    height: 108,
    borderRadius: 54,
    marginBottom: Spacing.xs,
  },
  cardTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  metaText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  body: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  chip: {
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  chipText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
});
