export const FREE_MESSAGES_PER_CONVERSATION_LIMIT = 7;

export type AdminRole =
  | 'super_admin'
  | 'moderator'
  | 'verification_reviewer'
  | 'support_admin'
  | 'analyst';

export type VerificationDecisionState =
  | 'INITIALIZING'
  | 'FACE_DETECTION'
  | 'ACTIVE_CHALLENGE'
  | 'PASSIVE_LIVENESS'
  | 'RESULT_PENDING'
  | 'VERIFIED'
  | 'FAILED'
  | 'RETRY_REQUIRED'
  | 'MANUAL_REVIEW';

export const API_ENDPOINTS = {
  auth: '/api/auth',
  profile: '/api/profile',
  discover: '/api/discover',
  connections: '/api/connections',
  messages: '/api/messages',
  explore: '/api/explore',
  safety: '/api/safety',
  uploads: '/api/uploads',
  notifications: '/api/notifications',
  verification: '/api/verification',
  adminAuth: '/api/admin/auth',
  admin: '/api/admin',
} as const;
