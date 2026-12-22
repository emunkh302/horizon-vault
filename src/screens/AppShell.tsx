import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CircleCheck,
  CircleExclamationPoint,
  KeyRound,
  ListTodo,
  Settings,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react-native';

import { BrandMark } from '../components/BrandMark';
import { VaultItemModal } from '../modals/VaultItemModal';
import { TaskEditorModal } from '../modals/TaskEditorModal';
import { useApp } from '../state/AppProvider';
import { useTheme } from '../theme';
import type { Task, VaultItem } from '../types/models';
import { DashboardScreen } from './DashboardScreen';
import { SettingsScreen } from './SettingsScreen';
import { VaultScreen } from './VaultScreen';

type TabKey = 'home' | 'vault' | 'settings';

const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'home', label: 'Home', icon: ListTodo },
  { key: 'vault', label: 'Vault', icon: KeyRound },
  { key: 'settings', label: 'Settings', icon: Settings },
];

/** Below this width the app uses a bottom tab bar. At or above it, a side rail. */
const DESKTOP_BREAKPOINT = 960;

export function AppShell() {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isWide = width >= DESKTOP_BREAKPOINT;
  const { toast, dismissToast } = useApp();

  const [tab, setTab] = useState<TabKey>('home');
  const [taskModal, setTaskModal] = useState<{ visible: boolean; taskId: string | null }>({
    visible: false,
    taskId: null,
  });
  const [vaultModal, setVaultModal] = useState<{ visible: boolean; itemId: string | null }>({
    visible: false,
    itemId: null,
  });

  const openTask = (task: Task | null) => setTaskModal({ visible: true, taskId: task?.id ?? null });
  const closeTask = () => setTaskModal({ visible: false, taskId: null });
  const openVaultItem = (item: VaultItem | null) =>
    setVaultModal({ visible: true, itemId: item?.id ?? null });
  const closeVaultItem = () => setVaultModal({ visible: false, itemId: null });

  const ToastIcon =
    toast?.tone === 'success'
      ? CircleCheck
      : toast?.tone === 'danger'
        ? CircleExclamationPoint
        : ShieldCheck;
  const toastColors =
    toast?.tone === 'success'
      ? { bg: c.successSoft, border: c.success, fg: c.success }
      : toast?.tone === 'danger'
        ? { bg: c.dangerSoft, border: c.danger, fg: c.danger }
        : { bg: c.surfaceRaised, border: c.borderStrong, fg: c.accent };

  const screen =
    tab === 'home' ? (
      <DashboardScreen onAddTask={() => openTask(null)} onEditTask={openTask} />
    ) : tab === 'vault' ? (
      <VaultScreen onAddItem={() => openVaultItem(null)} onEditItem={openVaultItem} />
    ) : (
      <SettingsScreen />
    );

  const renderTab = (entry: (typeof TABS)[number], rail: boolean) => {
    const active = tab === entry.key;
    const Icon = entry.icon;
    return (
      <Pressable
        key={entry.key}
        testID={`tab-${entry.key}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={entry.label}
        onPress={() => setTab(entry.key)}
        style={({ pressed }) => [
          rail ? styles.railTab : styles.tab,
          {
            backgroundColor: active ? c.accentSoft : 'transparent',
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Icon size={21} color={active ? c.accent : c.textMuted} strokeWidth={active ? 2.5 : 2} />
        <Text
          style={[rail ? styles.railTabLabel : styles.tabLabel, { color: active ? c.accent : c.textMuted }]}
        >
          {entry.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      {/* One stable shell tree for both layouts, so screen state survives a breakpoint resize. */}
      <View style={[styles.shell, isWide && styles.shellWide]}>
        {isWide ? (
          <View
            style={[
              styles.sideRail,
              {
                backgroundColor: c.tabBar,
                borderRightColor: c.border,
                paddingTop: Math.max(insets.top + 16, 24),
                paddingBottom: Math.max(insets.bottom + 16, 22),
              },
            ]}
          >
            <View style={styles.brandRow}>
              <BrandMark size={34} />
              <View style={styles.brandText}>
                <Text style={[styles.brandTitle, { color: c.text }]}>Horizon</Text>
                <Text style={[styles.brandSub, { color: c.textMuted }]}>Todo list and vault</Text>
              </View>
            </View>

            <View style={styles.railTabs}>{TABS.map((entry) => renderTab(entry, true))}</View>

            <View style={[styles.railFooter, { borderTopColor: c.border }]}>
              <ShieldCheck size={15} color={c.accent} strokeWidth={2.2} />
              <Text style={[styles.railFooterText, { color: c.textMuted }]}>
                Encrypted on this device
              </Text>
            </View>
          </View>
        ) : null}

        <View style={[styles.content, isWide ? styles.desktopMain : styles.contentNarrow]}>
          {screen}
        </View>
      </View>

      {!isWide ? (
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor: c.tabBar,
              borderTopColor: c.border,
              paddingBottom: Math.max(insets.bottom, 10),
            },
            theme.shadows.card,
          ]}
        >
          <View style={styles.tabBarInner}>{TABS.map((entry) => renderTab(entry, false))}</View>
        </View>
      ) : null}

      {toast ? (
        <View
          style={[styles.toastLayer, { bottom: isWide ? 24 : 84 + insets.bottom }]}
          pointerEvents="box-none"
        >
          <Pressable
            onPress={dismissToast}
            accessibilityRole="button"
            accessibilityLabel={toast.message}
            style={[
              styles.toast,
              { backgroundColor: toastColors.bg, borderColor: toastColors.border },
              theme.shadows.floating,
            ]}
            testID="toast"
          >
            <ToastIcon size={17} color={toastColors.fg} strokeWidth={2.3} />
            <Text style={[styles.toastText, { color: toastColors.fg }]} numberOfLines={2}>
              {toast.message}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <TaskEditorModal visible={taskModal.visible} taskId={taskModal.taskId} onClose={closeTask} />
      <VaultItemModal visible={vaultModal.visible} itemId={vaultModal.itemId} onClose={closeVaultItem} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  shell: {
    flex: 1,
  },
  shellWide: {
    flexDirection: 'row',
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  contentNarrow: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
  },
  desktopMain: {
    flex: 1,
    minWidth: 0,
  },
  sideRail: {
    width: 236,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    marginBottom: 26,
  },
  brandText: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  brandSub: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  railTabs: {
    gap: 6,
  },
  railTab: {
    minHeight: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
  },
  railTabLabel: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  railFooter: {
    marginTop: 'auto',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  railFooterText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  tabBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  tabBarInner: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tab: {
    flex: 1,
    minHeight: 50,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  tabLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  toastLayer: {
    position: 'absolute',
    left: 18,
    right: 18,
    alignItems: 'center',
    zIndex: 50,
  },
  toast: {
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  toastText: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
});
