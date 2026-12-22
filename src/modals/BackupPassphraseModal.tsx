import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Eye, EyeOff, FileKey, ShieldCheck } from 'lucide-react-native';

import { FieldLabel, InlineNote, PrimaryButton } from '../components/Controls';
import { ScreenModal } from '../components/ScreenModal';
import { MIN_BACKUP_PASSPHRASE_LENGTH } from '../core/backup';
import { MONO_FONT, useTheme } from '../theme';

interface BackupPassphraseModalProps {
  visible: boolean;
  mode: 'export' | 'restore';
  onClose: () => void;
  onSubmit: (passphrase: string) => Promise<void>;
}

export function BackupPassphraseModal({
  visible,
  mode,
  onClose,
  onSubmit,
}: BackupPassphraseModalProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setPassphrase('');
    setConfirm('');
    setShow(false);
    setError(null);
    setBusy(false);
  }, [visible, mode]);

  const isExport = mode === 'export';

  const submit = async () => {
    setError(null);
    if (isExport) {
      if (passphrase.length < MIN_BACKUP_PASSPHRASE_LENGTH) {
        setError(`Use at least ${MIN_BACKUP_PASSPHRASE_LENGTH} characters for the backup passphrase.`);
        return;
      }
      if (passphrase !== confirm) {
        setError('The backup passphrases do not match.');
        return;
      }
    } else if (passphrase.length === 0) {
      setError('Enter the passphrase used for this backup.');
      return;
    }

    setBusy(true);
    try {
      await onSubmit(passphrase);
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'The backup could not be processed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: c.inputBg, borderColor: c.border, color: c.text },
  ];

  return (
    <ScreenModal
      visible={visible}
      title={isExport ? 'Export encrypted backup' : 'Restore from backup'}
      subtitle={
        isExport
          ? 'One encrypted file. Only this passphrase opens it.'
          : 'Choose an encrypted Horizon backup file after entering its passphrase.'
      }
      onClose={busy ? () => undefined : onClose}
      testID="backup-passphrase"
      footer={
        <>
          {error ? (
            <View style={styles.errorWrap}>
              <InlineNote tone="danger">{error}</InlineNote>
            </View>
          ) : null}
          <PrimaryButton
            testID="backup-passphrase-submit"
            label={
              isExport
                ? 'Encrypt & export'
                : 'Choose backup file'
            }
            icon={isExport ? ShieldCheck : FileKey}
            onPress={() => void submit()}
            loading={busy}
          />
        </>
      }
    >
      <InlineNote icon={ShieldCheck}>
        {isExport
          ? 'The backup contains your tasks, checklists, vault items, and settings inside one AES-256-GCM envelope. The passphrase is never stored. If you lose it, the backup cannot be recovered.'
          : 'Horizon decrypts the file on this device to check it. You can cancel before anything is replaced.'}
      </InlineNote>

      <View style={styles.field}>
        <FieldLabel>{isExport ? 'Backup passphrase' : 'Backup passphrase'}</FieldLabel>
        <View
          style={[
            styles.inputWrap,
            { backgroundColor: c.inputBg, borderColor: c.border },
          ]}
        >
          <TextInput
            testID="backup-passphrase-input"
            value={passphrase}
            onChangeText={(text) => {
              setPassphrase(text);
              if (error) setError(null);
            }}
            placeholder={isExport ? 'At least 10 characters' : 'Passphrase used when exporting'}
            placeholderTextColor={c.textMuted}
            selectionColor={c.accent}
            secureTextEntry={!show}
            style={[styles.inputInner, { color: c.text }]}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            maxLength={200}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={show ? 'Hide passphrase' : 'Show passphrase'}
            onPress={() => setShow((current) => !current)}
            hitSlop={8}
            style={styles.eyeButton}
          >
            {show ? (
              <EyeOff size={20} color={c.accent} strokeWidth={2.1} />
            ) : (
              <Eye size={20} color={c.textSecondary} strokeWidth={2.1} />
            )}
          </Pressable>
        </View>
      </View>

      {isExport ? (
        <View style={styles.field}>
          <FieldLabel>Confirm passphrase</FieldLabel>
          <TextInput
            testID="backup-passphrase-confirm"
            value={confirm}
            onChangeText={(text) => {
              setConfirm(text);
              if (error) setError(null);
            }}
            placeholder="Type it again"
            placeholderTextColor={c.textMuted}
            selectionColor={c.accent}
            secureTextEntry={!show}
            style={inputStyle}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            maxLength={200}
          />
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Use a phrase you do not use for your master PIN. A longer phrase is stronger.
          </Text>
        </View>
      ) : null}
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
    fontSize: 15.5,
    fontWeight: '500',
    fontFamily: MONO_FONT,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingLeft: 15,
    paddingRight: 6,
    minHeight: 52,
  },
  inputInner: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '500',
    fontFamily: MONO_FONT,
    paddingVertical: 12,
  },
  eyeButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 8,
    lineHeight: 17,
  },
  errorWrap: {
    marginBottom: 10,
  },
});
