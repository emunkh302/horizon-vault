import { Platform, useColorScheme, type ViewStyle } from 'react-native';

import { useApp } from '../state/AppProvider';
import type { Category, Priority, ThemePreference } from '../types/models';

export interface ThemeColors {
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceRaised: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentStrong: string;
  accentSoft: string;
  onAccent: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  info: string;
  infoSoft: string;
  infoBorder: string;
  violet: string;
  violetSoft: string;
  success: string;
  successSoft: string;
  inputBg: string;
  overlay: string;
  tabBar: string;
  switchTrackOff: string;
  shieldBg: string;
  onDanger: string;
  onWarning: string;
  onInfo: string;
  onViolet: string;
  onSuccess: string;
}

export interface Theme {
  isDark: boolean;
  colors: ThemeColors;
  radius: { sm: number; md: number; lg: number; xl: number; pill: number };
  spacing: (units: number) => number;
  shadows: { card: ViewStyle; floating: ViewStyle };
}

const DARK: ThemeColors = {
  bg: '#070C13',
  bgElevated: '#0B121C',
  surface: '#101925',
  surfaceRaised: '#162231',
  surfaceMuted: '#0B141E',
  border: '#213144',
  borderStrong: '#33495F',
  text: '#F3F7FA',
  textSecondary: '#A8B9CA',
  textMuted: '#72879C',
  accent: '#5EEAD4',
  accentStrong: '#2DD4BF',
  accentSoft: 'rgba(45, 212, 191, 0.14)',
  onAccent: '#032B28',
  danger: '#FB7185',
  dangerSoft: 'rgba(251, 113, 133, 0.13)',
  dangerBorder: 'rgba(251, 113, 133, 0.38)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.13)',
  warningBorder: 'rgba(251, 191, 36, 0.34)',
  info: '#7DD3FC',
  infoSoft: 'rgba(56, 189, 248, 0.13)',
  infoBorder: 'rgba(56, 189, 248, 0.32)',
  violet: '#B9A5FF',
  violetSoft: 'rgba(167, 139, 250, 0.15)',
  success: '#6EE7B7',
  successSoft: 'rgba(52, 211, 153, 0.14)',
  inputBg: '#0C1621',
  overlay: 'rgba(2, 6, 12, 0.74)',
  tabBar: '#0B121C',
  switchTrackOff: '#2B3C4F',
  shieldBg: '#070C13',
  onDanger: '#3B0712',
  onWarning: '#3B2603',
  onInfo: '#062A3F',
  onViolet: '#25164F',
  onSuccess: '#043528',
};

const LIGHT: ThemeColors = {
  bg: '#F3F6F4',
  bgElevated: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  surfaceMuted: '#EAF0ED',
  border: '#D9E3DE',
  borderStrong: '#BDCEC6',
  text: '#0E1C22',
  textSecondary: '#455B66',
  textMuted: '#71838C',
  accent: '#0F766E',
  accentStrong: '#0D9488',
  accentSoft: '#DDF5EF',
  onAccent: '#FFFFFF',
  danger: '#D62D4C',
  dangerSoft: '#FDE8EC',
  dangerBorder: '#F2B4C0',
  warning: '#B45309',
  warningSoft: '#FEF1D5',
  warningBorder: '#F2D093',
  info: '#1A6BC9',
  infoSoft: '#E3EEFF',
  infoBorder: '#B6D2F7',
  violet: '#6A46D4',
  violetSoft: '#EEE9FF',
  success: '#0E8760',
  successSoft: '#DDF5EC',
  inputBg: '#F1F5F3',
  overlay: 'rgba(14, 28, 34, 0.45)',
  tabBar: '#FFFFFF',
  switchTrackOff: '#C4D1CB',
  shieldBg: '#F3F6F4',
  onDanger: '#FFFFFF',
  onWarning: '#FFFFFF',
  onInfo: '#FFFFFF',
  onViolet: '#FFFFFF',
  onSuccess: '#FFFFFF',
};

export function getTheme(isDark: boolean): Theme {
  const colors = isDark ? DARK : LIGHT;
  return {
    isDark,
    colors,
    radius: { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 },
    spacing: (units: number) => units * 4,
    shadows: {
      card: Platform.select<ViewStyle>({
        ios: {
          shadowColor: '#000000',
          shadowOpacity: isDark ? 0.28 : 0.08,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
        },
        android: { elevation: isDark ? 2 : 2 },
        default: {},
      }) as ViewStyle,
      floating: Platform.select<ViewStyle>({
        ios: {
          shadowColor: '#000000',
          shadowOpacity: isDark ? 0.4 : 0.16,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
        },
        android: { elevation: 8 },
        default: {},
      }) as ViewStyle,
    },
  };
}

/** Resolve the active theme from the system scheme and the encrypted setting. */
export function useTheme(): {
  theme: Theme;
  isDark: boolean;
  preference: ThemePreference;
} {
  const systemScheme = useColorScheme();
  const { status, settings } = useApp();
  const preference: ThemePreference = status === 'unlocked' ? settings.theme : 'system';
  const isDark =
    preference === 'dark' || (preference === 'system' && systemScheme === 'dark');
  return { theme: getTheme(isDark), isDark, preference };
}

export const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
});

export function priorityTone(theme: Theme, priority: Priority): {
  fg: string;
  bg: string;
  border: string;
} {
  if (priority === 'high') {
    return { fg: theme.colors.danger, bg: theme.colors.dangerSoft, border: theme.colors.dangerBorder };
  }
  if (priority === 'medium') {
    return {
      fg: theme.colors.warning,
      bg: theme.colors.warningSoft,
      border: theme.colors.warningBorder,
    };
  }
  return { fg: theme.colors.info, bg: theme.colors.infoSoft, border: theme.colors.infoBorder };
}

export function categoryTone(theme: Theme, category: Category): {
  fg: string;
  bg: string;
} {
  switch (category) {
    case 'bills':
      return { fg: theme.colors.info, bg: theme.colors.infoSoft };
    case 'birthdays':
      return { fg: theme.isDark ? '#F9A8D4' : '#BE185D', bg: theme.isDark ? 'rgba(244, 114, 182, 0.14)' : '#FCE7F3' };
    case 'personal':
      return { fg: theme.colors.accent, bg: theme.colors.accentSoft };
    case 'checklists':
      return { fg: theme.colors.warning, bg: theme.colors.warningSoft };
    case 'vault':
      return { fg: theme.colors.violet, bg: theme.colors.violetSoft };
    default:
      return { fg: theme.colors.textSecondary, bg: theme.colors.surfaceMuted };
  }
}
