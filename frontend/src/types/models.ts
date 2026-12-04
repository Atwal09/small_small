export type IntentOption = 'Dating' | 'New friends' | 'Activity buddies';
export type GenderOption = 'Woman' | 'Man' | 'Non-binary';
export type GenderPreference = 'Women' | 'Men' | 'Non-binary' | 'Everyone';
export type AuthProvider = 'google' | 'phone' | 'email';
export type OnboardingStage = 1 | 2 | 3 | 'complete';

export type HangoutCategory =
  | 'All plans'
  | 'Food & Coffee'
  | 'Walks & Outdoors'
  | 'Arts & Culture'
  | 'Games & Social';

export const FREE_MESSAGES_PER_CONVERSATION_LIMIT = 7;

export interface UserProfile {
  id: string;
  firstName: string;
  lastName?: string;
  username: string;
  age: number;
  dateOfBirth: string;
  city: string;
  neighborhood?: string;
  gender: GenderOption | '';
  subGender?: string;
  bio: string;
  openTo: IntentOption[];
  interests: string[];
  profession?: string;
  education?: string;
  height?: string;
  dietary?: string;
  lifestyle?: string;
  photos: string[];
  isVerified: boolean;
  reverificationRequested?: boolean;
  latitude?: number;
  longitude?: number;
  distanceKm?: number;
  isOnline?: boolean;
}

export interface AuthSession {
  token: string;
  userId: string;
  provider: AuthProvider;
  contactLabel: string;
  onboardingStage: OnboardingStage;
}

export interface DiscoveryFilters {
  maxDistanceKm: number;
  ageMin: number;
  ageMax: number;
  intent: IntentOption | 'All';
  genderPreference?: GenderPreference;
  showMeIdentities?: string[];
  verifiedOnly: boolean;
}

export interface ConnectionItem {
  id: string;
  profile: UserProfile;
  kind: 'like_received' | 'match';
  createdAtLabel: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  timestampLabel: string;
  createdAt: number;
}

export interface Conversation {
  id: string;
  participant: UserProfile;
  isMutualMatch: boolean;
  isRequest: boolean;
  lastMessage: string;
  lastMessageTimeLabel: string;
  unreadCount: number;
  /** Enforced business rule: max 7 free messages per user per non-matched conversation. */
  freeMessagesSentByMe: number;
  messages: ChatMessage[];
}

export interface NearbyStory {
  id: string;
  userId: string;
  userName: string;
  avatarUrl: string;
  storyImageUrl: string;
  caption: string;
  timeAgoLabel: string;
  viewed: boolean;
  expiresAt?: number;
  archiveExpiresAt?: number;
}

export interface HangoutJoinRequest {
  userId: string;
  status: 'pending' | 'approved' | 'declined';
  user: UserProfile | null;
}

export interface Hangout {
  id: string;
  hostId: string;
  hostName: string;
  hostAvatarUrl: string;
  distanceKm: number;
  dateLabel: string;
  timeLabel: string;
  location: string;
  category: Exclude<HangoutCategory, 'All plans'>;
  title: string;
  description: string;
  coverImageUrl?: string;
  interestedCount: number;
  maxPeople: number;
  isInterested: boolean;
  hasRequestedJoin: boolean;
  joinStatus?: 'pending' | 'approved' | 'declined' | null;
  joinRequests?: HangoutJoinRequest[];
  expiresAt?: number;
  archiveExpiresAt?: number;
}

export interface SafetySettings {
  showDistance: boolean;
  showOnlineStatus: boolean;
  readReceipts: boolean;
  allowOpenChatNotes: boolean;
  storyExpiryHours?: 6 | 12 | 24 | 48;
  genderPreference?: GenderPreference;
  showMeIdentities?: string[];
  intentPreference?: IntentOption | 'All';
  genderIdentityLabel?: string;
  rewindCount?: number;
  subscriptionTier?: 'free' | 'plus';
  openChatWho?: 'verified' | 'hangouts' | 'everyone';
  filterRepeatedOpeners?: boolean;
  paused?: boolean;
  blindDateOptIn?: boolean;
  reduceMotion?: boolean;
  hapticsEnabled?: boolean;
  accountStatus?: 'active' | 'deactivated' | 'suspended';
  notificationPrefs?: {
    matches?: boolean;
    likes?: boolean;
    messages?: boolean;
    requests?: boolean;
    hangouts?: boolean;
    blindDate?: boolean;
  };
}
