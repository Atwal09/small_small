import { useWindowDimensions } from 'react-native';
import { Layout, Spacing } from '../theme/tokens';

export interface ResponsiveMetrics {
  width: number;
  height: number;
  isLandscape: boolean;
  isCompactPhone: boolean;
  isShortDisplay: boolean;
  isTablet: boolean;
  isLargeTablet: boolean;
  horizontalPadding: number;
  formMaxWidth: number;
  connectionsColumns: number;
  hangoutColumns: number;
  discoverCardHeight: number;
}

/**
 * Provides adaptive layout metrics across compact phones, standard phones,
 * tall/short displays, and portrait/landscape tablets.
 */
export function useResponsive(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();

  const isLandscape = width > height;
  const isCompactPhone = width < 360;
  const isShortDisplay = height < 680;
  const isTablet = width >= 600;
  const isLargeTablet = width >= 900;

  const horizontalPadding = isCompactPhone
    ? Spacing.md
    : isTablet
      ? Spacing.xl
      : Spacing.lg;

  const formMaxWidth = isTablet ? Layout.formMaxWidth : width;
  const connectionsColumns = isLargeTablet ? 4 : isTablet ? 3 : 2;
  const hangoutColumns = isTablet ? 2 : 1;

  // Keep Discover card proportional without clipping action buttons or tab bar
  const reservedVerticalSpace = isShortDisplay ? 220 : 250;
  const maxCardHeight = isTablet ? 560 : 520;
  const minCardHeight = 340;
  const discoverCardHeight = Math.max(
    minCardHeight,
    Math.min(maxCardHeight, height - reservedVerticalSpace),
  );

  return {
    width,
    height,
    isLandscape,
    isCompactPhone,
    isShortDisplay,
    isTablet,
    isLargeTablet,
    horizontalPadding,
    formMaxWidth,
    connectionsColumns,
    hangoutColumns,
    discoverCardHeight,
  };
}

