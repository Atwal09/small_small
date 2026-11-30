import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { io, Socket } from 'socket.io-client';
import { addNotificationResponseReceivedListener } from 'expo-notifications';
import { router } from 'expo-router';
import {
  registerForPushNotificationsAsync,
  ensureNotificationHandler,
} from '../services/notifications';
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
  CURRENT_USER_DEFAULT,
} from '../services/mockData';
import {
  api,
  ApiError,
  BackendAuthConfig,
  getActiveApiBaseUrl,
  OtpRequestResult,
  setActiveApiBaseUrl,
} from '../services/api';
import { getDefaultApiBaseUrl } from '../config/apiConfig';
import { secureStorage } from '../services/secureStorage';

interface AppContextValue {
  isHydrating: boolean;
  bootProgress: number;
  bootStatus: string;
  isSyncing: boolean;
  apiBaseUrl: string;
  backendReachable: boolean;
  authConfig: BackendAuthConfig | null;
  session: AuthSession | null;
  currentUser: UserProfile;
  discoverProfiles: UserProfile[];
  canRewind: boolean;
  discoveryFilters: DiscoveryFilters;
  connections: ConnectionItem[];
  conversations: Conversation[];
  stories: NearbyStory[];
  hangouts: Hangout[];
  blockedUsers: UserProfile[];
  blockedUserIds: string[];
  safetySettings: SafetySettings;
  lastMatchBanner: UserProfile | null;

  // Server config & sync
  setApiBaseUrl: (nextUrl: string) => Promise<boolean>;
  testBackendConnection: () => Promise<boolean>;
  refreshAll: () => Promise<void>;

  // Auth & Onboarding
  requestOtp: (
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
  ) => Promise<OtpRequestResult>;
  completeOtpAuth: (
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
    code: string,
    isSignIn: boolean,
  ) => Promise<AuthSession>;
  startGoogleOAuth: (
    isSignIn: boolean,
    redirectUri: string,
  ) => Promise<{ authUrl: string; callbackUrl: string }>;
  completeGoogleOAuthCode: (code: string) => Promise<AuthSession>;
  updateCurrentUser: (
    patch: Partial<UserProfile> & { onboardingStage?: OnboardingStage },
  ) => Promise<void>;
  setOnboardingStage: (stage: OnboardingStage) => Promise<void>;
  verifySelfie: (livenessChecks?: string[]) => Promise<{
    verified: boolean;
    livenessSummary?: {
      gender: string;
      age: number;
      ageConfirmed18Plus: boolean;
      checksPassed: string[];
    };
  }>;
  checkLivenessFrame: (payload: {
    step: 'center' | 'blink' | 'left' | 'right';
    frameBase64: string;
    prevFrameBase64?: string;
  }) => Promise<{
    faceDetected: boolean;
    retry: boolean;
    estimatedGender?: string;
    estimatedAge?: number;
    message: string;
  }>;
  uploadPhoto: (base64: string, mimeType?: string) => Promise<string>;
  logout: () => Promise<void>;
  deactivateAccount: () => Promise<void>;
  deleteAccount: () => Promise<void>;

  // Discover
  likeProfile: (profileId: string) => Promise<void>;
  passProfile: (profileId: string) => Promise<void>;
  rewindLastPass: () => Promise<void>;
  updateDiscoveryFilters: (patch: Partial<DiscoveryFilters>) => void;
  dismissMatchBanner: () => void;

  // Connections
  respondToLike: (targetUserId: string, accept: boolean) => Promise<void>;
  unmatchUser: (targetUserId: string) => Promise<void>;

  // Messages
  typingConversationIds: string[];
  emitTyping: (
    recipientId: string,
    conversationId: string,
    isTyping: boolean,
  ) => void;
  sendMessage: (
    conversationId: string,
    text: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  openOrCreateChatWithProfile: (
    profile: UserProfile,
    isMutualMatch?: boolean,
  ) => Promise<string | null>;
  markConversationRead: (conversationId: string) => Promise<void>;
  registerPushToken: (pushToken: string, platform?: string) => Promise<void>;

  // Explore
  toggleHangoutInterest: (hangoutId: string) => Promise<void>;
  requestJoinHangout: (hangoutId: string) => Promise<{ ok: boolean; error?: string }>;
  decideHangoutRequest: (
    hangoutId: string,
    userId: string,
    decision: 'approved' | 'declined',
  ) => Promise<void>;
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
      | 'joinStatus'
      | 'joinRequests'
    >,
  ) => Promise<void>;
  addStory: (imageUrl: string, caption: string) => Promise<void>;
  markStoryViewed: (storyId: string) => Promise<void>;

