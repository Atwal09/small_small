export const INPUT_LIMITS = {
  phoneDigits: 10,
  email: 120,
  otp: 6,
  firstName: 24,
  username: 20,
  dob: 10,
  city: 40,
  bio: 240,
  profession: 40,
  education: 50,
  height: 12,
  hangoutTitle: 60,
  hangoutDescription: 280,
  hangoutLocation: 60,
  hangoutDate: 10,
  hangoutTime: 12,
  storyCaption: 120,
  chatMessage: 500,
} as const;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function sanitizePhone10(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, INPUT_LIMITS.phoneDigits);
}

export function isValidPhone10(raw: string): boolean {
  return sanitizePhone10(raw).length === INPUT_LIMITS.phoneDigits;
}

export function sanitizeEmail(raw: string): string {
  return raw.replace(/\s+/g, '').slice(0, INPUT_LIMITS.email);
}

export function isValidEmail(raw: string): boolean {
  return EMAIL_REGEX.test(raw.trim().toLowerCase());
}

export function sanitizeOtp(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, INPUT_LIMITS.otp);
}

export function sanitizeName(raw: string): string {
  return raw
    .replace(/[^a-zA-Z\s'-]/g, '')
    .replace(/\s{2,}/g, ' ')
    .slice(0, INPUT_LIMITS.firstName);
}

export function sanitizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, INPUT_LIMITS.username);
}

export function formatDobInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function validateDob(dob: string): {
  valid: boolean;
  age: number | null;
  error?: string;
} {
  const match = dob.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) {
    return { valid: false, age: null, error: 'Enter DOB as MM/DD/YYYY.' };
  }
  const mm = Number(match[1]);
  const dd = Number(match[2]);
  const yyyy = Number(match[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) {
    return { valid: false, age: null, error: 'Please enter a valid calendar date.' };
  }

  const birth = new Date(yyyy, mm - 1, dd);
  if (
    birth.getFullYear() !== yyyy ||
    birth.getMonth() !== mm - 1 ||
    birth.getDate() !== dd
  ) {
    return { valid: false, age: null, error: 'Please enter a valid calendar date.' };
  }

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }

  if (age < 18) {
    return { valid: false, age, error: 'You must be at least 18 years old.' };
  }
  if (age > 99) {
    return { valid: false, age, error: 'Please check your birth year.' };
  }

  return { valid: true, age };
}

export function sanitizeCity(raw: string): string {
  return raw
    .replace(/[^a-zA-Z\s.,'-]/g, '')
    .replace(/\s{2,}/g, ' ')
    .slice(0, INPUT_LIMITS.city);
}

export function sanitizeLimitedText(raw: string, maxLength: number): string {
  return raw.slice(0, maxLength);
}

