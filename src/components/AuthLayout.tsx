import React, { type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '../theme';

/** Ambient backdrop for the lock and setup screens. It never shows vault data. */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { theme, isDark } = useTheme();
  const c = theme.colors;

  return (
    <LinearGradient
      colors={
        isDark
          ? ['#081522', '#070C13', '#0A1B1C']
          : ['#E4F5EF', '#F4F7F5', '#E8EFFB']
      }
      locations={[0, 0.55, 1]}
      style={styles.root}
    >
      <View pointerEvents="none" style={styles.decor}>
        <View
          style={[
            styles.blob,
            styles.blobTop,
            { backgroundColor: isDark ? 'rgba(45,212,191,0.11)' : 'rgba(13,148,136,0.10)' },
          ]}
        />
        <View
          style={[
            styles.blob,
            styles.blobBottom,
            { backgroundColor: isDark ? 'rgba(129,140,248,0.10)' : 'rgba(99,102,241,0.08)' },
          ]}
        />
      </View>

      <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.inner}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  decor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  blob: {
    position: 'absolute',
    borderRadius: 999,
  },
  blobTop: {
    width: 360,
    height: 360,
    top: -140,
    right: -120,
  },
  blobBottom: {
    width: 420,
    height: 420,
    bottom: -200,
    left: -160,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  inner: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
  },
});
