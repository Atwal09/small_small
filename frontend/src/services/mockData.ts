import { UserProfile } from '../types/models';

export const CURRENT_USER_DEFAULT: UserProfile = {
  id: 'me',
  firstName: '',
  username: '',
  age: 24,
  dateOfBirth: '',
  city: 'Chandigarh',
  gender: 'Woman',
  bio: '',
  openTo: ['Dating', 'New friends'],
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
