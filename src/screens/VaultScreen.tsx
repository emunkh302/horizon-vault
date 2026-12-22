import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link,
  LockKeyhole,
  Plus,
  Search,
  ShieldCheck,
  ShieldKeyhole,
  TimerReset,
  X,
} from 'lucide-react-native';

import { IconButton, PrimaryButton } from '../components/Controls';
import { useApp } from '../state/AppProvider';
import { MONO_FONT, useTheme } from '../theme';
import type { VaultItem } from '../types/models';

interface VaultScreenProps {
  onAddItem: () => void;
  onEditItem: (item: VaultItem) => void;
}

function maskPassword(length: number): string {
  const count = Math.min(18, Math.max(8, length || 8));
  return '•'.repeat(count);
}

export function VaultScreen({ onAddItem, onEditItem }: VaultScreenProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { vaultItems, tasks, copySecret, clipboardNotice, lock, showToast } = useApp();

  const [query, setQuery] = useState('');
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    if (!clipboardNotice) return;
    setTick(Date.now());
    const timer = setInterval(() => setTick(Date.now()), 250);
    return () => clearInterval(timer);
  }, [clipboardNotice]);

  const activeTasksById = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of tasks) {
      if (!task.completedAt) map.set(task.id, task.title);
    }
    return map;
  }, [tasks]);

  const sortedItems = useMemo(
    () =>
      [...vaultItems].sort((a, b) =>
        a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }),
      ),
    [vaultItems],
  );

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return sortedItems;
    return sortedItems.filter((item) =>
      `${item.title}\n${item.username}\n${item.url}`.toLowerCase().includes(needle),
    );
  }, [sortedItems, query]);

  const secondsLeft = clipboardNotice
    ? Math.max(0, Math.ceil((clipboardNotice.clearsAt - tick) / 1000))
    : 0;
  const progress = clipboardNotice
    ? Math.max(0, Math.min(1, (clipboardNotice.clearsAt - tick) / 30_000))
    : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: c.violet }]}>ENCRYPTED ON THIS DEVICE</Text>
            <Text style={[styles.title, { color: c.text }]}>Vault</Text>
            <Text style={[styles.subtitle, { color: c.textSecondary }]}>
              Passwords, PINs, and private notes behind one lock.
            </Text>
          </View>
          <IconButton
            icon={LockKeyhole}
            label="Lock Horizon now"
            onPress={lock}
            backgroundColor={c.surface}
            color={c.text}
          />
        </View>

        <View style={[styles.cipherPill, { backgroundColor: c.violetSoft, borderColor: c.border }]}>
          <ShieldCheck size={14} color={c.violet} strokeWidth={2.2} />
          <Text style={[styles.cipherText, { color: c.violet }]}>
            AES-256-GCM · Key held in device secure storage
          </Text>
        </View>

        <View style={[styles.searchBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Search size={18} color={c.textMuted} strokeWidth={2.1} />
          <TextInput
            testID="vault-search-input"
            value={query}
            onChangeText={setQuery}
            placeholder="Search services or usernames"
            placeholderTextColor={c.textMuted}
            selectionColor={c.accent}
            style={[styles.searchInput, { color: c.text }]}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear vault search"
              onPress={() => setQuery('')}
              hitSlop={8}
            >
              <X size={18} color={c.textSecondary} strokeWidth={2.2} />
            </Pressable>
          ) : null}
        </View>

        {clipboardNotice ? (
          <View
            style={[styles.clipboardBanner, { backgroundColor: c.accentSoft, borderColor: c.accent }]}
            testID="clipboard-banner"
          >
            <View style={styles.clipboardTop}>
              <TimerReset size={18} color={c.accent} strokeWidth={2.2} />
              <Text style={[styles.clipboardText, { color: c.accent }]}>
                Copied · clipboard clears in {secondsLeft}s
              </Text>
            </View>
            <Text style={[styles.clipboardLabel, { color: c.textSecondary }]} numberOfLines={1}>
              {clipboardNotice.label}
            </Text>
            <View style={[styles.clipboardTrack, { backgroundColor: c.surface }]}>
              <View
                style={[
                  styles.clipboardFill,
                  { width: `${Math.round(progress * 100)}%`, backgroundColor: c.accent },
                ]}
              />
            </View>
          </View>
        ) : null}

        {vaultItems.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: c.violetSoft }]}>
              <KeyRound size={32} color={c.violet} strokeWidth={1.9} />
            </View>
            <Text style={[styles.emptyTitle, { color: c.text }]}>Your vault is empty</Text>
            <Text style={[styles.emptyBody, { color: c.textSecondary }]}>
              Save a password, a card PIN, or a private note. Every field is encrypted before it
              touches disk.
            </Text>
            <PrimaryButton
              testID="vault-empty-add"
              label="Add your first item"
              icon={Plus}
              onPress={onAddItem}
              compact
              style={styles.emptyButton}
            />
          </View>
        ) : filteredItems.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: c.surfaceMuted }]}>
              <Search size={30} color={c.textSecondary} strokeWidth={1.9} />
            </View>
            <Text style={[styles.emptyTitle, { color: c.text }]}>No vault items match</Text>
            <Text style={[styles.emptyBody, { color: c.textSecondary }]}>
              Try another service name or username.
            </Text>
            <PrimaryButton
              label="Clear search"
              variant="secondary"
              onPress={() => setQuery('')}
              compact
              style={styles.emptyButton}
            />
          </View>
        ) : (
          <View style={styles.list}>
            {filteredItems.map((item) => {
              const revealed = revealedId === item.id;
              const linkedTitle = item.linkedTaskId
                ? activeTasksById.get(item.linkedTaskId)
                : undefined;
              const hasPassword = item.password.length > 0;
              return (
                <View
                  key={item.id}
                  style={[
                    styles.card,
                    { backgroundColor: c.surface, borderColor: c.border },
                    theme.shadows.card,
                  ]}
                  testID={`vault-card-${item.id}`}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${item.title}`}
                    onPress={() => onEditItem(item)}
                    style={({ pressed }) => [styles.cardTop, { opacity: pressed ? 0.72 : 1 }]}
                    testID={`vault-open-${item.id}`}
                  >
                    <View style={[styles.serviceIcon, { backgroundColor: c.violetSoft }]}>
                      <ShieldKeyhole size={21} color={c.violet} strokeWidth={2} />
                    </View>
                    <View style={styles.cardTitleWrap}>
                      <Text style={[styles.itemTitle, { color: c.text }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={[styles.itemUsername, { color: c.textSecondary }]} numberOfLines={1}>
                        {item.username || (hasPassword ? 'No username saved' : 'Secure note')}
                      </Text>
                    </View>
                    <ChevronRight size={19} color={c.textMuted} strokeWidth={2.1} />
                  </Pressable>

                  {linkedTitle ? (
                    <View style={[styles.linkedRow, { backgroundColor: c.surfaceMuted }]}>
                      <Link size={13} color={c.violet} strokeWidth={2.2} />
                      <Text style={[styles.linkedText, { color: c.textSecondary }]} numberOfLines={1}>
                        Linked reminder · {linkedTitle}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.secretRow}>
                    <View
                      style={[
                        styles.passwordBox,
                        { backgroundColor: c.inputBg, borderColor: c.border },
                      ]}
                    >
                      <Text
                        testID={`vault-password-display-${item.id}`}
                        style={[
                          styles.passwordText,
                          { color: hasPassword ? c.text : c.textMuted },
                          revealed && hasPassword && styles.passwordRevealed,
                        ]}
                        numberOfLines={revealed ? 4 : 1}
                        selectable={false}
                      >
                        {hasPassword
                          ? revealed
                            ? item.password
                            : maskPassword(item.password.length)
                          : 'No password saved'}
                      </Text>
                    </View>
                    {hasPassword ? (
                      <>
                        <IconButton
                          testID={`vault-reveal-${item.id}`}
                          icon={revealed ? EyeOff : Eye}
                          label={revealed ? `Hide password for ${item.title}` : `Reveal password for ${item.title}`}
                          onPress={() => setRevealedId(revealed ? null : item.id)}
                          size={40}
                          iconSize={19}
                          backgroundColor={revealed ? c.accentSoft : c.surfaceMuted}
                          color={revealed ? c.accent : c.textSecondary}
                        />
                        <IconButton
                          testID={`vault-copy-${item.id}`}
                          icon={Copy}
                          label={`Copy password for ${item.title}`}
                          onPress={() => {
                            void copySecret(item.password, item.title).catch(() =>
                              showToast('Could not copy to the clipboard.', 'danger'),
                            );
                          }}
                          size={40}
                          iconSize={18}
                          backgroundColor={c.accentSoft}
                          color={c.accent}
                        />
                      </>
                    ) : null}
                  </View>

                  {item.url ? (
                    <Text style={[styles.urlText, { color: c.textMuted }]} numberOfLines={1}>
                      {item.url}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}

        <View style={styles.footerNote}>
          <ShieldCheck size={14} color={c.textMuted} strokeWidth={2.1} />
          <Text style={[styles.footerText, { color: c.textMuted }]}>
            Clipboard clears 30 seconds after you copy. Passwords stay masked until you reveal them.
          </Text>
        </View>
      </ScrollView>

      <View pointerEvents="box-none" style={styles.fabLayer}>
        <View pointerEvents="box-none" style={styles.fabColumn}>
          <Pressable
            testID="vault-add"
            accessibilityRole="button"
            accessibilityLabel="Add vault item"
            onPress={onAddItem}
            style={({ pressed }) => [
              styles.fab,
              {
                backgroundColor: c.accent,
                opacity: pressed ? 0.86 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
              theme.shadows.floating,
            ]}
          >
            <Plus size={22} color={c.onAccent} strokeWidth={2.6} />
            <Text style={[styles.fabText, { color: c.onAccent }]}>Add item</Text>
          </Pressable>
        </View>
      </View>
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
    paddingBottom: 128,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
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
    lineHeight: 20,
    marginTop: 3,
  },
  cipherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
    marginTop: 14,
  },
  cipherText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 13,
    minHeight: 48,
    marginTop: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 10,
  },
  clipboardBanner: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    marginTop: 12,
    gap: 4,
  },
  clipboardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clipboardText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  clipboardLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    marginLeft: 26,
  },
  clipboardTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 7,
  },
  clipboardFill: {
    height: '100%',
    borderRadius: 2,
  },
  list: {
    marginTop: 16,
  },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 13,
    marginBottom: 11,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  serviceIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitleWrap: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  itemTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  itemUsername: {
    fontSize: 13,
    fontWeight: '500',
  },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginTop: 10,
    maxWidth: '100%',
  },
  linkedText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  secretRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 11,
  },
  passwordBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 40,
    justifyContent: 'center',
  },
  passwordText: {
    fontSize: 15,
    fontFamily: MONO_FONT,
    letterSpacing: 1.5,
  },
  passwordRevealed: {
    letterSpacing: 0.2,
    fontSize: 14.5,
    lineHeight: 20,
  },
  urlText: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 8,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    marginTop: 20,
  },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14.5,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 330,
  },
  emptyButton: {
    marginTop: 20,
    minWidth: 200,
  },
  footerNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    marginTop: 6,
    paddingHorizontal: 4,
  },
  footerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  fabLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  fabColumn: {
    flex: 1,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 15,
    paddingRight: 19,
    height: 52,
    borderRadius: 26,
  },
  fabText: {
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
});