  // Safety
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  reportUser: (userId: string, reason: string) => Promise<void>;
  updateSafetySettings: (patch: Partial<SafetySettings>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const DEFAULT_FILTERS: DiscoveryFilters = {
  maxDistanceKm: 15,
  ageMin: 18,
  ageMax: 35,
  intent: 'All',
  genderPreference: 'Everyone',
  verifiedOnly: false,
};

const DEFAULT_SAFETY: SafetySettings = {
  showDistance: true,
  showOnlineStatus: true,
  readReceipts: true,
  allowOpenChatNotes: true,
  storyExpiryHours: 24,
  genderPreference: 'Everyone',
  openChatWho: 'everyone',
  filterRepeatedOpeners: true,
  paused: false,
  blindDateOptIn: true,
  reduceMotion: false,
  hapticsEnabled: true,
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isHydrating, setIsHydrating] = useState(true);
  const [bootProgress, setBootProgress] = useState(0.08);
  const [bootStatus, setBootStatus] = useState('Connecting...');
  const [isSyncing, setIsSyncing] = useState(false);
  const [apiBaseUrl, setApiBaseUrlState] = useState(getActiveApiBaseUrl());
  const [backendReachable, setBackendReachable] = useState(true);
  const [authConfig, setAuthConfig] = useState<BackendAuthConfig | null>(null);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile>(CURRENT_USER_DEFAULT);
  const [discoverProfiles, setDiscoverProfiles] = useState<UserProfile[]>([]);
  const [canRewind, setCanRewind] = useState(false);
  const [discoveryFilters, setDiscoveryFilters] =
    useState<DiscoveryFilters>(DEFAULT_FILTERS);
  const [connections, setConnections] = useState<ConnectionItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [stories, setStories] = useState<NearbyStory[]>([]);
  const [hangouts, setHangouts] = useState<Hangout[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<UserProfile[]>([]);
  const [safetySettings, setSafetySettings] = useState<SafetySettings>(DEFAULT_SAFETY);
  const [lastMatchBanner, setLastMatchBanner] = useState<UserProfile | null>(null);
  const [typingConversationIds, setTypingConversationIds] = useState<string[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const sessionRef = useRef<AuthSession | null>(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const persistSession = useCallback(async (next: AuthSession | null) => {
    setSession(next);
    if (next) {
      await secureStorage.saveSession(JSON.stringify(next));
    } else {
      await secureStorage.clearSession();
    }
  }, []);

  const syncWithSession = useCallback(
    async (activeSession: AuthSession, filters: DiscoveryFilters) => {
      await Promise.resolve();
      setIsSyncing(true);
      try {
        const [
          meRes,
          discoverRes,
          connRes,
          convRes,
          storiesRes,
          hangoutsRes,
          blockedRes,
        ] = await Promise.all([
          api.getMe(activeSession.token),
          api.getDiscover(activeSession.token, filters),
          api.getConnections(activeSession.token),
          api.getConversations(activeSession.token),
          api.getStories(activeSession.token),
          api.getHangouts(activeSession.token),
          api.getBlockedUsers(activeSession.token),
        ]);

        setBackendReachable(true);
        setCurrentUser(meRes.user);
        setSafetySettings(meRes.safetySettings);
        if (meRes.onboardingStage !== activeSession.onboardingStage) {
          await persistSession({
            ...activeSession,
            onboardingStage: meRes.onboardingStage,
          });
        }
        setDiscoverProfiles(discoverRes.profiles);
        setCanRewind(discoverRes.canRewind);
        setConnections([...connRes.likesReceived, ...connRes.matches]);
        setConversations(convRes.conversations);
        setStories(storiesRes.stories);
        setHangouts(hangoutsRes.hangouts);
        setBlockedUsers(blockedRes.blocked);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await persistSession(null);
        } else {
          setBackendReachable(false);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [persistSession],
  );

  const hydratedTokenRef = useRef<string | null>(null);

  // Initial hydration from SecureStore + real-time server warm-up
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (mounted) {
          setBootProgress(0.2);
          setBootStatus('Connecting...');
        }
        const savedUrl = await secureStorage.getApiUrl();
        if (savedUrl && mounted) {
          const normalized = setActiveApiBaseUrl(savedUrl);
          setApiBaseUrlState(normalized);
        } else {
          const def = setActiveApiBaseUrl(getDefaultApiBaseUrl());
          if (mounted) setApiBaseUrlState(def);
        }

        const raw = await secureStorage.getSession();
        let parsedSession: AuthSession | null = null;
        if (raw) {
          parsedSession = JSON.parse(raw) as AuthSession;
          hydratedTokenRef.current = parsedSession.token;
          if (mounted) {
            setSession(parsedSession);
            sessionRef.current = parsedSession;
          }
        }

        if (mounted) {
          setBootProgress(0.5);
          setBootStatus('Connecting...');
        }

        const [healthOk, cfg] = await Promise.all([
          api
            .checkHealth()
            .then((r) => Boolean(r.ok))
            .catch(() => false),
          api.getAuthConfig().catch(() => null),
        ]);
        if (mounted) {
          setBackendReachable(healthOk);
          if (cfg) setAuthConfig(cfg);
        }

        if (parsedSession) {
          if (mounted) {
            setBootProgress(0.8);
            setBootStatus('Connecting...');
          }
          await syncWithSession(parsedSession, DEFAULT_FILTERS);
        }

        if (mounted) {
          setBootProgress(1);
          setBootStatus('Ready');
        }
      } catch {
        // Ignore corrupted stored state
        if (mounted) {
          setBootProgress(1);
          setBootStatus('Ready');
        }
      } finally {
        if (mounted) setIsHydrating(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [syncWithSession]);

  // Fetch data whenever authenticated token or discoveryFilters change
  const sessionToken = session?.token ?? null;
  useEffect(() => {
    if (!sessionToken || !sessionRef.current) return;
    if (hydratedTokenRef.current === sessionToken) {
      hydratedTokenRef.current = null;
      return;
    }
    let cancelled = false;
    const active = sessionRef.current;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) {
        await syncWithSession(active, discoveryFilters);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionToken, discoveryFilters, syncWithSession]);

  // Live Socket.IO connection for real-time messages, typing, and matches
  useEffect(() => {
    if (!session?.token) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      return;
    }

    const socket = io(apiBaseUrl, {
      auth: { token: session.token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 2000,
    });
    socketRef.current = socket;

    socket.on(
      'message:created',
      (payload: { conversation?: Conversation }) => {
        if (!payload?.conversation) return;
        const updatedConv = payload.conversation;
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === updatedConv.id);
          return exists
            ? prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
            : [updatedConv, ...prev];
        });
      },
    );

    socket.on(
      'match:created',
      (payload: { profile?: UserProfile; conversation?: Conversation }) => {
        if (!payload?.profile) return;
        setLastMatchBanner(payload.profile);
        const updatedConv = payload.conversation;
        if (updatedConv) {
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === updatedConv.id);
            return exists
              ? prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
              : [updatedConv, ...prev];
          });
        }
        api
          .getConnections(session.token)
          .then((connRes) => {
            setConnections([...connRes.likesReceived, ...connRes.matches]);
          })
          .catch(() => {});
      },
    );

    socket.on('typing:start', (payload: { conversationId?: string }) => {
      const cid = payload?.conversationId;
      if (!cid) return;
      setTypingConversationIds((prev) =>
        prev.includes(cid) ? prev : [...prev, cid],
      );
    });

    socket.on('typing:stop', (payload: { conversationId?: string }) => {
      const cid = payload?.conversationId;
      if (!cid) return;
      setTypingConversationIds((prev) => prev.filter((id) => id !== cid));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [session?.token, apiBaseUrl]);

  const testBackendConnection = async (): Promise<boolean> => {
    try {
      const res = await api.checkHealth();
      const ok = Boolean(res.ok);
      setBackendReachable(ok);
      return ok;
    } catch {
      setBackendReachable(false);
      return false;
    }
  };

  const setApiBaseUrl = async (nextUrl: string): Promise<boolean> => {
    const normalized = setActiveApiBaseUrl(nextUrl);
    setApiBaseUrlState(normalized);
    await secureStorage.saveApiUrl(normalized);
    const ok = await testBackendConnection();
    if (ok && session) {
      await syncWithSession(session, discoveryFilters);
    }
    return ok;
  };

  const refreshAll = async () => {
    if (!session) return;
    await syncWithSession(session, discoveryFilters);
  };

  const requestOtp = async (
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
  ) => {
    const res = await api.requestOtp(provider, contact);
    setBackendReachable(true);
    return res;
  };

  const completeOtpAuth = async (
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
    code: string,
    isSignIn: boolean,
  ): Promise<AuthSession> => {
    const res = await api.verifyOtp(provider, contact, code, isSignIn);
    setBackendReachable(true);
    setCurrentUser(res.user);
    setSafetySettings(res.safetySettings);
    await persistSession(res.session);
    return res.session;
  };

  const startGoogleOAuth = async (isSignIn: boolean, redirectUri: string) => {
    return api.startGoogleOAuth(isSignIn ? 'signin' : 'signup', redirectUri);
  };

  const completeGoogleOAuthCode = async (code: string): Promise<AuthSession> => {
    const res = await api.exchangeGoogleCode(code);
    setBackendReachable(true);
    setCurrentUser(res.user);
    setSafetySettings(res.safetySettings);
    await persistSession(res.session);
    return res.session;
  };

  const updateCurrentUser = async (
    patch: Partial<UserProfile> & { onboardingStage?: OnboardingStage },
  ) => {
    if (!session) return;
    const res = await api.updateProfile(session.token, patch);
    setCurrentUser(res.user);
    if (res.onboardingStage !== session.onboardingStage) {
      await persistSession({ ...session, onboardingStage: res.onboardingStage });
    }
  };

  const setOnboardingStage = async (stage: OnboardingStage) => {
    if (!session) return;
    const res = await api.updateProfile(session.token, { onboardingStage: stage });
    setCurrentUser(res.user);
    await persistSession({ ...session, onboardingStage: res.onboardingStage });
  };

  const verifySelfie = async (livenessChecks?: string[]) => {
    if (!session) return { verified: false };
    const res = await api.verifySelfie(session.token, livenessChecks);
    setCurrentUser(res.user);
    await persistSession({ ...session, onboardingStage: res.onboardingStage });
    return {
      verified: res.verified,
      livenessSummary: res.livenessSummary,
    };
  };

  const checkLivenessFrame: AppContextValue['checkLivenessFrame'] = async (payload) => {
    if (!session) {
      return {
        faceDetected: false,
        retry: true,
        message: 'Session expired. Please sign in again.',
      };
    }
    return api.checkLivenessFrame(session.token, payload);
  };

  const uploadPhoto = async (base64: string, mimeType = 'image/jpeg'): Promise<string> => {
    if (!session) throw new Error('Not authenticated.');
    const res = await api.uploadImage(session.token, base64, mimeType);
    return res.url;
  };

  const logout = async () => {
    if (session) {
      await api.logout(session.token).catch(() => {});
    }
    await persistSession(null);
    setDiscoverProfiles([]);
    setConnections([]);
    setConversations([]);
    setStories([]);
    setHangouts([]);
    setBlockedUsers([]);
  };

  const deactivateAccount = async () => {
    if (session) {
      await api.deactivateAccount(session.token);
    }
    await persistSession(null);
    setCurrentUser(CURRENT_USER_DEFAULT);
    setDiscoverProfiles([]);
    setConnections([]);
    setConversations([]);
    setStories([]);
    setHangouts([]);
    setBlockedUsers([]);
  };

  const deleteAccount = async () => {
    if (session) {
      await api.deleteAccount(session.token);
    }
    await persistSession(null);
    setCurrentUser(CURRENT_USER_DEFAULT);
    setDiscoverProfiles([]);
    setConnections([]);
    setConversations([]);
    setStories([]);
    setHangouts([]);
    setBlockedUsers([]);
  };

  const likeProfile = async (profileId: string) => {
    if (!session) return;
    setDiscoverProfiles((prev) => prev.filter((p) => p.id !== profileId));
    const res = await api.likeProfile(session.token, profileId);
    if (res.matched && res.matchProfile) {
      setLastMatchBanner(res.matchProfile);
      const conv = res.conversation;
      if (conv) {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conv.id);
          return exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev];
        });
      }
      const connRes = await api.getConnections(session.token);
      setConnections([...connRes.likesReceived, ...connRes.matches]);
    }
  };

  const passProfile = async (profileId: string) => {
    if (!session) return;
    setDiscoverProfiles((prev) => prev.filter((p) => p.id !== profileId));
    await api.passProfile(session.token, profileId);
    setCanRewind(true);
  };

  const rewindLastPass = async () => {
    if (!session) return;
    const res = await api.rewindPass(session.token);
    setCanRewind(res.canRewind);
    const restored = res.restoredProfile;
    if (restored) {
      setDiscoverProfiles((prev) => [
        restored,
        ...prev.filter((p) => p.id !== restored.id),
      ]);
    }
  };

  const updateDiscoveryFilters = (patch: Partial<DiscoveryFilters>) => {
    setDiscoveryFilters((prev) => ({ ...prev, ...patch }));
  };

  const dismissMatchBanner = () => setLastMatchBanner(null);

  const respondToLike = async (targetUserId: string, accept: boolean) => {
    if (!session) return;
    const res = await api.respondToLike(session.token, targetUserId, accept);
    if (res.matched && res.matchProfile) {
      setLastMatchBanner(res.matchProfile);
      const conv = res.conversation;
      if (conv) {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conv.id);
          return exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev];
        });
      }
    }
    const connRes = await api.getConnections(session.token);
    setConnections([...connRes.likesReceived, ...connRes.matches]);
  };

  const unmatchUser = async (targetUserId: string) => {
    if (!session) return;
    await api.unmatchUser(session.token, targetUserId);
    await syncWithSession(session, discoveryFilters);
  };

  const openOrCreateChatWithProfile = async (
    profile: UserProfile,
  ): Promise<string | null> => {
    if (!session) return null;
    const res = await api.openConversation(session.token, profile.id);
    const conv = res.conversation;
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === conv.id);
      return exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev];
    });
    return conv.id;
  };

  const sendMessage = async (
    conversationId: string,
    text: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!session) return { ok: false, error: 'Please sign in first.' };
    try {
      const res = await api.sendMessage(session.token, conversationId, text);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? res.conversation : c)),
      );
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send message.',
      };
    }
  };

  const markConversationRead = async (conversationId: string) => {
    if (!session) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
    );
    await api.markConversationRead(session.token, conversationId).catch(() => {});
  };

  const toggleHangoutInterest = async (hangoutId: string) => {
    if (!session) return;
    const res = await api.toggleHangoutInterest(session.token, hangoutId);
    setHangouts((prev) =>
      prev.map((h) => (h.id === hangoutId ? res.hangout : h)),
    );
  };

  const requestJoinHangout = async (
    hangoutId: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!session) return { ok: false, error: 'Please sign in first.' };
    try {
      const res = await api.requestJoinHangout(session.token, hangoutId);
      setHangouts((prev) =>
        prev.map((h) => (h.id === hangoutId ? res.hangout : h)),
      );
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send join request.',
      };
    }
  };

  const decideHangoutRequest = async (
    hangoutId: string,
    userId: string,
    decision: 'approved' | 'declined',
  ) => {
    if (!session) return;
    const res = await api.decideHangoutRequest(
      session.token,
      hangoutId,
      userId,
      decision,
    );
    setHangouts((prev) =>
      prev.map((h) => (h.id === hangoutId ? res.hangout : h)),
    );
  };

  const createHangout: AppContextValue['createHangout'] = async (input) => {
    if (!session) return;
    const res = await api.createHangout(session.token, input);
    setHangouts((prev) => [res.hangout, ...prev]);
  };

  const addStory = async (imageUrl: string, caption: string) => {
    if (!session) return;
    const res = await api.createStory(session.token, imageUrl, caption);
    setStories((prev) => [res.story, ...prev]);
  };

  const markStoryViewed = async (storyId: string) => {
    if (!session) return;
    setStories((prev) =>
      prev.map((s) => (s.id === storyId ? { ...s, viewed: true } : s)),
    );
    await api.viewStory(session.token, storyId).catch(() => {});
  };

  const blockUser = async (userId: string) => {
    if (!session) return;
    await api.blockUser(session.token, userId);
    await syncWithSession(session, discoveryFilters);
  };

  const unblockUser = async (userId: string) => {
    if (!session) return;
    await api.unblockUser(session.token, userId);
    await syncWithSession(session, discoveryFilters);
  };

  const reportUser = async (userId: string, reason: string) => {
    if (!session) return;
    await api.reportUser(session.token, userId, reason);
    await syncWithSession(session, discoveryFilters);
  };

  const updateSafetySettings = async (patch: Partial<SafetySettings>) => {
    if (!session) return;
    setSafetySettings((prev) => ({ ...prev, ...patch }));
    const res = await api.updateSafetySettings(session.token, patch);
    setSafetySettings(res.safetySettings);
  };

  const emitTyping = useCallback(
    (recipientId: string, conversationId: string, isTyping: boolean) => {
      socketRef.current?.emit(isTyping ? 'typing:start' : 'typing:stop', {
        recipientId,
        conversationId,
      });
    },
    [],
  );

  const registerPushToken = useCallback(
    async (pushToken: string, platform = 'android') => {
      if (!session) return;
      await api.registerPushToken(session.token, pushToken, platform);
    },
    [session],
  );

  // Automatic push token registration + tap routing when authenticated
  useEffect(() => {
    ensureNotificationHandler();
    if (!session?.token || session.onboardingStage !== 'complete') return;

    let cancelled = false;
    void (async () => {
      const { token, platform } = await registerForPushNotificationsAsync();
      if (!cancelled && token) {
        await api.registerPushToken(session.token, token, platform).catch(() => {});
      }
    })();

    const sub = addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        | { type?: string; conversationId?: string }
        | undefined;
      if (data?.conversationId) {
        router.push({ pathname: '/chat/[id]', params: { id: String(data.conversationId) } });
      } else if (data?.type === 'like' || data?.type === 'match') {
        router.push('/(tabs)/connections');
      } else if (data?.type === 'hangout_request' || data?.type === 'hangout_decision') {
        router.push('/(tabs)/explore');
      }
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [session?.token, session?.onboardingStage]);

  const blockedUserIds = useMemo(
    () => blockedUsers.map((u) => u.id),
    [blockedUsers],
  );

  return (
    <AppContext.Provider
      value={{
        isHydrating,
        bootProgress,
        bootStatus,
        isSyncing,
        apiBaseUrl,
        backendReachable,
        authConfig,
        session,
        currentUser,
        discoverProfiles,
        canRewind,
        discoveryFilters,
        connections,
        conversations,
        stories,
        hangouts,
        blockedUsers,
        blockedUserIds,
        safetySettings,
        lastMatchBanner,
        typingConversationIds,
        emitTyping,
        registerPushToken,
        setApiBaseUrl,
        testBackendConnection,
        refreshAll,
        requestOtp,
        completeOtpAuth,
        startGoogleOAuth,
        completeGoogleOAuthCode,
        updateCurrentUser,
        setOnboardingStage,
        verifySelfie,
        checkLivenessFrame,
        uploadPhoto,
        logout,
        deactivateAccount,
        deleteAccount,
        likeProfile,
        passProfile,
        rewindLastPass,
        updateDiscoveryFilters,
        dismissMatchBanner,
        respondToLike,
        unmatchUser,
        sendMessage,
        openOrCreateChatWithProfile,
        markConversationRead,
        toggleHangoutInterest,
        requestJoinHangout,
        decideHangoutRequest,
        createHangout,
        addStory,
        markStoryViewed,
        blockUser,
        unblockUser,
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
