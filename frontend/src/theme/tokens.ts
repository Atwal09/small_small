/**
 * Affordating Design Tokens
 * Derived strictly from the approved visual references (Screens A–L, O).
 */

export const Colors = {
  primary: '#A91D2E',
  primaryPressed: '#8E1625',
  accent: '#FF5459',
  background: '#FDF9F8',
  surface: '#FFFFFF',
  surfaceTinted: '#FDECEB',
  surfaceDark: '#382C2A',

  textPrimary: '#1C1515',
  textSecondary: '#6E6262',
  textMuted: '#9A8E8E',
  textOnPrimary: '#FFFFFF',

  border: '#EADDDD',
  borderSubtle: '#F2E8E8',

  success: '#107A4D',
  successSurface: '#D9FBE8',
  warning: '#D97706',
  warningSurface: '#FEF3C7',
  error: '#DC2626',
  errorSurface: '#FEE2E2',
  disabled: '#D6CACA',

  overlay: 'rgba(28, 21, 21, 0.55)',
  cardOverlayStart: 'rgba(28, 21, 21, 0)',
  cardOverlayEnd: 'rgba(24, 16, 16, 0.86)',
  chipDarkBg: 'rgba(28, 21, 21, 0.58)',
  translucentWhite: 'rgba(255, 255, 255, 0.92)',
} as const;

export const Spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
} as const;

export const Radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const Typography = {
  display: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
  },
  h1: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
  },
  h2: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700' as const,
    letterSpacing: -0.2,
  },
  h3: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700' as const,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400' as const,
  },
  bodyMedium: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600' as const,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400' as const,
  },
  captionBold: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600' as const,
  },
} as const;

export const Shadows = {
  card: {
    shadowColor: '#1C1515',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  elevated: {
    shadowColor: '#1C1515',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 5,
  },
} as const;

export const Layout = {
  minTouchTarget: 48,
  tabBarHeight: 64,
  formMaxWidth: 520,
} as const;

