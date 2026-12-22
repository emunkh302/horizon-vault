import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Delete, FingerprintPattern } from 'lucide-react-native';

import { PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '../core/pin';
import { IS_WEB } from '../platform';
import { useTheme } from '../theme';
import { PrimaryButton } from './Controls';

interface PinKeypadProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  submitLabel: string;
  busy?: boolean;
  disabled?: boolean;
  error?: string | null;
  helper?: string | null;
  onBiometric?: (() => void) | null;
  biometricLabel?: string;
  testIDPrefix?: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function tapFeedback(): void {
  if (IS_WEB) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

export function PinKeypad({
  value,
  onChange,
  onSubmit,
  submitLabel,
  busy = false,
  disabled = false,
  error,
  helper,
  onBiometric,
  biometricLabel = 'Biometrics',
  testIDPrefix = 'pin',
}: PinKeypadProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const slots = Math.max(PIN_MIN_LENGTH, value.length);
  const canSubmit = value.length >= PIN_MIN_LENGTH && !busy && !disabled;
  const keysDisabled = busy || disabled;

  const pressDigit = (digit: string) => {
    if (keysDisabled || value.length >= PIN_MAX_LENGTH) return;
    tapFeedback();
    onChange(value + digit);
  };

  const pressDelete = () => {
    if (keysDisabled || value.length === 0) return;
    tapFeedback();
    onChange(value.slice(0, -1));
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.dots} accessibilityLabel={`${value.length} PIN digits entered`}>
        {Array.from({ length: slots }).map((_, index) => {
          const filled = index < value.length;
          return (
            <View
              key={index}
              style={[
                styles.dot,
                {
                  backgroundColor: filled ? c.accent : 'transparent',
                  borderColor: filled ? c.accent : c.borderStrong,
                },
              ]}
            />
          );
        })}
      </View>

      <View style={styles.messageArea}>
        {error ? (
          <Text style={[styles.error, { color: c.danger }]} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : helper ? (
          <Text style={[styles.helper, { color: c.textMuted }]}>{helper}</Text>
        ) : null}
      </View>

      <View style={styles.keypad}>
        {KEYS.map((digit) => (
          <Pressable
            key={digit}
            testID={`${testIDPrefix}-key-${digit}`}
            accessibilityRole="button"
            accessibilityLabel={digit}
            disabled={keysDisabled}
            onPress={() => pressDigit(digit)}
            style={({ pressed }) => [
              styles.key,
              {
                backgroundColor: pressed ? c.accentSoft : c.surface,
                borderColor: pressed ? c.accent : c.border,
                opacity: keysDisabled ? 0.5 : 1,
              },
            ]}
          >
            <Text style={[styles.keyText, { color: c.text }]}>{digit}</Text>
          </Pressable>
        ))}

        {onBiometric ? (
          <Pressable
            testID={`${testIDPrefix}-biometric`}
            accessibilityRole="button"
            accessibilityLabel={biometricLabel}
            disabled={keysDisabled}
            onPress={() => {
              tapFeedback();
              onBiometric();
            }}
            style={({ pressed }) => [
              styles.key,
              styles.iconKey,
              { backgroundColor: pressed ? c.accentSoft : 'transparent', opacity: keysDisabled ? 0.4 : 1 },
            ]}
          >
            <FingerprintPattern size={28} color={c.accent} strokeWidth={1.9} />
          </Pressable>
        ) : (
          <View style={[styles.key, styles.iconKey]} />
        )}

        <Pressable
          testID={`${testIDPrefix}-key-0`}
          accessibilityRole="button"
          accessibilityLabel="0"
          disabled={keysDisabled}
          onPress={() => pressDigit('0')}
          style={({ pressed }) => [
            styles.key,
            {
              backgroundColor: pressed ? c.accentSoft : c.surface,
              borderColor: pressed ? c.accent : c.border,
              opacity: keysDisabled ? 0.5 : 1,
            },
          ]}
        >
          <Text style={[styles.keyText, { color: c.text }]}>0</Text>
        </Pressable>

        <Pressable
          testID={`${testIDPrefix}-delete`}
          accessibilityRole="button"
          accessibilityLabel="Delete last digit"
          disabled={keysDisabled || value.length === 0}
          onPress={pressDelete}
          style={({ pressed }) => [
            styles.key,
            styles.iconKey,
            {
              backgroundColor: pressed ? c.surfaceMuted : 'transparent',
              opacity: keysDisabled || value.length === 0 ? 0.35 : 1,
            },
          ]}
        >
          <Delete size={26} color={c.textSecondary} strokeWidth={2} />
        </Pressable>
      </View>

      <PrimaryButton
        testID={`${testIDPrefix}-submit`}
        label={busy ? 'Please wait…' : submitLabel}
        onPress={onSubmit}
        disabled={!canSubmit}
        loading={busy}
        style={styles.submit}
      />
      {busy ? <ActivityIndicator size="small" color={c.accent} style={styles.busySpinner} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: 340,
    alignSelf: 'center',
    alignItems: 'center',
  },
  dots: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    minHeight: 20,
    maxWidth: 280,
  },
  dot: {
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 1.6,
  },
  messageArea: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
    marginTop: 4,
  },
  error: {
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 19,
  },
  helper: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 19,
  },
  keypad: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  key: {
    width: '30%',
    height: 62,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconKey: {
    borderColor: 'transparent',
  },
  keyText: {
    fontSize: 25,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  submit: {
    marginTop: 18,
    width: '100%',
  },
  busySpinner: {
    marginTop: 8,
  },
});
