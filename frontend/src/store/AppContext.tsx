import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { addNotificationResponseReceivedListener } from 'expo-notifications';
import { router } from 'expo-router';
import {
  registerForPushNotificationsAsync,
  ensureNotificationHandler,
  showLocalNotification,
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
  VerificationDecisionState,
  VerificationEvidencePayload,
  VerificationSessionInfo,
} from '../verification/types';
import {
  CURRENT_USER_DEFAULT,
} from '../services/mockData';
import {
  api,
  ApiError,
  AppNotificationItem,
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
  freeRewindsRemaining: number;
  discoveryFilters: DiscoveryFilters;
  connections: ConnectionItem[];
  conversations: Conversation[];
  stories: NearbyStory[];
  archivedStories: NearbyStory[];
  hangouts: Hangout[];
  archivedHangouts: Hangout[];
  blockedUsers: UserProfile[];
  blockedUserIds: string[];
  safetySettings: SafetySettings;
  lastMatchBanner: UserProfile | null;
  notifications: AppNotificationItem[];
  unreadNotificationsCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationsRead: () => Promise<void>;

  // Server config & sync
  setApiBaseUrl: (nextUrl: string) => Promise<boolean>;
  testBackendConnection: () => Promise<boolean>;
  refreshAll: (overrideFilters?: DiscoveryFilters) => Promise<void>;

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
    patch: Partial<UserProfile> & {
      onboardingStage?: OnboardingStage;
      safetySettings?: SafetySettings;
    },
  ) => Promise<void>;
  setOnboardingStage: (stage: OnboardingStage) => Promise<void>;
  getVerificationConfig: () => ReturnType<typeof api.getVerificationConfig>;
  createVerificationSession: () => Promise<VerificationSessionInfo>;
  retryVerificationSession: (verificationId: string) => Promise<VerificationSessionInfo>;
  submitVerificationEvidence: (payload: VerificationEvidencePayload) => Promise<{
    verificationId: string;
    status: VerificationDecisionState;
    manualReviewStatus: string;
    failedReason: string | null;
    confidenceScore: number | null;
    activeTrackingScore?: number | null;
    retryCount: number;
    maxRetries: number;
  }>;
  getVerificationStatus: (verificationId: string) => Promise<{
    verificationId: string;
    status: VerificationDecisionState;
    manualReviewStatus: string;
    failedReason: string | null;
    retryCount: number;
    maxRetries: number;
    expiresAt: number;
    isVerified: boolean;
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
  ) => Promise<{ ok: boolean; error?: string; code?: string }>;
  openOrCreateChatWithProfile: (
    profile: UserProfile,
    isMutualMatch?: boolean,
  ) => Promise<string | null>;
  markConversationRead: (conversationId: string) => Promise<void>;
  setActiveChatId: (conversationId: string | null) => void;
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
    > & { eventTimestamp?: number },
  ) => Promise<void>;
  addStory: (imageUrl: string, caption: string) => Promise<void>;
  deleteStory: (storyId: string) => Promise<void>;
  deleteHangout: (hangoutId: string) => Promise<void>;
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
  showMeIdentities: [],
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
  const [freeRewindsRemaining, setFreeRewindsRemaining] = useState(3);
  const [discoveryFilters, setDiscoveryFilters] =
    useState<DiscoveryFilters>(DEFAULT_FILTERS);
  const [connections, setConnections] = useState<ConnectionItem[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [stories, setStories] = useState<NearbyStory[]>([]);
  const [archivedStories, setArchivedStories] = useState<NearbyStory[]>([]);
  const [hangouts, setHangouts] = useState<Hangout[]>([]);
  const [archivedHangouts, setArchivedHangouts] = useState<Hangout[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<UserProfile[]>([]);
  const [safetySettings, setSafetySettings] = useState<SafetySettings>(DEFAULT_SAFETY);
  const [lastMatchBanner, setLastMatchBanner] = useState<UserProfile | null>(null);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [typingConversationIds, setTypingConversationIds] = useState<string[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const sessionRef = useRef<AuthSession | null>(session);
  const conversationsRef = useRef<Conversation[]>(conversations);
  const currentUserIdRef = useRef<string>(currentUser.id);
  const activeChatIdRef = useRef<string | null>(null);
  const shownMatchIdsRef = useRef<Set<string>>(new Set());
  const filtersHydratedRef = useRef(false);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);
  useEffect(() => {
    currentUserIdRef.current = currentUser.id;
  }, [currentUser.id]);

  const setActiveChatId = useCallback((conversationId: string | null) => {
    activeChatIdRef.current = conversationId;
  }, []);

  const showMatchBannerIfNew = useCallback((profile?: UserProfile | null) => {
    if (!profile) return;
    if (shownMatchIdsRef.current.has(profile.id)) return;
    const alreadyChatting = conversationsRef.current.some(
      (c) => c.participant.id === profile.id && c.messages.length > 0,
    );
    if (alreadyChatting) return;
    shownMatchIdsRef.current.add(profile.id);
    setLastMatchBanner(profile);
  }, []);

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
        const meRes = await api.getMe(activeSession.token);
        const resolvedGenderPref =
          !filtersHydratedRef.current && meRes.safetySettings?.genderPreference
            ? meRes.safetySettings.genderPreference
            : filters.genderPreference || meRes.safetySettings?.genderPreference || 'Everyone';
        const resolvedIdentities =
          !filtersHydratedRef.current && Array.isArray(meRes.safetySettings?.showMeIdentities)
            ? meRes.safetySettings.showMeIdentities
            : filters.showMeIdentities || [];
        const resolvedIntent =
          !filtersHydratedRef.current
            ? meRes.safetySettings?.intentPreference ||
              (meRes.user.openTo?.length === 1 ? meRes.user.openTo[0] : 'All')
            : filters.intent;

        const effectiveFilters: DiscoveryFilters = {
          ...filters,
          genderPreference: resolvedGenderPref,
          showMeIdentities: resolvedIdentities,
          intent: resolvedIntent,
        };
        if (!filtersHydratedRef.current) {
          filtersHydratedRef.current = true;
          setDiscoveryFilters(effectiveFilters);
        }

        const [
          discoverRes,
          connRes,
          convRes,
          storiesRes,
          hangoutsRes,
          blockedRes,
          notifRes,
        ] = await Promise.all([
          api.getDiscover(activeSession.token, effectiveFilters),
          api.getConnections(activeSession.token),
          api.getConversations(activeSession.token),
          api.getStories(activeSession.token),
          api.getHangouts(activeSession.token),
          api.getBlockedUsers(activeSession.token),
          api.getNotifications(activeSession.token).catch(() => ({ notifications: [] })),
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
        if (typeof discoverRes.freeRewindsRemaining === 'number') {
          setFreeRewindsRemaining(discoverRes.freeRewindsRemaining);
        }
        setConnections([...connRes.likesReceived, ...connRes.matches]);
        setConversations(convRes.conversations);
        setStories(storiesRes.stories);
        setArchivedStories(storiesRes.archivedStories || []);
        setHangouts(hangoutsRes.hangouts);
        setArchivedHangouts(hangoutsRes.archivedHangouts || []);
        setBlockedUsers(blockedRes.blocked);
        setNotifications(notifRes.notifications);
        const computedUnread =
          typeof (notifRes as { unreadCount?: number }).unreadCount === 'number'
            ? (notifRes as { unreadCount: number }).unreadCount
            : notifRes.notifications.filter((n) => n.unread).length;
        setUnreadNotificationsCount(computedUnread);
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

    let hasConnectedOnce = false;

    socket.on('connect', () => {
      if (hasConnectedOnce) {
        Promise.all([
          api.getConversations(session.token).then((r) => setConversations(r.conversations)),
          api.getHangouts(session.token).then((r) => setHangouts(r.hangouts)),
          api
            .getConnections(session.token)
            .then((r) => setConnections([...r.likesReceived, ...r.matches])),
          api
            .getNotifications(session.token)
            .then((r) => {
              setNotifications(r.notifications);
              setUnreadNotificationsCount(
                typeof r.unreadCount === 'number'
                  ? r.unreadCount
                  : r.notifications.filter((n) => n.unread).length,
              );
            }),
        ]).catch(() => {});
      }
      hasConnectedOnce = true;
    });

    socket.on(
      'message:created',
      (payload: {
        conversation?: Conversation;
        message?: { senderId?: string; text?: string };
      }) => {
        if (!payload?.conversation) return;
        const updatedConv = payload.conversation;
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === updatedConv.id);
          return exists
            ? prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
            : [updatedConv, ...prev];
        });

        const fromOther =
          payload.message?.senderId &&
          payload.message.senderId !== currentUserIdRef.current;
        if (fromOther && activeChatIdRef.current !== updatedConv.id) {
          void showLocalNotification({
            title: `${updatedConv.participant.firstName || 'New message'} messaged you`,
            body: payload.message?.text || 'Tap to reply',
            data: { type: 'message', conversationId: updatedConv.id },
          });
        }
        api
          .getNotifications(session.token)
          .then((r) => {
              setNotifications(r.notifications);
              setUnreadNotificationsCount(
                typeof r.unreadCount === 'number'
                  ? r.unreadCount
                  : r.notifications.filter((n) => n.unread).length,
              );
            })
          .catch(() => {});
      },
    );

    socket.on('like:received', (payload: { fromUser?: UserProfile }) => {
      const name = payload?.fromUser?.firstName || 'Someone nearby';
      void showLocalNotification({
        title: 'Someone liked you!',
        body: `${name} liked your profile on Affordating.`,
        data: { type: 'like' },
      });
      api
        .getConnections(session.token)
        .then((connRes) => setConnections([...connRes.likesReceived, ...connRes.matches]))
        .catch(() => {});
      api
        .getNotifications(session.token)
        .then((r) => {
              setNotifications(r.notifications);
              setUnreadNotificationsCount(
                typeof r.unreadCount === 'number'
                  ? r.unreadCount
                  : r.notifications.filter((n) => n.unread).length,
              );
            })
        .catch(() => {});
    });

    socket.on(
      'match:created',
      (payload: { profile?: UserProfile; conversation?: Conversation }) => {
        if (!payload?.profile) return;
        showMatchBannerIfNew(payload.profile);
        void showLocalNotification({
          title: "It's a Match!",
          body: `You and ${payload.profile.firstName} liked each other.`,
          data: {
            type: 'match',
            conversationId: payload.conversation?.id,
          },
        });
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
        api
          .getNotifications(session.token)
          .then((r) => {
              setNotifications(r.notifications);
              setUnreadNotificationsCount(
                typeof r.unreadCount === 'number'
                  ? r.unreadCount
                  : r.notifications.filter((n) => n.unread).length,
              );
            })
          .catch(() => {});
      },
    );

    socket.on('hangout:updated', (payload: { hangout?: Hangout }) => {
      const updated = payload?.hangout;
      if (!updated) return;
      setHangouts((prev) => {
        const exists = prev.some((h) => h.id === updated.id);
        return exists
          ? prev.map((h) => (h.id === updated.id ? updated : h))
          : [updated, ...prev];
      });
      if (updated.hostId === currentUserIdRef.current) {
        const pendingCount = (updated.joinRequests || []).filter(
          (r) => r.status === 'pending',
        ).length;
        if (pendingCount > 0) {
          void showLocalNotification({
            title: 'New Hangout Request',
            body: `Someone asked to join "${updated.title}".`,
            data: { type: 'hangout_request' },
          });
        }
      } else if (updated.joinStatus === 'approved') {
        void showLocalNotification({
          title: 'Hangout Request Approved!',
          body: `You are approved for "${updated.title}". Tap to message the host!`,
          data: { type: 'hangout_decision' },
        });
      }
      api
        .getNotifications(session.token)
        .then((r) => {
              setNotifications(r.notifications);
              setUnreadNotificationsCount(
                typeof r.unreadCount === 'number'
                  ? r.unreadCount
                  : r.notifications.filter((n) => n.unread).length,
              );
            })
        .catch(() => {});
    });

    socket.on('hangout:created', () => {
      api
        .getHangouts(session.token)
        .then((res) => {
          setHangouts(res.hangouts);
          setArchivedHangouts(res.archivedHangouts || []);
        })
        .catch(() => {});
    });

    socket.on('hangout:deleted', (payload: { hangoutId?: string }) => {
      const hid = payload?.hangoutId;
      if (hid) {
        setHangouts((prev) => prev.filter((h) => h.id !== hid));
        setArchivedHangouts((prev) => prev.filter((h) => h.id !== hid));
      }
    });

    socket.on('hangout:expired', (payload: { hangoutId?: string; title?: string }) => {
      if (payload?.hangoutId) {
        setHangouts((prev) => prev.filter((h) => h.id !== payload.hangoutId));
      }
      api
        .getHangouts(session.token)
        .then((res) => {
          setHangouts(res.hangouts);
          setArchivedHangouts(res.archivedHangouts || []);
        })
        .catch(() => {});
      void showLocalNotification({
        title: 'Hangout Ended',
        body: payload?.title
          ? `"${payload.title}" timed out and moved to 3-day archives.`
          : 'Your hangout timed out and moved to 3-day archives.',
        data: { type: 'hangout_expired' },
      });
      api
        .getNotifications(session.token)
        .then((r) => {
          setNotifications(r.notifications);
          setUnreadNotificationsCount(
            typeof r.unreadCount === 'number'
              ? r.unreadCount
              : r.notifications.filter((n) => n.unread).length,
          );
        })
        .catch(() => {});
    });

    socket.on('story:created', () => {
      api
        .getStories(session.token)
        .then((res) => {
          setStories(res.stories);
          setArchivedStories(res.archivedStories || []);
        })
        .catch(() => {});
    });

    socket.on('story:deleted', (payload: { storyId?: string }) => {
      const sid = payload?.storyId;
      if (sid) {
        setStories((prev) => prev.filter((s) => s.id !== sid));
        setArchivedStories((prev) => prev.filter((s) => s.id !== sid));
      }
    });

    socket.on('story:expired', (payload: { storyId?: string; caption?: string }) => {
      if (payload?.storyId) {
        setStories((prev) => prev.filter((s) => s.id !== payload.storyId));
      }
      api
        .getStories(session.token)
        .then((res) => {
          setStories(res.stories);
          setArchivedStories(res.archivedStories || []);
        })
        .catch(() => {});
      void showLocalNotification({
        title: 'Story Archived',
        body: 'Your story timed out and is saved in your 3-day archives.',
        data: { type: 'story_expired' },
      });
      api
        .getNotifications(session.token)
        .then((r) => {
          setNotifications(r.notifications);
          setUnreadNotificationsCount(
            typeof r.unreadCount === 'number'
              ? r.unreadCount
              : r.notifications.filter((n) => n.unread).length,
          );
        })
        .catch(() => {});
    });

    socket.on('verification:updated', () => {
      const currentSess = sessionRef.current;
      if (!currentSess) return;
      api
        .getMe(currentSess.token)
        .then(async (meRes) => {
          setCurrentUser(meRes.user);
          if (meRes.onboardingStage !== currentSess.onboardingStage) {
            await persistSession({
              ...currentSess,
              onboardingStage: meRes.onboardingStage,
            });
          }
        })
        .catch(() => {});
    });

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

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && sessionRef.current) {
        const tok = sessionRef.current.token;
        Promise.all([
          api.getConversations(tok).then((r) => setConversations(r.conversations)),
          api.getStories(tok).then((r) => {
            setStories(r.stories);
            setArchivedStories(r.archivedStories || []);
          }),
          api.getHangouts(tok).then((r) => {
            setHangouts(r.hangouts);
            setArchivedHangouts(r.archivedHangouts || []);
          }),
          api.getNotifications(tok).then((r) => {
            setNotifications(r.notifications);
            setUnreadNotificationsCount(
              typeof r.unreadCount === 'number'
                ? r.unreadCount
                : r.notifications.filter((n) => n.unread).length,
            );
          }),
        ]).catch(() => {});
      }
    });

    return () => {
      appSub.remove();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [session?.token, apiBaseUrl, showMatchBannerIfNew, persistSession]);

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

  const refreshAll = async (overrideFilters?: DiscoveryFilters) => {
    if (!session) return;
    await syncWithSession(session, overrideFilters ?? discoveryFilters);
  };

  const refreshNotifications = useCallback(async () => {
    if (!sessionRef.current) return;
    try {
      const res = await api.getNotifications(sessionRef.current.token);
      setNotifications(res.notifications);
      const count =
        typeof res.unreadCount === 'number'
          ? res.unreadCount
          : res.notifications.filter((n) => n.unread).length;
      setUnreadNotificationsCount(count);
    } catch {
      // Keep existing notifications on transient error
    }
  }, []);

  const markNotificationsRead = useCallback(async () => {
    setUnreadNotificationsCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    if (!sessionRef.current) return;
    try {
      await api.markNotificationsRead(sessionRef.current.token);
    } catch {
      // Keep local read state responsive
    }
  }, []);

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
    filtersHydratedRef.current = false;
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
    filtersHydratedRef.current = false;
    await persistSession(res.session);
    return res.session;
  };

  const updateCurrentUser = async (
    patch: Partial<UserProfile> & {
      onboardingStage?: OnboardingStage;
      safetySettings?: SafetySettings;
    },
  ) => {
    if (!session) return;
    const res = await api.updateProfile(session.token, patch);
    setCurrentUser(res.user);
    if (patch.safetySettings) {
      filtersHydratedRef.current = true;
      setSafetySettings(patch.safetySettings);
      setDiscoveryFilters((prev) => ({
        ...prev,
        ...(patch.safetySettings?.genderPreference
          ? { genderPreference: patch.safetySettings.genderPreference }
          : {}),
        ...(patch.safetySettings?.intentPreference
          ? { intent: patch.safetySettings.intentPreference }
          : {}),
      }));
    }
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

  const getVerificationConfig = async () => {
    if (!session) throw new Error('Not authenticated.');
    return api.getVerificationConfig(session.token);
  };

  const createVerificationSession = async (): Promise<VerificationSessionInfo> => {
    if (!session) throw new Error('Not authenticated.');
    return api.createVerificationSession(session.token);
  };

  const retryVerificationSession = async (
    verificationId: string,
  ): Promise<VerificationSessionInfo> => {
    if (!session) throw new Error('Not authenticated.');
    return api.retryVerificationSession(session.token, verificationId);
  };

  const submitVerificationEvidence = async (
    payload: VerificationEvidencePayload,
  ) => {
    if (!session) throw new Error('Not authenticated.');
    const res = await api.submitVerificationEvidence(session.token, payload);
    setCurrentUser(res.user);
    if (res.onboardingStage !== session.onboardingStage) {
      await persistSession({ ...session, onboardingStage: res.onboardingStage });
    }
    return {
      verificationId: res.verificationId,
      status: res.status,
      manualReviewStatus: res.manualReviewStatus,
      failedReason: res.failedReason,
      confidenceScore: res.confidenceScore,
      retryCount: res.retryCount,
      maxRetries: res.maxRetries,
    };
  };

  const getVerificationStatus = async (verificationId: string) => {
    if (!session) throw new Error('Not authenticated.');
    const res = await api.getVerificationStatus(session.token, verificationId);
    if (res.isVerified && !currentUser.isVerified) {
      await syncWithSession(session, discoveryFilters);
    }
    return res;
  };

  const uploadPhoto = async (base64: string, mimeType = 'image/jpeg'): Promise<string> => {
    if (!session) throw new Error('Not authenticated.');
    const res = await api.uploadImage(session.token, base64, mimeType);
    return res.url;
  };

  const resetSessionState = useCallback(() => {
    filtersHydratedRef.current = false;
    shownMatchIdsRef.current.clear();
    setDiscoveryFilters(DEFAULT_FILTERS);
    setCurrentUser(CURRENT_USER_DEFAULT);
    setSafetySettings(DEFAULT_SAFETY);
    setDiscoverProfiles([]);
    setCanRewind(false);
    setFreeRewindsRemaining(3);
    setConnections([]);
    setConversations([]);
    setStories([]);
    setArchivedStories([]);
    setHangouts([]);
    setArchivedHangouts([]);
    setBlockedUsers([]);
    setNotifications([]);
    setUnreadNotificationsCount(0);
    setLastMatchBanner(null);
  }, []);

  const logout = async () => {
    if (session) {
      await api.logout(session.token).catch(() => {});
    }
    await persistSession(null);
    resetSessionState();
  };

  const deactivateAccount = async () => {
    if (session) {
      await api.deactivateAccount(session.token);
    }
    await persistSession(null);
    resetSessionState();
  };

  const deleteAccount = async () => {
    if (session) {
      await api.deleteAccount(session.token);
    }
    await persistSession(null);
    resetSessionState();
  };

  const likeProfile = async (profileId: string) => {
    if (!session) return;
    setDiscoverProfiles((prev) => prev.filter((p) => p.id !== profileId));
    const res = await api.likeProfile(session.token, profileId);
    if (res.matched && res.matchProfile) {
      showMatchBannerIfNew(res.matchProfile);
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
    if (typeof res.freeRewindsRemaining === 'number') {
      setFreeRewindsRemaining(res.freeRewindsRemaining);
    }
    const restored = res.restoredProfile;
    if (restored) {
      setDiscoverProfiles((prev) => [
        restored,
        ...prev.filter((p) => p.id !== restored.id),
      ]);
    }
  };

  const updateDiscoveryFilters = (patch: Partial<DiscoveryFilters>) => {
    filtersHydratedRef.current = true;
    setDiscoveryFilters((prev) => ({ ...prev, ...patch }));
  };

  const dismissMatchBanner = () => setLastMatchBanner(null);

  const respondToLike = async (targetUserId: string, accept: boolean) => {
    if (!session) return;
    const res = await api.respondToLike(session.token, targetUserId, accept);
    if (res.matched && res.matchProfile) {
      showMatchBannerIfNew(res.matchProfile);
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
  ): Promise<{ ok: boolean; error?: string; code?: string }> => {
    if (!session) return { ok: false, error: 'Please sign in first.' };
    const clientMessageId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      const res = await api.sendMessage(
        session.token,
        conversationId,
        text,
        clientMessageId,
      );
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? res.conversation : c)),
      );
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send message.',
        code: err instanceof ApiError ? err.code : undefined,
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

  const deleteStory = async (storyId: string) => {
    if (!session) return;
    setStories((prev) => prev.filter((s) => s.id !== storyId));
    setArchivedStories((prev) => prev.filter((s) => s.id !== storyId));
    await api.deleteStory(session.token, storyId);
  };

  const deleteHangout = async (hangoutId: string) => {
    if (!session) return;
    setHangouts((prev) => prev.filter((h) => h.id !== hangoutId));
    setArchivedHangouts((prev) => prev.filter((h) => h.id !== hangoutId));
    await api.deleteHangout(session.token, hangoutId);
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
    if (patch.genderPreference || patch.intentPreference) {
      setDiscoveryFilters((prev) => ({
        ...prev,
        ...(patch.genderPreference
          ? { genderPreference: patch.genderPreference }
          : {}),
        ...(patch.intentPreference ? { intent: patch.intentPreference } : {}),
      }));
    }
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
        freeRewindsRemaining,
        discoveryFilters,
        connections,
        conversations,
        stories,
        archivedStories,
        hangouts,
        archivedHangouts,
        blockedUsers,
        blockedUserIds,
        safetySettings,
        lastMatchBanner,
        notifications,
        unreadNotificationsCount,
        refreshNotifications,
        markNotificationsRead,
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
        getVerificationConfig,
        createVerificationSession,
        retryVerificationSession,
        submitVerificationEvidence,
        getVerificationStatus,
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
        setActiveChatId,
        toggleHangoutInterest,
        requestJoinHangout,
        decideHangoutRequest,
        createHangout,
        deleteHangout,
        addStory,
        deleteStory,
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
