import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  FingerprintPattern,
  LockKeyhole,
  ShieldCheck,
  WifiOff,
} from 'lucide-react-native';

import { AuthLayout } from '../components/AuthLayout';
import { BrandMark } from '../components/BrandMark';
import { InlineNote, PrimaryButton } from '../components/Controls';
import { PinKeypad } from '../components/PinKeypad';
import { formatDuration } from '../core/dates';
import { IS_WEB } from '../platform';
import { useApp } from '../state/AppProvider';
import { useTheme } from '../theme';

export function LockScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { capabilities, biometricEnabled, unlockWithPin, unlockWithBiometrics } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const autoPrompted = useRef(false);
  const busyRef = useRef(false);

  const biometricsReady = capabilities.available && biometricEnabled && !IS_WEB;

  useEffect(() => {
    if (lockoutUntil === null) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= lockoutUntil) {
        setLockoutUntil(null);
        setError(null);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [lockoutUntil]);

  const tryBiometrics = async (automatic: boolean) => {
    if (busyRef.current || lockoutUntil !== null) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const result = await unlockWithBiometrics();
    busyRef.current = false;
    setBusy(false);
    if (!result.ok) {
      if (automatic) return;
      if (result.code === 'BIOMETRIC_UNAVAILABLE') {
        setError('Biometrics are not available. Use your PIN.');
      } else if (result.code === 'KEY_MISSING') {
        setError('Unlock with your PIN once to restore biometric unlock.');
      } else {
        setError(`${capabilities.label} was not confirmed. Use your PIN or try again.`);
      }
    }
  };

  useEffect(() => {
    if (autoPrompted.current) return;
    if (!biometricsReady) return;
    autoPrompted.current = true;
    // Give the lock screen one frame to appear before the system prompt.
    const timer = setTimeout(() => {
      void tryBiometrics(true);
    }, 380);
    return () => clearTimeout(timer);
    // tryBiometrics reads current refs and props for this first prompt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biometricsReady]);

  const submitPin = async () => {
    if (busyRef.current) return;
    if (pin.length < 6) {
      setError('Enter your 6–12 digit PIN.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const result = await unlockWithPin(pin);
    busyRef.current = false;
    if (!result.ok) {
      setBusy(false);
      setPin('');
      if (result.retryAfterMs !== undefined) {
        const until = Date.now() + result.retryAfterMs;
        setNow(Date.now());
        setLockoutUntil(until);
        setError(`Too many attempts. Try again in ${formatDuration(result.retryAfterMs)}.`);
      } else if (result.code === 'INVALID_PIN') {
        const remaining = result.attemptsRemaining;
        setError(
          typeof remaining === 'number'
            ? `Incorrect PIN. ${remaining} ${remaining === 1 ? 'try' : 'tries'} before a short lock.`
            : 'Incorrect PIN. Try again.',
        );
      } else {
        setError(result.message);
      }
    }
  };

  const lockedFor = lockoutUntil !== null ? Math.max(0, lockoutUntil - now) : 0;
  const displayError =
    lockedFor > 0 ? `Too many attempts. Try again in ${formatDuration(lockedFor)}.` : error;
  const disabled = busy || lockedFor > 0;

  return (
    <AuthLayout>
      <View style={styles.wrap}>
        <View style={[styles.lockPill, { backgroundColor: c.surface, borderColor: c.border }]}>
          <LockKeyhole size={13} color={c.accent} strokeWidth={2.3} />
          <Text style={[styles.lockPillText, { color: c.textSecondary }]}>VAULT LOCKED</Text>
        </View>

        <View style={styles.logoWrap}>
          <BrandMark size={82} />
        </View>

        <Text style={[styles.title, { color: c.text }]}>Welcome back</Text>
        <Text style={[styles.subtitle, { color: c.textSecondary }]}>
          Unlock to see your tasks and private vault.
        </Text>

        {biometricsReady ? (
          <PrimaryButton
            testID="lock-biometric-button"
            label={`Unlock with ${capabilities.label}`}
            icon={FingerprintPattern}
            variant="secondary"
            onPress={() => void tryBiometrics(false)}
            disabled={disabled}
            loading={busy && pin.length === 0}
            style={styles.bioButton}
          />
        ) : null}

        <View style={styles.keypadWrap}>
          <PinKeypad
            testIDPrefix="lock-pin"
            value={pin}
            onChange={(next) => {
              setPin(next);
              if (error && lockedFor === 0) setError(null);
            }}
            onSubmit={() => void submitPin()}
            submitLabel="Unlock Horizon"
            busy={busy && pin.length > 0}
            disabled={disabled}
            error={displayError}
            helper={`${pin.length}/12 digits · Enter your master PIN`}
            onBiometric={biometricsReady ? () => void tryBiometrics(false) : null}
            biometricLabel={`Unlock with ${capabilities.label}`}
          />
        </View>

        {IS_WEB ? (
          <View style={styles.webNote}>
            <InlineNote tone="accent" icon={WifiOff}>
              Browser preview: vault data is kept in memory only and disappears when you refresh.
            </InlineNote>
          </View>
        ) : (
          <View style={styles.footer}>
            <ShieldCheck size={14} color={c.textMuted} strokeWidth={2.1} />
            <Text style={[styles.footerText, { color: c.textMuted }]}>
              AES-256-GCM · PBKDF2-HMAC-SHA256 · On-device only
            </Text>
          </View>
        )}
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
  },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    marginBottom: 16,
  },
  lockPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  logoWrap: {
    marginBottom: 14,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
    maxWidth: 310,
  },
  bioButton: {
    width: '100%',
    maxWidth: 340,
    marginBottom: 16,
  },
  keypadWrap: {
    width: '100%',
  },
  webNote: {
    width: '100%',
    marginTop: 18,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 22,
    paddingHorizontal: 10,
  },
  footerText: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
  },
});
