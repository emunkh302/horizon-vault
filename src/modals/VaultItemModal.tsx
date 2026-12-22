import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Eye, EyeOff, Link, LockKeyhole, Trash } from 'lucide-react-native';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { Chip, FieldLabel, InlineNote, PrimaryButton } from '../components/Controls';
import { ScreenModal } from '../components/ScreenModal';
import { MONO_FONT, useTheme } from '../theme';
import { useApp } from '../state/AppProvider';

interface VaultItemModalProps {
  visible: boolean;
  itemId: string | null;
  onClose: () => void;
}

export function VaultItemModal({ visible, itemId, onClose }: VaultItemModalProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { vaultItems, tasks, saveVaultItem, deleteVaultItem } = useApp();

  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const item = itemId ? vaultItems.find((entry) => entry.id === itemId) : undefined;
  const editing = Boolean(itemId);

  const activeTasks = useMemo(
    () =>
      tasks
        .filter((task) => !task.completedAt)
        .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' })),
    [tasks],
  );

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setSaving(false);
    setDeleting(false);
    setConfirmDelete(false);
    setShowPassword(false);

    if (item) {
      setTitle(item.title);
      setUsername(item.username);
      setPassword(item.password);
      setUrl(item.url);
      setNotes(item.notes);
      setLinkedTaskId(item.linkedTaskId);
    } else {
      setTitle('');
      setUsername('');
      setPassword('');
      setUrl('');
      setNotes('');
      setLinkedTaskId(null);
    }
    // Initialize once per opening. The form stays local while the modal is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, itemId]);

  const handleSave = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Add a title for this vault item.');
      return;
    }
    setSaving(true);
    try {
      await saveVaultItem(
        {
          title,
          username,
          password,
          url,
          notes,
          linkedTaskId,
        },
        item?.id,
      );
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this vault item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    setDeleting(true);
    try {
      await deleteVaultItem(item.id);
      setConfirmDelete(false);
      onClose();
    } catch (deleteError) {
      setConfirmDelete(false);
      setError(
        deleteError instanceof Error ? deleteError.message : 'Could not delete this vault item.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <ScreenModal
        visible={visible}
        title={editing ? 'Edit vault item' : 'New vault item'}
        subtitle="Encrypted with AES-256-GCM before it is saved."
        onClose={onClose}
        testID="vault-editor"
        footer={
          <>
            {error ? (
              <View style={styles.footerError}>
                <InlineNote tone="danger">{error}</InlineNote>
              </View>
            ) : null}
            <PrimaryButton
              testID="vault-save"
              label={editing ? 'Save changes' : 'Save to vault'}
              icon={Check}
              onPress={() => void handleSave()}
              loading={saving}
              disabled={deleting}
            />
          </>
        }
      >
        <FieldLabel>Title or service</FieldLabel>
        <TextInput
          testID="vault-title-input"
          value={title}
          onChangeText={(text) => {
            setTitle(text);
            if (error) setError(null);
          }}
          placeholder="e.g. Chase Sapphire card"
          placeholderTextColor={c.textMuted}
          selectionColor={c.accent}
          style={[
            styles.input,
            styles.titleInput,
            { backgroundColor: c.inputBg, borderColor: c.border, color: c.text },
          ]}
          maxLength={200}
        />

        <View style={styles.sectionGap}>
          <FieldLabel>Username or email</FieldLabel>
          <TextInput
            testID="vault-username-input"
            value={username}
            onChangeText={setUsername}
            placeholder="name@example.com"
            placeholderTextColor={c.textMuted}
            selectionColor={c.accent}
            style={[styles.input, { backgroundColor: c.inputBg, borderColor: c.border, color: c.text }]}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            maxLength={300}
          />
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel>Password, PIN, or card number</FieldLabel>
          <View
            style={[
              styles.passwordWrap,
              { backgroundColor: c.inputBg, borderColor: c.border },
            ]}
          >
            <LockKeyhole size={17} color={c.textMuted} strokeWidth={2.1} />
            <TextInput
              testID="vault-password-input"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (error) setError(null);
              }}
              placeholder="Hidden by default"
              placeholderTextColor={c.textMuted}
              selectionColor={c.accent}
              secureTextEntry={!showPassword}
              style={[styles.passwordInput, { color: c.text }]}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              importantForAutofill="no"
              maxLength={1000}
            />
            <Pressable
              testID="vault-show-password"
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              onPress={() => setShowPassword((current) => !current)}
              hitSlop={8}
              style={styles.eyeButton}
            >
              {showPassword ? (
                <EyeOff size={20} color={c.accent} strokeWidth={2.1} />
              ) : (
                <Eye size={20} color={c.textSecondary} strokeWidth={2.1} />
              )}
            </Pressable>
          </View>
          <Text style={[styles.helperText, { color: c.textMuted }]}>
            The value is masked by default. Copy it from the Vault list; the clipboard clears after
            30 seconds.
          </Text>
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel>URL (optional)</FieldLabel>
          <TextInput
            testID="vault-url-input"
            value={url}
            onChangeText={setUrl}
            placeholder="https://example.com"
            placeholderTextColor={c.textMuted}
            selectionColor={c.accent}
            style={[styles.input, { backgroundColor: c.inputBg, borderColor: c.border, color: c.text }]}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            maxLength={1000}
          />
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel>Secure notes</FieldLabel>
          <TextInput
            testID="vault-notes-input"
            value={notes}
            onChangeText={setNotes}
            placeholder="Recovery codes, card notes, or anything private."
            placeholderTextColor={c.textMuted}
            selectionColor={c.accent}
            style={[
              styles.input,
              styles.notesInput,
              { backgroundColor: c.inputBg, borderColor: c.border, color: c.text },
            ]}
            multiline
            textAlignVertical="top"
            maxLength={10000}
          />
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel>Linked reminder (optional)</FieldLabel>
          {activeTasks.length > 0 ? (
            <>
              <View style={styles.chipRowWrap}>
                <Chip
                  label="None"
                  active={linkedTaskId === null}
                  onPress={() => setLinkedTaskId(null)}
                />
                {activeTasks.map((task) => (
                  <Chip
                    key={task.id}
                    label={task.title}
                    icon={Link}
                    active={linkedTaskId === task.id}
                    onPress={() => setLinkedTaskId(task.id)}
                  />
                ))}
              </View>
              <Text style={[styles.helperText, { color: c.textMuted }]}>
                The reminder stores only this item&apos;s reference. Notifications show a masked
                message, never the service name or password.
              </Text>
            </>
          ) : (
            <Text style={[styles.helperText, { color: c.textMuted, marginTop: 0 }]}>
              Add an active task first to link it to this item.
            </Text>
          )}
        </View>

        {editing ? (
          <Pressable
            testID="vault-delete"
            accessibilityRole="button"
            onPress={() => setConfirmDelete(true)}
            style={({ pressed }) => [styles.deleteRow, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Trash size={17} color={c.danger} strokeWidth={2.1} />
            <Text style={[styles.deleteText, { color: c.danger }]}>Delete vault item</Text>
          </Pressable>
        ) : null}
      </ScreenModal>

      <ConfirmDialog
        visible={confirmDelete}
        title="Delete this vault item?"
        message="The encrypted password, notes, and link to its reminder will be removed. This cannot be undone."
        confirmLabel="Delete item"
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 15,
    paddingVertical: 13,
    fontSize: 15.5,
    lineHeight: 21,
  },
  titleInput: {
    fontSize: 17,
    fontWeight: '600',
    minHeight: 54,
  },
  notesInput: {
    minHeight: 108,
  },
  sectionGap: {
    marginTop: 20,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingLeft: 14,
    paddingRight: 6,
    minHeight: 54,
    gap: 9,
  },
  passwordInput: {
    flex: 1,
    fontSize: 16,
    fontFamily: MONO_FONT,
    paddingVertical: 12,
  },
  eyeButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperText: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 8,
    fontWeight: '500',
  },
  chipRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  deleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 28,
    minHeight: 46,
  },
  deleteText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  footerError: {
    marginBottom: 10,
  },
});
