import { UserProfile } from '../types/models';

export const NON_BINARY_SUB_IDENTITIES = [
  'Non-binary',
  'Genderqueer',
  'Genderfluid',
  'Agender',
  'Bigender',
  'Trans Woman',
  'Trans Man',
  'Gay',
  'Lesbian',
  'Queer',
] as const;

export const CURRENT_USER_DEFAULT: UserProfile = {
  id: 'me',
  firstName: '',
  username: '',
  age: 24,
  dateOfBirth: '',
  city: '',
  gender: '',
  bio: '',
  openTo: [],
  interests: [],
  photos: [],
  isVerified: false,
  isOnline: true,
};

export const INTEREST_OPTIONS_PRIMARY = [
  'Coffee walks',
  'Street food',
  'Photography',
  'Art & Design',
  'Weekend hikes',
  'Live music',
];

export const INTEREST_OPTIONS_MORE = [
  'Board games',
  'Stand-up comedy',
  'Cycling',
  'Indie films',
  'Cooking',
  'Book clubs',
  'Yoga & fitness',
  'Thrift shopping',
];

export const DIETARY_OPTIONS = [
  'Vegetarian',
  'Vegan',
  'Eggetarian',
  'Non-vegetarian',
  'Prefer not to say',
];
