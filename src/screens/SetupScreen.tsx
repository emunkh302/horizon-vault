import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  BellRing,
  CalendarDays,
  CloudOff,
  ShieldCheck,
  WifiOff,
} from 'lucide-react-native';

import { AuthLayout } from '../components/AuthLayout';
import { BrandMark } from '../components/BrandMark';
import { InlineNote, PrimaryButton } from '../components/Controls';
import { PinKeypad } from '../components/PinKeypad';
import { PIN_MAX_LENGTH, PIN_MIN_LENGTH, pinStrengthLabel, validatePin } from '../core/pin';
import { IS_WEB } from '../platform';
import { useApp } from '../state/AppProvider';
import { useTheme } from '../theme';

type Step = 'welcome' | 'create' | 'confirm';

const FEATURES = [
  {
    icon: CalendarDays,
    title: 'One calm view of time',
    body: 'Today, this week, this year. Urgent items rise to the top.',
  },
  {
    icon: BellRing,
    title: 'Reminders that keep asking',
    body: 'High-priority tasks repeat until you finish or snooze them.',
  },
  {
    icon: ShieldCheck,
    title: 'Sealed on this device',
    body: 'Tasks and passwords use AES-256-GCM behind biometrics and a PIN.',
  },
];

export function SetupScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { completeSetup } = useApp();
  const [step, setStep] = useState<Step>('welcome');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = () => {
    setPin('');
    setConfirmPin('');
    setError(null);
    setStep('create');
  };

  const submitCreate = () => {
    const validation = validatePin(pin);
    if (!validation.valid) {
      setError(validation.message ?? `Use at least ${PIN_MIN_LENGTH} digits.`);
      return;
    }
    setError(null);
    setConfirmPin('');
    setStep('confirm');
  };

  const submitConfirm = async () => {
    if (confirmPin !== pin) {
      setConfirmPin('');
      setError('The PINs do not match. Try again.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await completeSetup(pin);
    if (!result.ok) {
      setError(result.message);
      setBusy(false);
      if (result.code === 'WEAK_PIN' || result.code === 'VAULT_EXISTS') {
        setStep('create');
        setPin('');
        setConfirmPin('');
      }
    }
  };

  if (step === 'welcome') {
    return (
      <AuthLayout>
        <View style={styles.welcome}>
          <View style={styles.logoWrap}>
            <BrandMark size={92} />
          </View>
          <View style={[styles.pill, { backgroundColor: c.accentSoft, borderColor: c.accent }]}>
            <CloudOff size={14} color={c.accent} strokeWidth={2.2} />
            <Text style={[styles.pillText, { color: c.accent }]}>LOCAL ONLY · ZERO KNOWLEDGE</Text>
          </View>
          <Text style={[styles.heroTitle, { color: c.text }]}>
            Your life, in view.{'\n'}Your secrets, sealed.
          </Text>
          <Text style={[styles.heroSubtitle, { color: c.textSecondary }]}>
            Horizon keeps every deadline and password on this device. Nothing leaves it.
          </Text>

          <View style={styles.featureList}>
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <View key={feature.title} style={styles.featureRow}>
                  <View style={[styles.featureIcon, { backgroundColor: c.surface, borderColor: c.border }]}>
                    <Icon size={19} color={c.accent} strokeWidth={2.1} />
                  </View>
                  <View style={styles.featureText}>
                    <Text style={[styles.featureTitle, { color: c.text }]}>{feature.title}</Text>
                    <Text style={[styles.featureBody, { color: c.textSecondary }]}>{feature.body}</Text>
                  </View>
                </View>
              );
            })}
          </View>

          {IS_WEB ? (
            <View style={styles.webNote}>
              <InlineNote tone="accent" icon={WifiOff}>
                Browser preview keeps data in memory only. Refreshing erases it. Use the iOS or
                Android build for encrypted storage and reminders.
              </InlineNote>
            </View>
          ) : null}

          <PrimaryButton
            testID="setup-start"
            label="Create my private vault"
            onPress={start}
            icon={ShieldCheck}
            style={styles.cta}
          />
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            No account. No cloud. No analytics. No tracking.
          </Text>
        </View>
      </AuthLayout>
    );
  }

  const isConfirm = step === 'confirm';
  const currentPin = isConfirm ? confirmPin : pin;
  const setCurrentPin = isConfirm ? setConfirmPin : setPin;
  const validation = validatePin(pin);

  return (
    <AuthLayout>
      <View style={styles.pinStep}>
        <BrandMark size={62} />
        <Text style={[styles.stepEyebrow, { color: c.accent }]}>
          {isConfirm ? 'ONE MORE TIME' : 'STEP 1 OF 1'}
        </Text>
        <Text style={[styles.stepTitle, { color: c.text }]}>
          {isConfirm ? 'Confirm your master PIN' : 'Choose your master PIN'}
        </Text>
        <Text style={[styles.stepSubtitle, { color: c.textSecondary }]}>
          {isConfirm
            ? 'Enter the same PIN again to seal your vault.'
            : `Use ${PIN_MIN_LENGTH} to ${PIN_MAX_LENGTH} digits. This PIN unlocks your vault if biometrics are unavailable.`}
        </Text>

        <View style={styles.keypadWrap}>
          <PinKeypad
            testIDPrefix="setup-pin"
            value={currentPin}
            onChange={(next) => {
              setCurrentPin(next);
              if (error) setError(null);
            }}
            onSubmit={() => {
              if (isConfirm) void submitConfirm();
              else submitCreate();
            }}
            submitLabel={isConfirm ? 'Create vault' : 'Continue'}
            busy={busy}
            error={error ?? (isConfirm ? null : validation.message)}
            helper={
              isConfirm
                ? `${currentPin.length} of ${pin.length} digits entered`
                : pinStrengthLabel(currentPin)
            }
          />
        </View>

        <View style={styles.stepActions}>
          <PrimaryButton
            label={isConfirm ? 'Back to PIN' : 'Back'}
            variant="ghost"
            compact
            disabled={busy}
            onPress={() => {
              setError(null);
              if (isConfirm) {
                setConfirmPin('');
                setStep('create');
              } else {
                setPin('');
                setStep('welcome');
              }
            }}
          />
        </View>
        <View style={styles.securityNote}>
          <InlineNote icon={ShieldCheck}>
            Your PIN is never stored. It unwraps a random 256-bit key using PBKDF2-HMAC-SHA256.
          </InlineNote>
        </View>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  welcome: {
    alignItems: 'center',
  },
  logoWrap: {
    marginBottom: 14,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    marginBottom: 16,
  },
  pillText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  heroTitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '800',
    letterSpacing: -0.9,
    textAlign: 'center',
  },
  heroSubtitle: {
    fontSize: 15.5,
    lineHeight: 23,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 340,
  },
  featureList: {
    width: '100%',
    gap: 14,
    marginTop: 26,
    marginBottom: 18,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  featureIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    flex: 1,
    gap: 2,
    paddingTop: 1,
  },
  featureTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  featureBody: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  webNote: {
    width: '100%',
    marginBottom: 14,
  },
  cta: {
    width: '100%',
    marginTop: 4,
  },
  footnote: {
    fontSize: 12.5,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 14,
  },
  pinStep: {
    alignItems: 'center',
  },
  stepEyebrow: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 16,
    marginBottom: 8,
  },
  stepTitle: {
    fontSize: 27,
    lineHeight: 33,
    fontWeight: '800',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  stepSubtitle: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 22,
    maxWidth: 340,
  },
  keypadWrap: {
    width: '100%',
  },
  stepActions: {
    marginTop: 6,
  },
  securityNote: {
    width: '100%',
    marginTop: 18,
  },
});
