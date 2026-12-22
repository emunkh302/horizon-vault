import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CircleExclamationPoint } from 'lucide-react-native';

import { useTheme } from '../theme';
import { PrimaryButton } from './Controls';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  icon?: React.ReactNode;
}

/** Cross-platform confirmation dialog (native Alert callbacks are unreliable on web). */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
  icon,
}: ConfirmDialogProps) {
  const { theme } = useTheme();
  const c = theme.colors;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={busy ? () => undefined : onCancel}
      statusBarTranslucent
    >
      <View style={[styles.backdrop, { backgroundColor: c.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={busy ? undefined : onCancel}
          accessibilityLabel="Close dialog"
        />
        <View
          style={[
            styles.card,
            { backgroundColor: c.bgElevated, borderColor: c.border },
            theme.shadows.floating,
          ]}
          accessibilityViewIsModal
        >
          <View
            style={[
              styles.iconWrap,
              { backgroundColor: tone === 'danger' ? c.dangerSoft : c.accentSoft },
            ]}
          >
            {icon ?? (
              <CircleExclamationPoint
                size={24}
                color={tone === 'danger' ? c.danger : c.accent}
                strokeWidth={2.1}
              />
            )}
          </View>
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Text style={[styles.message, { color: c.textSecondary }]}>{message}</Text>
          <View style={styles.actions}>
            <PrimaryButton
              label={cancelLabel}
              variant="secondary"
              onPress={onCancel}
              disabled={busy}
              style={styles.action}
              compact
            />
            <PrimaryButton
              label={confirmLabel}
              variant={tone === 'danger' ? 'danger' : 'primary'}
              onPress={onConfirm}
              loading={busy}
              style={styles.action}
              compact
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  action: {
    flex: 1,
  },
});
