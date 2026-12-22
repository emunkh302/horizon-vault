import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PrivacyShield } from './src/components/PrivacyShield';
import { AppShell } from './src/screens/AppShell';
import { BootScreen } from './src/screens/BootScreen';
import { LockScreen } from './src/screens/LockScreen';
import { SetupScreen } from './src/screens/SetupScreen';
import { AppProvider, useApp } from './src/state/AppProvider';
import { useTheme } from './src/theme';

function Root() {
  const { status } = useApp();
  const { theme, isDark } = useTheme();
  const [shielded, setShielded] = useState(() => AppState.currentState !== 'active');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      setShielded(next !== 'active');
    });
    return () => subscription.remove();
  }, []);

  let content: React.ReactNode;
  if (status === 'booting') content = <BootScreen />;
  else if (status === 'setup') content = <SetupScreen />;
  else if (status === 'locked') content = <LockScreen />;
  else content = <AppShell />;

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.bg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {content}
      {shielded && status !== 'booting' ? <PrivacyShield /> : null}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Root />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
