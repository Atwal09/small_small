import {
  AuthProvider,
  AuthSession,
  ConnectionItem,
  Conversation,
  DiscoveryFilters,
  FREE_MESSAGES_PER_CONVERSATION_LIMIT,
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
import { getDefaultApiBaseUrl, normalizeBaseUrl } from '../config/apiConfig';

export interface OtpRequestResult {
  success: boolean;
  message: string;
  delivery?: 'email' | 'dev';
  devOtp?: string;
}

export interface BackendAuthConfig {
  googleOAuthEnabled: boolean;
  emailDeliveryConfigured: boolean;
  emailProvider: string;
  allowDevOtp: boolean;
}

export interface AppNotificationItem {
  id: string;
  type:
    | 'like'
    | 'match'
    | 'message'
    | 'hangout_request'
    | 'hangout_approved'
    | 'hangout_expired'
    | 'story_expired'
    | 'verification';
  title: string;
  body: string;
  avatarUrl?: string;
  timeLabel: string;
  createdAt: number;
  route: string;
  unread?: boolean;
}

export interface MessageSendValidation {
  allowed: boolean;
  remainingFreeMessages: number | null;
  reason?: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 500, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Pure business-rule check for the 7 free messages per user per conversation limit.
 * Mutual matches always have unlimited messaging (authoritatively enforced on backend too).
 */
export function validateMessageAllowance(
  conversation: Pick<Conversation, 'isMutualMatch' | 'freeMessagesSentByMe'>,
): MessageSendValidation {
  if (conversation.isMutualMatch) {
    return { allowed: true, remainingFreeMessages: null };
  }

  const remaining = Math.max(
    0,
    FREE_MESSAGES_PER_CONVERSATION_LIMIT - conversation.freeMessagesSentByMe,
  );

  if (remaining <= 0) {
    return {
      allowed: false,
      remainingFreeMessages: 0,
      reason: `You have used all ${FREE_MESSAGES_PER_CONVERSATION_LIMIT} free messages in this conversation. Match mutually or upgrade to Affordating+ to continue.`,
    };
  }

  return {
    allowed: true,
    remainingFreeMessages: remaining,
  };
}


let activeBaseUrl = getDefaultApiBaseUrl();

export function setActiveApiBaseUrl(url: string): string {
  activeBaseUrl = normalizeBaseUrl(url);
  return activeBaseUrl;
}

export function getActiveApiBaseUrl(): string {
  return activeBaseUrl;
}

async function requestOnce<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const { method = 'GET', token, body, timeoutMs = 25000 } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${activeBaseUrl}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const text = await res.text();
    const json = text ? JSON.parse(text) : {};

    if (!res.ok) {
      throw new ApiError(
        json.error || json.message || `Request failed (${res.status})`,
        res.status,
        json.code,
      );
    }

    return json as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        'Connection timed out. Please check your internet and try again.',
        0,
        'NETWORK_TIMEOUT',
      );
    }
    throw new ApiError(
      'Unable to reach Affordating right now. Please check your internet connection.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  try {
    return await requestOnce<T>(path, options);
  } catch (err) {
    // Auto-retry idempotent GET requests once on transient cold-start/Wi-Fi blip.
    // Never retry POST/PATCH/DELETE to prevent duplicate messages or actions.
    const isGet = !options.method || options.method === 'GET';
    if (isGet && err instanceof ApiError && err.status === 0) {
      await new Promise((r) => setTimeout(r, 700));
      return requestOnce<T>(path, options);
    }
    throw err;
  }
}

