import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  AuthProvider,
  AuthSession,
  ConnectionItem,
  Conversation,
  DiscoveryFilters,
  Hangout,
  NearbyStory,
  OnboardingStage,
  SafetySettings,
  UserProfile,
} from '../types/models';
import {
  CONNECTIONS_SEED,
  CONVERSATIONS_SEED,
  CURRENT_USER_DEFAULT,
  DISCOVER_PROFILES_SEED,
  HANGOUTS_SEED,
  STORIES_SEED,
} from '../services/mockData';
import { mockApi, validateMessageAllowance } from '../services/api';
import { secureStorage } from '../services/secureStorage';

interface AppContextValue {
  isHydrating: boolean;
  session: AuthSession | null;
  currentUser: UserProfile;
  discoverProfiles: UserProfile[];
  canRewind: boolean;
  discoveryFilters: DiscoveryFilters;
  connections: ConnectionItem[];
  conversations: Conversation[];
  stories: NearbyStory[];
  hangouts: Hangout[];
  blockedUserIds: string[];
  safetySettings: SafetySettings;
  lastMatchBanner: UserProfile | null;

  // Auth & Onboarding
  completeOtpAuth: (
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
    code: string,
    isSignIn: boolean,
  ) => Promise<void>;
  completeGoogleAuth: (isSignIn: boolean) => Promise<void>;
  updateCurrentUser: (patch: Partial<UserProfile>) => void;
  setOnboardingStage: (stage: OnboardingStage) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;

  // Discover
  likeProfile: (profileId: string) => void;
  passProfile: (profileId: string) => void;
  rewindLastPass: () => void;
  updateDiscoveryFilters: (patch: Partial<DiscoveryFilters>) => void;
  dismissMatchBanner: () => void;

  // Connections
  respondToLike: (connectionId: string, accept: boolean) => void;

  // Messages
  sendMessage: (
    conversationId: string,
    text: string,
  ) => { ok: boolean; error?: string };
  openOrCreateChatWithProfile: (profile: UserProfile, isMutualMatch: boolean) => string;
  markConversationRead: (conversationId: string) => void;

  // Explore
  toggleHangoutInterest: (hangoutId: string) => void;
  requestJoinHangout: (hangoutId: string) => void;
  createHangout: (
    input: Omit<
      Hangout,
      | 'id'
      | 'hostId'
      | 'hostName'
      | 'hostAvatarUrl'
      | 'distanceKm'
      | 'interestedCount'
      | 'isInterested'
      | 'hasRequestedJoin'
    >,
  ) => void;
  addStory: (imageUrl: string, caption: string) => void;
  markStoryViewed: (storyId: string) => void;

