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

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const { method = 'GET', token, body, timeoutMs = 10000 } = options;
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
        `Timed out reaching server at ${activeBaseUrl}. Check that the Node.js backend is running.`,
        0,
        'NETWORK_TIMEOUT',
      );
    }
    throw new ApiError(
      `Cannot connect to server at ${activeBaseUrl}. Check Wi-Fi or update Server URL in Settings.`,
      0,
      'NETWORK_ERROR',
    );
  } finally {
    clearTimeout(timer);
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

  signInWithGoogle: (email: string, firstName: string, isSignIn: boolean) =>
    request<{
      session: AuthSession;
      user: UserProfile;
      safetySettings: SafetySettings;
    }>('/api/auth/google', {
      method: 'POST',
      body: { email, firstName, isSignIn },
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

  verifySelfie: (token: string, livenessChecks?: string[]) =>
    request<{
      verified: boolean;
      livenessSummary?: {
        gender: string;
        age: number;
        ageConfirmed18Plus: boolean;
        checksPassed: string[];
      };
      user: UserProfile;
      onboardingStage: OnboardingStage;
    }>('/api/profile/verify', {
      method: 'POST',
      token,
      body: livenessChecks ? { livenessChecks } : undefined,
    }),

  updateSafetySettings: (token: string, patch: Partial<SafetySettings>) =>
    request<{ safetySettings: SafetySettings }>('/api/settings/safety', {
      method: 'PATCH',
      token,
      body: patch,
    }),

  uploadImage: (token: string, base64: string, mimeType = 'image/jpeg') =>
    request<{ relativeUrl: string; url: string }>('/api/uploads', {
      method: 'POST',
      token,
      body: { base64, mimeType },
      timeoutMs: 20000,
    }),

  getDiscover: (token: string, filters: DiscoveryFilters) => {
    const qs = new URLSearchParams({
      maxDistanceKm: String(filters.maxDistanceKm),
      ageMin: String(filters.ageMin),
      ageMax: String(filters.ageMax),
      intent: filters.intent,
      verifiedOnly: String(filters.verifiedOnly),
    }).toString();
    return request<{ profiles: UserProfile[]; canRewind: boolean }>(
      `/api/discover?${qs}`,
      { token },
    );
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

  sendMessage: (token: string, conversationId: string, text: string) =>
    request<{ message: Conversation['messages'][number]; conversation: Conversation }>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', token, body: { text } },
    ),

  markConversationRead: (token: string, conversationId: string) =>
    request<{ ok: boolean }>(
      `/api/messages/conversations/${encodeURIComponent(conversationId)}/read`,
      { method: 'POST', token },
    ),

  getStories: (token: string) =>
    request<{ stories: NearbyStory[] }>('/api/explore/stories', { token }),

  createStory: (token: string, imageUrl: string, caption: string) =>
    request<{ story: NearbyStory }>('/api/explore/stories', {
      method: 'POST',
      token,
      body: { imageUrl, caption },
    }),

  viewStory: (token: string, storyId: string) =>
    request<{ ok: boolean }>(
      `/api/explore/stories/${encodeURIComponent(storyId)}/view`,
      { method: 'POST', token },
    ),

  getHangouts: (token: string) =>
    request<{ hangouts: Hangout[] }>('/api/explore/hangouts', { token }),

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

  registerPushToken: (token: string, pushToken: string, platform = 'android') =>
    request<{ ok: boolean }>('/api/notifications/register', {
      method: 'POST',
      token,
      body: { token: pushToken, platform },
    }),
};
