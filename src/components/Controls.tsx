import React, { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { useTheme } from '../theme';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  compact?: boolean;
}

export function PrimaryButton({
  label,
  onPress,
  icon: Icon,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
  testID,
  compact = false,
}: PrimaryButtonProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const isDisabled = disabled || loading;

  let backgroundColor: string;
  let foreground: string;
  let borderColor: string;
  if (variant === 'primary') {
    backgroundColor = c.accent;
    foreground = c.onAccent;
    borderColor = c.accent;
  } else if (variant === 'danger') {
    backgroundColor = c.danger;
    foreground = c.onDanger;
    borderColor = c.danger;
  } else if (variant === 'secondary') {
    backgroundColor = c.surface;
    foreground = c.text;
    borderColor = c.border;
  } else {
    backgroundColor = 'transparent';
    foreground = c.accent;
    borderColor = 'transparent';
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        {
          backgroundColor,
          borderColor,
          opacity: isDisabled ? 0.45 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.985 : 1 }],
        },
        variant === 'primary' && !isDisabled ? theme.shadows.floating : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={foreground} />
      ) : Icon ? (
        <Icon size={19} color={foreground} strokeWidth={2.2} />
      ) : null}
      <Text style={[styles.buttonText, { color: foreground }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: LucideIcon;
  onPress: () => void;
  label: string;
  color?: string;
  backgroundColor?: string;
  size?: number;
  iconSize?: number;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon: Icon,
  onPress,
  label,
  color,
  backgroundColor,
  size = 42,
  iconSize = 20,
  disabled = false,
  testID,
  style,
}: IconButtonProps) {
  const { theme } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: backgroundColor ?? theme.colors.surfaceMuted,
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      <Icon size={iconSize} color={color ?? theme.colors.text} strokeWidth={2.1} />
    </Pressable>
  );
}

interface ChipProps {
  label: string;
  active?: boolean;
  onPress: () => void;
  icon?: LucideIcon;
  color?: string;
  activeBackground?: string;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function Chip({
  label,
  active = false,
  onPress,
  icon: Icon,
  color,
  activeBackground,
  disabled = false,
  testID,
  style,
}: ChipProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const accent = color ?? c.accent;
  const background = active ? activeBackground ?? c.accentSoft : c.surface;
  const foreground = active ? accent : c.textSecondary;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: background,
          borderColor: active ? accent : c.border,
          opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {Icon ? <Icon size={14} color={foreground} strokeWidth={2.2} /> : null}
      <Text style={[styles.chipText, { color: foreground }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function FieldLabel({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.fieldLabelRow}>
      <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>{children}</Text>
      {right}
    </View>
  );
}

export function InlineNote({
  children,
  tone = 'neutral',
  icon: Icon,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'danger' | 'warning' | 'accent';
  icon?: LucideIcon;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const palette =
    tone === 'danger'
      ? { fg: c.danger, bg: c.dangerSoft, border: c.dangerBorder }
      : tone === 'warning'
        ? { fg: c.warning, bg: c.warningSoft, border: c.warningBorder }
        : tone === 'accent'
          ? { fg: c.accent, bg: c.accentSoft, border: c.accent }
          : { fg: c.textSecondary, bg: c.surfaceMuted, border: c.border };
  return (
    <View
      style={[
        styles.note,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      {Icon ? <Icon size={16} color={palette.fg} strokeWidth={2.1} /> : null}
      <Text style={[styles.noteText, { color: tone === 'neutral' ? c.textSecondary : palette.fg }]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  buttonCompact: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 13,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  chip: {
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  noteText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
  },
});
