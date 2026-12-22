import React, { useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BellRing,
  ChevronRight,
  CloudOff,
  Download,
  FingerprintPattern,
  KeyRound,
  Lock,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  TimerReset,
  Upload,
  WifiOff,
  type LucideIcon,
} from 'lucide-react-native';

import { Chip, InlineNote, PrimaryButton } from '../components/Controls';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { BackupPassphraseModal } from '../modals/BackupPassphraseModal';
import { ChangePinModal } from '../modals/ChangePinModal';
import { useApp } from '../state/AppProvider';
import { useTheme } from '../theme';
import {
  AUTO_LOCK_OPTIONS,
  NAG_INTERVAL_OPTIONS,
  type ThemePreference,
  type VaultSnapshot,
} from '../types/models';

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: LucideIcon }[] = [
  { value: 'system', label: 'System', icon: Smartphone },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <Text style={[styles.sectionLabel, { color: theme.colors.textMuted }]}>{children}</Text>
  );
}

function Divider() {
  const { theme } = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />;
}

function IconTile({
  icon: Icon,
  tone = 'accent',
}: {
  icon: LucideIcon;
  tone?: 'accent' | 'violet' | 'warning' | 'danger';
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toneMap = {
    accent: { fg: c.accent, bg: c.accentSoft },
    violet: { fg: c.violet, bg: c.violetSoft },
    warning: { fg: c.warning, bg: c.warningSoft },
    danger: { fg: c.danger, bg: c.dangerSoft },
  } as const;
  const palette = toneMap[tone];
  return (
    <View style={[styles.iconTile, { backgroundColor: palette.bg }]}>
      <Icon size={19} color={palette.fg} strokeWidth={2.1} />
    </View>
  );
}

export function SettingsScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const {
    settings,
    capabilities,
    biometricEnabled,
    notificationPermission,
    exactAlarmGranted,
    tasks,
    vaultItems,
    updateSettings,
    setNotificationsEnabled,
    enableBiometrics,
    disableBiometrics,
    requestExactAlarms,
    lock,
    exportBackup,
    pickRestoreBackup,
    applyRestore,
    showToast,
  } = useApp();

  const [changePinOpen, setChangePinOpen] = useState(false);
  const [passphraseMode, setPassphraseMode] = useState<'export' | 'restore' | null>(null);
  const [restoreCandidate, setRestoreCandidate] = useState<{
    snapshot: VaultSnapshot;
    fileName: string;
  } | null>(null);
  const [applyingRestore, setApplyingRestore] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);

  const saveSetting = (patch: Parameters<typeof updateSettings>[0]) => {
    void updateSettings(patch).catch(() => showToast('Could not save that setting.', 'danger'));
  };

  const toggleBiometrics = async (value: boolean) => {
    if (bioBusy) return;
    setBioBusy(true);
    try {
      if (value) await enableBiometrics();
      else await disableBiometrics();
    } finally {
      setBioBusy(false);
    }
  };

  const toggleNotifications = async (value: boolean) => {
    if (notifBusy) return;
    setNotifBusy(true);
    try {
      await setNotificationsEnabled(value);
    } finally {
      setNotifBusy(false);
    }
  };

  const allowExactAlarms = async () => {
    const granted = await requestExactAlarms();
    showToast(
      granted ? 'Exact reminder timing is allowed.' : 'Exact timing is still off. Android may delay reminders.',
      granted ? 'success' : 'default',
    );
  };

  const submitPassphrase = async (passphrase: string) => {
    const mode = passphraseMode;
    if (mode === 'export') {
      await exportBackup(passphrase);
      setPassphraseMode(null);
      showToast('Encrypted backup created.', 'success');
      return;
    }
    if (mode === 'restore') {
      const result = await pickRestoreBackup(passphrase);
      setPassphraseMode(null);
      if (result.status === 'confirm') {
        setRestoreCandidate({ snapshot: result.snapshot, fileName: result.fileName });
      }
      return;
    }
  };

  const confirmRestore = async () => {
    if (!restoreCandidate) return;
    setApplyingRestore(true);
    try {
      await applyRestore(restoreCandidate.snapshot);
      setRestoreCandidate(null);
    } catch (error) {
      setRestoreCandidate(null);
      showToast(error instanceof Error ? error.message : 'Restore failed.', 'danger');
    } finally {
      setApplyingRestore(false);
    }
  };

  const biometricSwitchValue = biometricEnabled && capabilities.available;
  const canShowExactAlarm =
    Platform.OS === 'android' && notificationPermission === 'granted';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.eyebrow, { color: c.accent }]}>YOUR VAULT, YOUR RULES</Text>
        <Text style={[styles.title, { color: c.text }]}>Settings</Text>
        <Text style={[styles.subtitle, { color: c.textSecondary }]}>
          Control locking, reminders, appearance, and encrypted backups.
        </Text>

        <SectionLabel>SECURITY</SectionLabel>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.block}>
            <View style={styles.rowTop}>
              <IconTile icon={LockKeyhole} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: c.text }]}>Auto-lock</Text>
                <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                  Lock after Horizon has been in the background. Data is removed from memory.
                </Text>
              </View>
            </View>
            <View style={styles.chipRow}>
              {AUTO_LOCK_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  testID={`settings-autolock-${option.value}`}
                  label={option.label}
                  active={settings.autoLockSeconds === option.value}
                  onPress={() => saveSetting({ autoLockSeconds: option.value })}
                  style={styles.chipFlex}
                />
              ))}
            </View>
          </View>

          <Divider />

          <View style={styles.row}>
            <IconTile icon={FingerprintPattern} />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: c.text }]}>Biometric unlock</Text>
              <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                {capabilities.available
                  ? `${capabilities.label} is ready. Confirm it to turn this on.`
                  : 'No enrolled biometrics are available on this device.'}
              </Text>
            </View>
            <Switch
              testID="settings-biometric-switch"
              value={biometricSwitchValue}
              onValueChange={(value) => void toggleBiometrics(value)}
              disabled={!capabilities.available || bioBusy}
              trackColor={{ false: c.switchTrackOff, true: c.accent }}
              thumbColor={theme.isDark ? '#F8FAFC' : '#FFFFFF'}
              ios_backgroundColor={c.switchTrackOff}
              accessibilityLabel="Biometric unlock"
            />
          </View>

          <Divider />

          <Pressable
            testID="settings-change-pin"
            accessibilityRole="button"
            onPress={() => setChangePinOpen(true)}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.65 : 1 }]}
          >
            <IconTile icon={KeyRound} tone="violet" />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: c.text }]}>Change master PIN</Text>
              <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                Replace the PIN that unwraps your vault key.
              </Text>
            </View>
            <ChevronRight size={19} color={c.textMuted} strokeWidth={2.1} />
          </Pressable>

          <Divider />

          <PrimaryButton
            testID="settings-lock-now"
            label="Lock Horizon now"
            icon={Lock}
            variant="secondary"
            compact
            onPress={lock}
          />
        </View>

        <SectionLabel>REMINDERS</SectionLabel>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.row}>
            <IconTile icon={BellRing} tone="warning" />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: c.text }]}>Local reminders</Text>
              <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                Scheduled on this device only. Notification text is always masked.
              </Text>
            </View>
            <Switch
              testID="settings-notifications-switch"
              value={settings.notificationsEnabled && notificationPermission === 'granted'}
              onValueChange={(value) => void toggleNotifications(value)}
              disabled={notifBusy || Platform.OS === 'web'}
              trackColor={{ false: c.switchTrackOff, true: c.accent }}
              thumbColor={theme.isDark ? '#F8FAFC' : '#FFFFFF'}
              ios_backgroundColor={c.switchTrackOff}
              accessibilityLabel="Local reminders"
            />
          </View>

          <Divider />

          <View style={styles.block}>
            <Text style={[styles.subLabel, { color: c.textSecondary }]}>
              SLOW OVERDUE INTERVAL
            </Text>
            <Text style={[styles.rowDesc, { color: c.textSecondary, marginBottom: 10 }]}>
              Overdue alerts start fast. After the first hours, they repeat at this interval until
              you mark the task done or snooze it.
            </Text>
            <View style={styles.chipRow}>
              {NAG_INTERVAL_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  testID={`settings-nag-${option.value}`}
                  label={option.label}
                  active={settings.nagIntervalMinutes === option.value}
                  disabled={!settings.notificationsEnabled}
                  onPress={() => saveSetting({ nagIntervalMinutes: option.value })}
                  style={styles.chipFlex}
                />
              ))}
            </View>
          </View>

          {canShowExactAlarm ? (
            <>
              <Divider />
              <View style={styles.row}>
                <IconTile icon={TimerReset} tone="violet" />
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: c.text }]}>Exact alarm timing</Text>
                  <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                    {exactAlarmGranted
                      ? 'Allowed. Reminders can fire at the exact due time.'
                      : 'Android may delay reminders until you allow exact alarms.'}
                  </Text>
                </View>
                {exactAlarmGranted ? (
                  <Text style={[styles.onText, { color: c.accent }]}>ON</Text>
                ) : (
                  <PrimaryButton label="Allow" compact onPress={() => void allowExactAlarms()} />
                )}
              </View>
            </>
          ) : null}

          {Platform.OS !== 'web' && notificationPermission === 'denied' ? (
            <View style={styles.deniedWrap}>
              <InlineNote tone="warning">
                System notifications are off. Turn them on in system settings, then enable reminders
                here again.
              </InlineNote>
              <PrimaryButton
                label="Open system settings"
                variant="secondary"
                compact
                icon={BellRing}
                onPress={() => {
                  void Linking.openSettings().catch(() =>
                    showToast('Could not open system settings.', 'danger'),
                  );
                }}
                style={styles.deniedButton}
              />
            </View>
          ) : null}
        </View>

        <SectionLabel>APPEARANCE</SectionLabel>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.block}>
            <Text style={[styles.rowTitle, { color: c.text }]}>Theme</Text>
            <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
              Choose a light or dark interface, or follow the system.
            </Text>
            <View style={[styles.chipRow, styles.themeRow]}>
              {THEME_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  testID={`settings-theme-${option.value}`}
                  label={option.label}
                  icon={option.icon}
                  active={settings.theme === option.value}
                  onPress={() => saveSetting({ theme: option.value })}
                  style={styles.chipFlex}
                />
              ))}
            </View>
          </View>
        </View>

        <SectionLabel>ENCRYPTED BACKUP</SectionLabel>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Pressable
            testID="settings-export"
            accessibilityRole="button"
            onPress={() => setPassphraseMode('export')}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.65 : 1 }]}
          >
            <IconTile icon={Download} />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: c.text }]}>Export encrypted backup</Text>
              <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                Save tasks, checklists, vault items, and settings in one encrypted file.
              </Text>
            </View>
            <ChevronRight size={19} color={c.textMuted} strokeWidth={2.1} />
          </Pressable>

          <Divider />

          <Pressable
            testID="settings-restore"
            accessibilityRole="button"
            onPress={() => setPassphraseMode('restore')}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.65 : 1 }]}
          >
            <IconTile icon={Upload} tone="violet" />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: c.text }]}>Restore from backup</Text>
              <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                Decrypt a Horizon backup on this device and replace current data.
              </Text>
            </View>
            <ChevronRight size={19} color={c.textMuted} strokeWidth={2.1} />
          </Pressable>
        </View>

        <SectionLabel>PRIVACY BY DESIGN</SectionLabel>
        <View
          style={[
            styles.privacyCard,
            { backgroundColor: c.bgElevated, borderColor: c.border },
          ]}
        >
          <View style={styles.privacyHeader}>
            <View style={[styles.privacyIcon, { backgroundColor: c.accentSoft }]}>
              <ShieldCheck size={24} color={c.accent} strokeWidth={2.1} />
            </View>
            <View style={styles.rowText}>
              <Text style={[styles.privacyTitle, { color: c.text }]}>Zero-knowledge by design</Text>
              <Text style={[styles.rowDesc, { color: c.textSecondary }]}>
                Your data and keys stay on this device.
              </Text>
            </View>
          </View>

          <View style={styles.privacyList}>
            <View style={styles.privacyRow}>
              <CloudOff size={17} color={c.accent} strokeWidth={2.1} />
              <Text style={[styles.privacyText, { color: c.textSecondary }]}>
                No cloud sync, no account, no analytics, and no crash reporting.
              </Text>
            </View>
            <View style={styles.privacyRow}>
              <WifiOff size={17} color={c.accent} strokeWidth={2.1} />
              <Text style={[styles.privacyText, { color: c.textSecondary }]}>
                No network calls. The Android release blocks the internet permission.
              </Text>
            </View>
            <View style={styles.privacyRow}>
              <KeyRound size={17} color={c.accent} strokeWidth={2.1} />
              <Text style={[styles.privacyText, { color: c.textSecondary }]}>
                AES-256-GCM payloads. A random 256-bit key lives in device secure storage and is
                wrapped by your PIN with PBKDF2-HMAC-SHA256 (310,000 rounds).
              </Text>
            </View>
            <View style={styles.privacyRow}>
              <LockKeyhole size={17} color={c.accent} strokeWidth={2.1} />
              <Text style={[styles.privacyText, { color: c.textSecondary }]}>
                Screenshots are blocked, app previews are shielded, and notification text never
                shows task or vault details.
              </Text>
            </View>
          </View>
        </View>

        <Text style={[styles.version, { color: c.textMuted }]}>
          Horizon 1.0.0 · Local-first, zero-knowledge vault
        </Text>
      </ScrollView>

      <ChangePinModal visible={changePinOpen} onClose={() => setChangePinOpen(false)} />

      <BackupPassphraseModal
        visible={passphraseMode !== null}
        mode={passphraseMode ?? 'export'}
        onClose={() => setPassphraseMode(null)}
        onSubmit={submitPassphrase}
      />

      <ConfirmDialog
        visible={restoreCandidate !== null}
        title="Restore this backup?"
        message={
          restoreCandidate
            ? `${restoreCandidate.fileName} contains ${restoreCandidate.snapshot.tasks.length} ${
                restoreCandidate.snapshot.tasks.length === 1 ? 'task' : 'tasks'
              } and ${restoreCandidate.snapshot.vaultItems.length} ${
                restoreCandidate.snapshot.vaultItems.length === 1 ? 'vault item' : 'vault items'
              }. Restoring replaces all current tasks, checklists, vault items, and settings on this device.`
            : ''
        }
        confirmLabel="Replace & restore"
        busy={applyingRestore}
        icon={<Upload size={24} color={c.danger} strokeWidth={2.1} />}
        onCancel={() => setRestoreCandidate(null)}
        onConfirm={() => void confirmRestore()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 118,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
  },
  eyebrow: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  title: {
    fontSize: 31,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.9,
  },
  subtitle: {
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 3,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginTop: 24,
    marginBottom: 9,
    marginLeft: 3,
  },
  card: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 14,
  },
  block: {
    gap: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 52,
  },
  rowText: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  rowDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },
  subLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 11,
  },
  chipFlex: {
    flexGrow: 1,
    justifyContent: 'center',
    minWidth: 68,
  },
  themeRow: {
    marginTop: 12,
  },
  onText: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    paddingHorizontal: 4,
  },
  deniedWrap: {
    marginTop: 12,
    gap: 9,
  },
  deniedButton: {
    alignSelf: 'flex-start',
  },
  privacyCard: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 15,
  },
  privacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 13,
  },
  privacyIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  privacyList: {
    gap: 10,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  privacyText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
  },
  version: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 22,
  },
});