  // Safety
  blockUser: (userId: string) => void;
  reportUser: (userId: string, reason: string) => void;
  updateSafetySettings: (patch: Partial<SafetySettings>) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const DEFAULT_FILTERS: DiscoveryFilters = {
  maxDistanceKm: 15,
  ageMin: 20,
  ageMax: 35,
  intent: 'All',
  verifiedOnly: false,
};

const DEFAULT_SAFETY: SafetySettings = {
  showDistance: true,
  showOnlineStatus: true,
  readReceipts: true,
  allowOpenChatNotes: true,
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isHydrating, setIsHydrating] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile>(CURRENT_USER_DEFAULT);
  const [discoverQueue, setDiscoverQueue] = useState<UserProfile[]>(DISCOVER_PROFILES_SEED);
  const [passedHistory, setPassedHistory] = useState<UserProfile[]>([]);
  const [discoveryFilters, setDiscoveryFilters] = useState<DiscoveryFilters>(DEFAULT_FILTERS);
  const [connections, setConnections] = useState<ConnectionItem[]>(CONNECTIONS_SEED);
  const [conversations, setConversations] = useState<Conversation[]>(CONVERSATIONS_SEED);
  const [stories, setStories] = useState<NearbyStory[]>(STORIES_SEED);
  const [hangouts, setHangouts] = useState<Hangout[]>(HANGOUTS_SEED);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [safetySettings, setSafetySettings] = useState<SafetySettings>(DEFAULT_SAFETY);
  const [lastMatchBanner, setLastMatchBanner] = useState<UserProfile | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = await secureStorage.getSession();
        if (mounted && raw) {
          const parsed = JSON.parse(raw) as AuthSession;
          setSession(parsed);
        }
      } catch {
        // Ignore corrupted session
      } finally {
        if (mounted) {
          setIsHydrating(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persistSession = async (next: AuthSession | null) => {
    setSession(next);
    if (next) {
      await secureStorage.saveSession(JSON.stringify(next));
    } else {
      await secureStorage.clearSession();
    }
  };

  const completeOtpAuth = async (
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
    code: string,
    isSignIn: boolean,
  ) => {
    const result = await mockApi.verifyOtp(provider, contact, code, isSignIn);
    if (result.prefillUser) {
      setCurrentUser((prev) => ({ ...prev, ...result.prefillUser }));
    }
    await persistSession(result.session);
  };

  const completeGoogleAuth = async (isSignIn: boolean) => {
    const result = await mockApi.signInWithGoogle(isSignIn);
    setCurrentUser((prev) => ({ ...prev, ...result.prefillUser }));
    await persistSession(result.session);
  };

  const updateCurrentUser = (patch: Partial<UserProfile>) => {
    setCurrentUser((prev) => ({ ...prev, ...patch }));
  };

  const setOnboardingStage = async (stage: OnboardingStage) => {
    if (!session) return;
    await persistSession({ ...session, onboardingStage: stage });
  };

  const logout = async () => {
    await persistSession(null);
  };

  const deleteAccount = async () => {
    await persistSession(null);
    setCurrentUser(CURRENT_USER_DEFAULT);
    setDiscoverQueue(DISCOVER_PROFILES_SEED);
    setConnections(CONNECTIONS_SEED);
    setConversations(CONVERSATIONS_SEED);
    setBlockedUserIds([]);
  };

  const visibleDiscoverProfiles = useMemo(() => {
    return discoverQueue.filter((p) => {
      if (blockedUserIds.includes(p.id)) return false;
      if ((p.distanceKm ?? 0) > discoveryFilters.maxDistanceKm) return false;
      if (p.age < discoveryFilters.ageMin || p.age > discoveryFilters.ageMax) return false;
      if (discoveryFilters.verifiedOnly && !p.isVerified) return false;
      if (
        discoveryFilters.intent !== 'All' &&
        !p.openTo.includes(discoveryFilters.intent)
      ) {
        return false;
      }
      return true;
    });
  }, [discoverQueue, blockedUserIds, discoveryFilters]);

  const likeProfile = (profileId: string) => {
    const target = discoverQueue.find((p) => p.id === profileId);
    setDiscoverQueue((prev) => prev.filter((p) => p.id !== profileId));
    if (!target) return;

    const likedUs = connections.find(
      (c) => c.kind === 'like_received' && c.profile.id === profileId,
    );
    if (likedUs) {
      setConnections((prev) =>
        prev.map((c) =>
          c.id === likedUs.id
            ? { ...c, kind: 'match', createdAtLabel: 'Matched just now' }
            : c,
        ),
      );
      setLastMatchBanner(target);
      openOrCreateChatWithProfile(target, true);
    }
  };

  const passProfile = (profileId: string) => {
    const target = discoverQueue.find((p) => p.id === profileId);
    if (!target) return;
    setDiscoverQueue((prev) => prev.filter((p) => p.id !== profileId));
    setPassedHistory((prev) => [target, ...prev]);
  };

  const rewindLastPass = () => {
    if (passedHistory.length === 0) return;
    const [last, ...rest] = passedHistory;
    setPassedHistory(rest);
    setDiscoverQueue((prev) => [last, ...prev]);
  };

  const updateDiscoveryFilters = (patch: Partial<DiscoveryFilters>) => {
    setDiscoveryFilters((prev) => ({ ...prev, ...patch }));
  };

  const dismissMatchBanner = () => setLastMatchBanner(null);

  const respondToLike = (connectionId: string, accept: boolean) => {
    const item = connections.find((c) => c.id === connectionId);
    if (!item) return;
    if (accept) {
      setConnections((prev) =>
        prev.map((c) =>
          c.id === connectionId
            ? { ...c, kind: 'match', createdAtLabel: 'Matched just now' }
            : c,
        ),
      );
      setLastMatchBanner(item.profile);
      openOrCreateChatWithProfile(item.profile, true);
    } else {
      setConnections((prev) => prev.filter((c) => c.id !== connectionId));
    }
  };

  const openOrCreateChatWithProfile = (
    profile: UserProfile,
    isMutualMatch: boolean,
  ): string => {
    const existing = conversations.find((c) => c.participant.id === profile.id);
    if (existing) {
      if (isMutualMatch && !existing.isMutualMatch) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === existing.id
              ? { ...c, isMutualMatch: true, isRequest: false }
              : c,
          ),
        );
      }
      return existing.id;
    }

    const newConv: Conversation = {
      id: `conv_${profile.id}_${Date.now()}`,
      participant: profile,
      isMutualMatch,
      isRequest: !isMutualMatch,
      lastMessage: isMutualMatch ? 'You matched! Say hello.' : 'Open Chat started',
      lastMessageTimeLabel: 'Now',
      unreadCount: 0,
      freeMessagesSentByMe: 0,
      messages: [],
    };
    setConversations((prev) => [newConv, ...prev]);
    return newConv.id;
  };

  const sendMessage = (
    conversationId: string,
    text: string,
  ): { ok: boolean; error?: string } => {
    const trimmed = text.trim();
    if (!trimmed) {
      return { ok: false, error: 'Message cannot be empty.' };
    }

    const conv = conversations.find((c) => c.id === conversationId);
    if (!conv) {
      return { ok: false, error: 'Conversation not found.' };
    }

    const check = validateMessageAllowance(conv);
    if (!check.allowed) {
      return { ok: false, error: check.reason };
    }

    const now = new Date();
    const timestampLabel = now.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });

    const newMsg = {
      id: `msg_${Date.now()}`,
      conversationId,
      senderId: 'me',
      text: trimmed,
      timestampLabel,
      createdAt: Date.now(),
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              lastMessage: trimmed,
              lastMessageTimeLabel: 'Just now',
              freeMessagesSentByMe: c.isMutualMatch
                ? c.freeMessagesSentByMe
                : c.freeMessagesSentByMe + 1,
              messages: [...c.messages, newMsg],
            }
          : c,
      ),
    );
    return { ok: true };
  };

  const markConversationRead = (conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
    );
  };

  const toggleHangoutInterest = (hangoutId: string) => {
    setHangouts((prev) =>
      prev.map((h) => {
        if (h.id !== hangoutId) return h;
        const nextInterested = !h.isInterested;
        return {
          ...h,
          isInterested: nextInterested,
          interestedCount: Math.max(0, h.interestedCount + (nextInterested ? 1 : -1)),
        };
      }),
    );
  };

  const requestJoinHangout = (hangoutId: string) => {
    setHangouts((prev) =>
      prev.map((h) =>
        h.id === hangoutId ? { ...h, hasRequestedJoin: true } : h,
      ),
    );
  };

  const createHangout: AppContextValue['createHangout'] = (input) => {
    const newHangout: Hangout = {
      ...input,
      id: `h_${Date.now()}`,
      hostId: currentUser.id,
      hostName: currentUser.firstName || 'You',
      hostAvatarUrl: currentUser.photos[0] || CURRENT_USER_DEFAULT.photos[0],
      distanceKm: 0.4,
      interestedCount: 1,
      isInterested: true,
      hasRequestedJoin: false,
    };
    setHangouts((prev) => [newHangout, ...prev]);
  };

  const addStory = (imageUrl: string, caption: string) => {
    const story: NearbyStory = {
      id: `s_${Date.now()}`,
      userId: currentUser.id,
      userName: currentUser.firstName || 'You',
      avatarUrl: currentUser.photos[0] || CURRENT_USER_DEFAULT.photos[0],
      storyImageUrl: imageUrl,
      caption,
      timeAgoLabel: 'Just now',
      viewed: false,
    };
    setStories((prev) => [story, ...prev]);
  };

  const markStoryViewed = (storyId: string) => {
    setStories((prev) =>
      prev.map((s) => (s.id === storyId ? { ...s, viewed: true } : s)),
    );
  };

  const blockUser = (userId: string) => {
    setBlockedUserIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));
    setConnections((prev) => prev.filter((c) => c.profile.id !== userId));
    setConversations((prev) => prev.filter((c) => c.participant.id !== userId));
    setHangouts((prev) => prev.filter((h) => h.hostId !== userId));
    setStories((prev) => prev.filter((s) => s.userId !== userId));
  };

  const reportUser = (userId: string, _reason: string) => {
    // In production, sends report payload to moderation API; locally we also hide the user.
    blockUser(userId);
  };

  const updateSafetySettings = (patch: Partial<SafetySettings>) => {
    setSafetySettings((prev) => ({ ...prev, ...patch }));
  };

  const visibleConnections = useMemo(
    () => connections.filter((c) => !blockedUserIds.includes(c.profile.id)),
    [connections, blockedUserIds],
  );

  const visibleConversations = useMemo(
    () => conversations.filter((c) => !blockedUserIds.includes(c.participant.id)),
    [conversations, blockedUserIds],
  );

  return (
    <AppContext.Provider
      value={{
        isHydrating,
        session,
        currentUser,
        discoverProfiles: visibleDiscoverProfiles,
        canRewind: passedHistory.length > 0,
        discoveryFilters,
        connections: visibleConnections,
        conversations: visibleConversations,
        stories: stories.filter((s) => !blockedUserIds.includes(s.userId)),
        hangouts: hangouts.filter((h) => !blockedUserIds.includes(h.hostId)),
        blockedUserIds,
        safetySettings,
        lastMatchBanner,
        completeOtpAuth,
        completeGoogleAuth,
        updateCurrentUser,
        setOnboardingStage,
        logout,
        deleteAccount,
        likeProfile,
        passProfile,
        rewindLastPass,
        updateDiscoveryFilters,
        dismissMatchBanner,
        respondToLike,
        sendMessage,
        openOrCreateChatWithProfile,
        markConversationRead,
        toggleHangoutInterest,
        requestJoinHangout,
        createHangout,
        addStory,
        markStoryViewed,
        blockUser,
        reportUser,
        updateSafetySettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

