import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { ShieldCheck } from 'lucide-react-native';

import { useTheme } from '../theme';
import { BrandMark } from './BrandMark';

/**
 * Covers app content when the app is inactive, in the app switcher, or in the
 * background. iOS adds a real blur; Android and web use an opaque shield.
 */
export function PrivacyShield() {
  const { theme, isDark } = useTheme();
  const useBlur = Platform.OS === 'ios';

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.root]}
      pointerEvents="auto"
      accessibilityLabel="Horizon is shielded"
      testID="privacy-shield"
    >
      {useBlur ? (
        <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      ) : null}
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: useBlur ? theme.colors.overlay : theme.colors.shieldBg },
        ]}
      />
      <View style={styles.content}>
        <BrandMark size={72} />
        <View style={styles.titleRow}>
          <ShieldCheck size={18} color={theme.colors.accent} strokeWidth={2.2} />
          <Text style={[styles.title, { color: theme.colors.text }]}>Horizon is shielded</Text>
        </View>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          Your private data is hidden while the app is away.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    zIndex: 9999,
    elevation: 9999,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
  },
});