export const api = {
  checkHealth: () =>
    request<{
      ok: boolean;
      service: string;
      stack?: Record<string, unknown>;
    }>('/health', { timeoutMs: 8000 }),

  getAuthConfig: () =>
    request<BackendAuthConfig>('/api/auth/config', { timeoutMs: 6000 }),

  requestOtp: (provider: Extract<AuthProvider, 'phone' | 'email'>, contact: string) =>
    request<OtpRequestResult>('/api/auth/request-otp', {
      method: 'POST',
      body: { provider, contact },
    }),

  verifyOtp: (
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
    code: string,
    isSignIn: boolean,
  ) =>
    request<{
      session: AuthSession;
      user: UserProfile;
      safetySettings: SafetySettings;
    }>('/api/auth/verify-otp', {
      method: 'POST',
      body: { provider, contact, code, isSignIn },
    }),

  startGoogleOAuth: (mode: 'signin' | 'signup', redirectUri: string) => {
    const qs = new URLSearchParams({ mode, redirectUri }).toString();
    return request<{ authUrl: string; callbackUrl: string }>(
      `/api/auth/google/start?${qs}`,
    );
  },

  exchangeGoogleCode: (code: string) =>
    request<{
      session: AuthSession;
      user: UserProfile;
      safetySettings: SafetySettings;
    }>('/api/auth/google/exchange', {
      method: 'POST',
      body: { code },
    }),

  getMe: (token: string) =>
    request<{
      user: UserProfile;
      onboardingStage: OnboardingStage;
      safetySettings: SafetySettings;
      blockedUserIds: string[];
    }>('/api/auth/me', { token }),

  logout: (token: string) =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', token }),

  deactivateAccount: (token: string) =>
    request<{ ok: boolean }>('/api/auth/deactivate', { method: 'POST', token }),

  deleteAccount: (token: string) =>
    request<{ ok: boolean }>('/api/auth/account', { method: 'DELETE', token }),

  updateProfile: (
    token: string,
    patch: Partial<UserProfile> & { onboardingStage?: OnboardingStage },
  ) =>
    request<{ user: UserProfile; onboardingStage: OnboardingStage }>(
      '/api/profile/me',
      { method: 'PATCH', token, body: patch },
    ),

  getVerificationConfig: (token: string) =>
    request<{
      faceLandmarkerModelUrl: string;
      padModelUrl: string | null;
      sessionTtlMs: number;
      maxRetries: number;
      privacyDisclosure: {
        onDeviceOnly: boolean;
        continuousFootageUploaded: boolean;
        rawBiometricsStored: boolean;
        adminMetadataShared: string;
      };
    }>('/api/verification/config', { token }),

  createVerificationSession: (token: string) =>
    request<VerificationSessionInfo>('/api/verification/sessions', {
      method: 'POST',
      token,
    }),

  retryVerificationSession: (token: string, verificationId: string) =>
    request<VerificationSessionInfo>(
      `/api/verification/sessions/${encodeURIComponent(verificationId)}/retry`,
      { method: 'POST', token },
    ),

  submitVerificationEvidence: (
    token: string,
    payload: VerificationEvidencePayload,
  ) =>
    request<{
      verificationId: string;
      status: VerificationDecisionState;
      manualReviewStatus: string;
      failedReason: string | null;
      confidenceScore: number | null;
      activeTrackingScore?: number | null;
      retryCount: number;
      maxRetries: number;
      user: UserProfile;
      onboardingStage: OnboardingStage;
    }>(`/api/verification/sessions/${encodeURIComponent(payload.verificationId)}/submit`, {
      method: 'POST',
      token,
      body: payload,
    }),

  getVerificationStatus: (token: string, verificationId: string) =>
    request<{
      verificationId: string;
      status: VerificationDecisionState;
      manualReviewStatus: string;
      failedReason: string | null;
      retryCount: number;
      maxRetries: number;
      expiresAt: number;
      isVerified: boolean;
    }>(`/api/verification/sessions/${encodeURIComponent(verificationId)}/status`, {
      token,
    }),

  updateSafetySettings: (token: string, patch: Partial<SafetySettings>) =>
    request<{ safetySettings: SafetySettings }>('/api/settings/safety', {
      method: 'PATCH',
      token,
      body: patch,
    }),

  uploadImage: (token: string, base64: string, mimeType = 'image/jpeg') => {
    const allowedMimes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
    const normalizedMime = mimeType.toLowerCase().trim();
    if (!allowedMimes.has(normalizedMime)) {
      return Promise.reject(
        new ApiError('Unsupported image format. Please use JPG, PNG, or WEBP.', 400, 'INVALID_IMAGE_MIME'),
      );
    }
    if (!base64 || base64.length > 8_500_000) {
      return Promise.reject(
        new ApiError('Image is too large (maximum 6 MB).', 400, 'IMAGE_TOO_LARGE'),
      );
    }
    return request<{ relativeUrl: string; url: string }>('/api/uploads', {
      method: 'POST',
      token,
      body: { base64, mimeType: normalizedMime },
      timeoutMs: 20000,
    });
  },

  getDiscover: (token: string, filters: DiscoveryFilters) => {
    const params: Record<string, string> = {
      maxDistanceKm: String(filters.maxDistanceKm),
      ageMin: String(filters.ageMin),
      ageMax: String(filters.ageMax),
      intent: filters.intent,
      genderPreference: filters.genderPreference || 'Everyone',
      verifiedOnly: String(filters.verifiedOnly),
    };
    if (filters.showMeIdentities && filters.showMeIdentities.length > 0) {
      params.identities = filters.showMeIdentities.join(',');
    }
    const qs = new URLSearchParams(params).toString();
    return request<{
      profiles: UserProfile[];
      canRewind: boolean;
      freeRewindsRemaining?: number;
      rewindLimit?: number;
    }>(`/api/discover?${qs}`, { token });
  },

  likeProfile: (token: string, targetUserId: string) =>
    request<{
      matched: boolean;
      matchProfile?: UserProfile;
      conversation?: Conversation;
    }>('/api/discover/like', {
      method: 'POST',
      token,
      body: { targetUserId },
    }),

  passProfile: (token: string, targetUserId: string) =>
    request<{ ok: boolean }>('/api/discover/pass', {
      method: 'POST',
      token,
      body: { targetUserId },
    }),

  rewindPass: (token: string) =>
    request<{
      ok: boolean;
      restoredProfile: UserProfile | null;
      canRewind: boolean;
      freeRewindsRemaining?: number;
      rewindLimit?: number;
    }>('/api/discover/rewind', { method: 'POST', token }),

  getConnections: (token: string) =>
    request<{ likesReceived: ConnectionItem[]; matches: ConnectionItem[] }>(
      '/api/connections',
      { token },
    ),

  respondToLike: (token: string, targetUserId: string, accept: boolean) =>
    request<{
      matched: boolean;
      matchProfile?: UserProfile;
      conversation?: Conversation;
    }>(`/api/connections/${encodeURIComponent(targetUserId)}/respond`, {
      method: 'POST',
      token,
      body: { accept },
    }),

  unmatchUser: (token: string, targetUserId: string) =>
    request<{ ok: boolean }>(
      `/api/connections/${encodeURIComponent(targetUserId)}/unmatch`,
      { method: 'POST', token },
    ),

  getConversations: (token: string) =>
    request<{ conversations: Conversation[] }>('/api/messages/conversations', {
      token,
    }),

  openConversation: (token: string, targetUserId: string) =>
    request<{ conversation: Conversation }>('/api/messages/conversations/open', {
      method: 'POST',
      token,
      body: { targetUserId },
    }),

  sendMessage: (
    token: string,
    conversationId: string,
    text: string,
    clientMessageId?: string,
  ) =>
    request<{ message: Conversation['messages'][number]; conversation: Conversation }>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', token, body: { text, clientMessageId } },
    ),

  markConversationRead: (token: string, conversationId: string) =>
    request<{ ok: boolean }>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/read`,
      { method: 'POST', token },
    ),

  getStories: (token: string) =>
    request<{ stories: NearbyStory[]; archivedStories?: NearbyStory[] }>(
      '/api/explore/stories',
      { token },
    ),

  createStory: (token: string, imageUrl: string, caption: string) =>
    request<{ story: NearbyStory }>('/api/explore/stories', {
      method: 'POST',
      token,
      body: { imageUrl, caption },
    }),

  deleteStory: (token: string, storyId: string) =>
    request<{ ok: boolean }>(
      `/api/explore/stories/${encodeURIComponent(storyId)}`,
      { method: 'DELETE', token },
    ),

  viewStory: (token: string, storyId: string) =>
    request<{ ok: boolean }>(
      `/api/explore/stories/${encodeURIComponent(storyId)}/view`,
      { method: 'POST', token },
    ),

  getHangouts: (token: string) =>
    request<{ hangouts: Hangout[]; archivedHangouts?: Hangout[] }>(
      '/api/explore/hangouts',
      { token },
    ),

  deleteHangout: (token: string, hangoutId: string) =>
    request<{ ok: boolean }>(
      `/api/explore/hangouts/${encodeURIComponent(hangoutId)}`,
      { method: 'DELETE', token },
    ),

  createHangout: (
    token: string,
    input: {
      title: string;
      description: string;
      location: string;
      dateLabel: string;
      timeLabel: string;
      category: Hangout['category'];
      maxPeople: number;
      coverImageUrl?: string;
      eventTimestamp?: number;
    },
  ) =>
    request<{ hangout: Hangout }>('/api/explore/hangouts', {
      method: 'POST',
      token,
      body: input,
    }),

  toggleHangoutInterest: (token: string, hangoutId: string) =>
    request<{ hangout: Hangout }>(
      `/api/explore/hangouts/${encodeURIComponent(hangoutId)}/interest`,
      { method: 'POST', token },
    ),

  requestJoinHangout: (token: string, hangoutId: string) =>
    request<{ hangout: Hangout }>(
      `/api/explore/hangouts/${encodeURIComponent(hangoutId)}/join`,
      { method: 'POST', token },
    ),

  decideHangoutRequest: (
    token: string,
    hangoutId: string,
    userId: string,
    decision: 'approved' | 'declined',
  ) =>
    request<{ hangout: Hangout }>(
      `/api/explore/hangouts/${encodeURIComponent(hangoutId)}/requests/${encodeURIComponent(userId)}/decision`,
      { method: 'POST', token, body: { decision } },
    ),

  getBlockedUsers: (token: string) =>
    request<{ blocked: UserProfile[] }>('/api/safety/blocked', { token }),

  blockUser: (token: string, targetUserId: string) =>
    request<{ ok: boolean }>('/api/safety/block', {
      method: 'POST',
      token,
      body: { targetUserId },
    }),

  unblockUser: (token: string, targetUserId: string) =>
    request<{ ok: boolean }>('/api/safety/unblock', {
      method: 'POST',
      token,
      body: { targetUserId },
    }),

  reportUser: (token: string, targetUserId: string, reason: string) =>
    request<{ ok: boolean }>('/api/safety/report', {
      method: 'POST',
      token,
      body: { targetUserId, reason },
    }),

  getNotifications: (token: string) =>
    request<{
      notifications: AppNotificationItem[];
      unreadCount?: number;
      lastSeenAt?: number;
    }>('/api/notifications', {
      token,
    }),

  markNotificationsRead: (token: string) =>
    request<{ ok: boolean; unreadCount: number; lastSeenAt: number }>(
      '/api/notifications/mark-read',
      { method: 'POST', token },
    ),

  registerPushToken: (token: string, pushToken: string, platform = 'android') =>
    request<{ ok: boolean }>('/api/notifications/register', {
      method: 'POST',
      token,
      body: { token: pushToken, platform },
    }),

  getBlindDateStatus: (token: string) =>
    request<{
      status: 'idle' | 'paired';
      conversationId: string | null;
      revealed: boolean;
      myRevealed?: boolean;
      partner: {
        id: string;
        firstName: string;
        age: number;
        city: string;
        interests: string[];
        bio: string;
        photoUrl: string | null;
      } | null;
    }>('/api/explore/blind-date/status', { token }),

  joinBlindDate: (token: string) =>
    request<{
      status: 'paired';
      conversationId: string;
      revealed: boolean;
      myRevealed: boolean;
      partner: {
        id: string;
        firstName: string;
        age: number;
        city: string;
        interests: string[];
        bio: string;
        photoUrl: string | null;
      };
    }>('/api/explore/blind-date/join', { method: 'POST', token }),

  revealBlindDate: (token: string) =>
    request<{
      revealed: boolean;
      myRevealed: boolean;
      conversationId: string;
      partner: {
        id: string;
        firstName: string;
        age: number;
        city: string;
        interests: string[];
        bio: string;
        photoUrl: string | null;
      } | null;
    }>('/api/explore/blind-date/reveal', { method: 'POST', token }),

  leaveBlindDate: (token: string) =>
    request<{ ok: boolean }>('/api/explore/blind-date/leave', {
      method: 'POST',
      token,
    }),
};
