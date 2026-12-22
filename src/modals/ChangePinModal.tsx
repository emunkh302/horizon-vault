import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyRound } from 'lucide-react-native';

import { FieldLabel, InlineNote, PrimaryButton } from '../components/Controls';
import { ScreenModal } from '../components/ScreenModal';
import { PIN_MAX_LENGTH, PIN_MIN_LENGTH, validatePin } from '../core/pin';
import { useApp } from '../state/AppProvider';
import { MONO_FONT, useTheme } from '../theme';

interface ChangePinModalProps {
  visible: boolean;
  onClose: () => void;
}

export function ChangePinModal({ visible, onClose }: ChangePinModalProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { changePin } = useApp();
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setError(null);
    setBusy(false);
  }, [visible]);

  const submit = async () => {
    setError(null);
    if (!/^\d+$/.test(currentPin) || currentPin.length < PIN_MIN_LENGTH) {
      setError('Enter your current 6–12 digit PIN.');
      return;
    }
    const validation = validatePin(newPin);
    if (!validation.valid) {
      setError(validation.message ?? `Use at least ${PIN_MIN_LENGTH} digits.`);
      return;
    }
    if (newPin !== confirmPin) {
      setError('The new PINs do not match.');
      return;
    }
    if (newPin === currentPin) {
      setError('Choose a PIN that is different from the current one.');
      return;
    }
    setBusy(true);
    const result = await changePin(currentPin, newPin);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onClose();
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: c.inputBg, borderColor: c.border, color: c.text },
  ];

  return (
    <ScreenModal
      visible={visible}
      title="Change master PIN"
      subtitle="Rewraps your vault key. Your encrypted data stays as it is."
      onClose={busy ? () => undefined : onClose}
      testID="change-pin"
      footer={
        <>
          {error ? (
            <View style={styles.errorWrap}>
              <InlineNote tone="danger">{error}</InlineNote>
            </View>
          ) : null}
          <PrimaryButton
            testID="change-pin-save"
            label="Update PIN"
            icon={KeyRound}
            onPress={() => void submit()}
            loading={busy}
          />
        </>
      }
    >
      <InlineNote icon={KeyRound}>
        Your current PIN proves it is you. The new PIN gets a fresh salt and wraps the same random
        vault key with PBKDF2-HMAC-SHA256 and AES-256-GCM.
      </InlineNote>

      <View style={styles.field}>
        <FieldLabel>Current PIN</FieldLabel>
        <TextInput
          testID="change-pin-current"
          value={currentPin}
          onChangeText={(text) => {
            setCurrentPin(text.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH));
            if (error) setError(null);
          }}
          placeholder="Current 6–12 digit PIN"
          placeholderTextColor={c.textMuted}
          selectionColor={c.accent}
          secureTextEntry
          keyboardType="number-pad"
          style={inputStyle}
          autoComplete="off"
          importantForAutofill="no"
          maxLength={PIN_MAX_LENGTH}
        />
      </View>

      <View style={styles.field}>
        <FieldLabel>New PIN</FieldLabel>
        <TextInput
          testID="change-pin-new"
          value={newPin}
          onChangeText={(text) => {
            setNewPin(text.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH));
            if (error) setError(null);
          }}
          placeholder="6–12 digits"
          placeholderTextColor={c.textMuted}
          selectionColor={c.accent}
          secureTextEntry
          keyboardType="number-pad"
          style={inputStyle}
          autoComplete="off"
          importantForAutofill="no"
          maxLength={PIN_MAX_LENGTH}
        />
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Avoid repeated digits or simple sequences like 123456.
        </Text>
      </View>

      <View style={styles.field}>
        <FieldLabel>Confirm new PIN</FieldLabel>
        <TextInput
          testID="change-pin-confirm"
          value={confirmPin}
          onChangeText={(text) => {
            setConfirmPin(text.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH));
            if (error) setError(null);
          }}
          placeholder="Repeat the new PIN"
          placeholderTextColor={c.textMuted}
          selectionColor={c.accent}
          secureTextEntry
          keyboardType="number-pad"
          style={inputStyle}
          autoComplete="off"
          importantForAutofill="no"
          maxLength={PIN_MAX_LENGTH}
        />
      </View>
    </ScreenModal>
  );
}

const styles = StyleSheet.create({
  field: {
    marginTop: 18,
  },
  input: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 15,
    paddingVertical: 13,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: 1.5,
    fontFamily: MONO_FONT,
  },
  hint: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 7,
    lineHeight: 17,
  },
  errorWrap: {
    marginBottom: 10,
  },
});
