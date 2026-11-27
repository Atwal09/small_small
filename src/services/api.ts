import {
  AuthProvider,
  AuthSession,
  Conversation,
  FREE_MESSAGES_PER_CONVERSATION_LIMIT,
  OnboardingStage,
  UserProfile,
} from '../types/models';
import { CURRENT_USER_DEFAULT } from './mockData';

export interface OtpRequestResult {
  success: boolean;
  message: string;
}

export interface MessageSendValidation {
  allowed: boolean;
  remainingFreeMessages: number | null;
  reason?: string;
}

/**
 * Pure business-rule check for the 7 free messages per user per conversation limit.
 * Mutual matches always have unlimited messaging.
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

/**
 * Mock API service layer designed with clear async contracts so it can be
 * replaced 1:1 with real backend endpoints without touching UI components.
 */
export const mockApi = {
  async requestOtp(
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
  ): Promise<OtpRequestResult> {
    await delay(350);
    if (!contact.trim()) {
      return { success: false, message: 'Please enter a valid contact.' };
    }
    return {
      success: true,
      message:
        provider === 'phone'
          ? `6-digit code sent to ${contact}`
          : `6-digit code sent to ${contact}`,
    };
  },

  async verifyOtp(
    provider: Extract<AuthProvider, 'phone' | 'email'>,
    contact: string,
    code: string,
    isSignIn: boolean,
  ): Promise<{ session: AuthSession; prefillUser?: Partial<UserProfile> }> {
    await delay(400);
    if (code.trim().length !== 6) {
      throw new Error('Please enter the full 6-digit verification code.');
    }

    const onboardingStage: OnboardingStage = isSignIn ? 'complete' : 1;
    return {
      session: {
        token: `mock_tok_${Date.now()}`,
        userId: 'me',
        provider,
        contactLabel: contact,
        onboardingStage,
      },
      prefillUser: isSignIn
        ? CURRENT_USER_DEFAULT
        : {
            firstName: '',
            username: 'hangout_482',
            photos: [],
            isVerified: false,
          },
    };
  },

  async signInWithGoogle(
    isSignIn: boolean,
  ): Promise<{ session: AuthSession; prefillUser: Partial<UserProfile> }> {
    await delay(450);
    return {
      session: {
        token: `mock_google_${Date.now()}`,
        userId: 'me',
        provider: 'google',
        contactLabel: 'ananya.sharma@gmail.com',
        onboardingStage: isSignIn ? 'complete' : 1,
      },
      prefillUser: {
        firstName: 'Ananya',
        username: 'ananya_942',
        dateOfBirth: '08/14/1999',
        city: 'Chandigarh',
        gender: 'Woman',
        photos: [CURRENT_USER_DEFAULT.photos[0]],
      },
    };
  },

  async submitVerificationSelfie(): Promise<{ verified: boolean }> {
    await delay(500);
    return { verified: true };
  },
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

