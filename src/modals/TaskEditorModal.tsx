import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  CalendarDays,
  Check,
  ChevronRight,
  KeyRound,
  Plus,
  Repeat,
  Sparkles,
  Trash,
  X,
} from 'lucide-react-native';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { Chip, FieldLabel, InlineNote, PrimaryButton } from '../components/Controls';
import { DateTimePickerModal } from '../components/DateTimePickerModal';
import { RepeatPickerModal } from '../components/RepeatPickerModal';
import { ScreenModal } from '../components/ScreenModal';
import { formatDueLabel } from '../core/dates';
import { detectPriority } from '../core/priority';
import { describeRecurrence } from '../core/recurrence';
import { newId } from '../security/crypto';
import { useApp } from '../state/AppProvider';
import { categoryTone, priorityTone, useTheme } from '../theme';
import {
  ALL_CATEGORIES,
  ALL_PRIORITIES,
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  type Category,
  type Priority,
  type RecurrenceRule,
} from '../types/models';

interface TaskEditorModalProps {
  visible: boolean;
  taskId: string | null;
  onClose: () => void;
}

interface ChecklistDraft {
  id: string;
  text: string;
  done: boolean;
}

const NO_RECURRENCE: RecurrenceRule = { type: 'none' };

export function TaskEditorModal({ visible, taskId, onClose }: TaskEditorModalProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { tasks, checklistItems, vaultItems, saveTask, deleteTask } = useApp();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueAt, setDueAt] = useState<string | null>(null);
  const [priority, setPriority] = useState<Priority>('low');
  const [category, setCategory] = useState<Category>('personal');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>(NO_RECURRENCE);
  const [checklist, setChecklist] = useState<ChecklistDraft[]>([]);
  const [vaultItemId, setVaultItemId] = useState<string | null>(null);
  const [priorityTouched, setPriorityTouched] = useState(false);
  const [categoryTouched, setCategoryTouched] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [repeatPickerOpen, setRepeatPickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const task = taskId ? tasks.find((entry) => entry.id === taskId) : undefined;
  const editing = Boolean(taskId);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setSaving(false);
    setDeleting(false);
    setDatePickerOpen(false);
    setRepeatPickerOpen(false);
    setConfirmDelete(false);

    if (task) {
      setTitle(task.title);
      setNotes(task.notes);
      setDueAt(task.dueAt);
      setPriority(task.priority);
      setCategory(task.category);
      setRecurrence(task.recurrence);
      setVaultItemId(task.vaultItemId);
      setPriorityTouched(true);
      setCategoryTouched(true);
      setChecklist(
        checklistItems
          .filter((item) => item.taskId === task.id)
          .sort((a, b) => a.position - b.position)
          .map((item) => ({ id: item.id, text: item.text, done: item.done })),
      );
    } else {
      setTitle('');
      setNotes('');
      setDueAt(null);
      setPriority('low');
      setCategory('personal');
      setRecurrence(NO_RECURRENCE);
      setVaultItemId(null);
      setPriorityTouched(false);
      setCategoryTouched(false);
      setChecklist([]);
    }
    // Initialize once per opening. While the modal is open, the form is local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, taskId]);

  const suggestion = useMemo(() => detectPriority(title), [title]);
  const suggestionApplied =
    priority === suggestion.priority && category === suggestion.category;
  const showSuggestion = suggestion.source !== 'default';

  const now = new Date();
  const hasDuePast = dueAt !== null && new Date(dueAt).getTime() < now.getTime();

  const changeTitle = (text: string) => {
    setTitle(text);
    if (error) setError(null);
    const next = detectPriority(text);
    if (!priorityTouched) setPriority(next.priority);
    if (!categoryTouched) setCategory(next.category);
  };

  const applySuggestion = () => {
    setPriority(suggestion.priority);
    setCategory(suggestion.category);
    setPriorityTouched(true);
    setCategoryTouched(true);
  };

  const updateChecklistText = (id: string, text: string) => {
    setChecklist((current) => current.map((row) => (row.id === id ? { ...row, text } : row)));
    if (error) setError(null);
  };

  const toggleChecklistDone = (id: string) => {
    setChecklist((current) =>
      current.map((row) => (row.id === id ? { ...row, done: !row.done } : row)),
    );
  };

  const addChecklistRow = () => {
    setChecklist((current) => [...current, { id: newId(), text: '', done: false }]);
  };

  const removeChecklistRow = (id: string) => {
    setChecklist((current) => current.filter((row) => row.id !== id));
  };

  const handleSave = async () => {
    setError(null);
    if (!title.trim()) {
      setError('Add a title for this task.');
      return;
    }
    if (recurrence.type !== 'none' && !dueAt) {
      setError('Add a due date to use a repeat rule.');
      return;
    }
    setSaving(true);
    try {
      await saveTask(
        {
          title,
          notes,
          dueAt,
          priority,
          category,
          recurrence,
          checklist,
          vaultItemId,
        },
        task?.id,
      );
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this task.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!task) return;
    setDeleting(true);
    try {
      await deleteTask(task.id);
      setConfirmDelete(false);
      onClose();
    } catch (deleteError) {
      setConfirmDelete(false);
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this task.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <ScreenModal
        visible={visible}
        title={editing ? 'Edit todo' : 'New todo'}
        subtitle={editing ? 'Changes are encrypted on save.' : 'A clear next step, in the right horizon.'}
        onClose={onClose}
        testID="task-editor"
        footer={
          <>
            {error ? (
              <View style={styles.footerError}>
                <InlineNote tone="danger">{error}</InlineNote>
              </View>
            ) : null}
            <PrimaryButton
              testID="task-save"
              label={editing ? 'Save changes' : 'Add todo'}
              icon={Check}
              onPress={() => void handleSave()}
              loading={saving}
              disabled={deleting}
            />
          </>
        }
      >
        <FieldLabel>Title</FieldLabel>
        <TextInput
          testID="task-title-input"
          value={title}
          onChangeText={changeTitle}
          placeholder="e.g. Pay credit card bill"
          placeholderTextColor={c.textMuted}
          selectionColor={c.accent}
          style={[
            styles.input,
            styles.titleInput,
            { backgroundColor: c.inputBg, borderColor: c.border, color: c.text },
          ]}
          autoCapitalize="sentences"
          autoCorrect
          returnKeyType="next"
          maxLength={200}
        />

        {showSuggestion ? (
          <View
            style={[
              styles.smartCard,
              {
                backgroundColor: suggestionApplied ? c.accentSoft : c.surfaceMuted,
                borderColor: suggestionApplied ? c.accent : c.border,
              },
            ]}
            testID="smart-suggestion"
          >
            <Sparkles size={18} color={c.accent} strokeWidth={2.1} />
            <View style={styles.smartText}>
              <Text style={[styles.smartTitle, { color: c.text }]}>
                Smart suggestion: {PRIORITY_LABELS[suggestion.priority]} ·{' '}
                {CATEGORY_LABELS[suggestion.category]}
              </Text>
              <Text style={[styles.smartReason, { color: c.textSecondary }]}>
                {suggestion.reason} · {suggestionApplied ? 'Applied' : 'Tap to apply'}
              </Text>
            </View>
            {suggestionApplied ? (
              <Check size={18} color={c.accent} strokeWidth={2.6} />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Apply smart suggestion"
                onPress={applySuggestion}
                hitSlop={8}
                testID="smart-apply"
              >
                <Text style={[styles.applyText, { color: c.accent }]}>Apply</Text>
              </Pressable>
            )}
          </View>
        ) : null}

        <View style={styles.sectionGap}>
          <FieldLabel>Priority</FieldLabel>
          <View style={styles.chipRow}>
            {ALL_PRIORITIES.map((entry) => {
              const tone = priorityTone(theme, entry);
              return (
                <Chip
                  key={entry}
                  testID={`priority-${entry}`}
                  label={PRIORITY_LABELS[entry]}
                  active={priority === entry}
                  color={tone.fg}
                  activeBackground={tone.bg}
                  onPress={() => {
                    setPriority(entry);
                    setPriorityTouched(true);
                  }}
                  style={styles.flexChip}
                />
              );
            })}
          </View>
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel>Category</FieldLabel>
          <View style={styles.chipRowWrap}>
            {ALL_CATEGORIES.map((entry) => {
              const tone = categoryTone(theme, entry);
              return (
                <Chip
                  key={entry}
                  testID={`category-${entry}`}
                  label={CATEGORY_LABELS[entry]}
                  active={category === entry}
                  color={tone.fg}
                  activeBackground={tone.bg}
                  onPress={() => {
                    setCategory(entry);
                    setCategoryTouched(true);
                  }}
                />
              );
            })}
          </View>
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel>Schedule</FieldLabel>
          <Pressable
            testID="task-due-button"
            accessibilityRole="button"
            accessibilityLabel="Choose due date and time"
            onPress={() => setDatePickerOpen(true)}
            style={({ pressed }) => [
              styles.selectRow,
              {
                backgroundColor: pressed ? c.surfaceMuted : c.inputBg,
                borderColor: dueAt && hasDuePast ? c.dangerBorder : c.border,
              },
            ]}
          >
            <View style={[styles.selectIcon, { backgroundColor: c.accentSoft }]}>
              <CalendarDays size={18} color={c.accent} strokeWidth={2.1} />
            </View>
            <View style={styles.selectText}>
              <Text style={[styles.selectLabel, { color: c.text }]}>
                {dueAt ? formatDueLabel(dueAt, now) : 'No due date'}
              </Text>
              <Text style={[styles.selectHint, { color: c.textSecondary }]}>
                {dueAt
                  ? hasDuePast
                    ? 'This date is in the past and will show as overdue.'
                    : 'Tap to change the date or time.'
                  : 'Tasks without a date go to Someday.'}
              </Text>
            </View>
            <ChevronRight size={19} color={c.textMuted} strokeWidth={2.1} />
          </Pressable>

          <Pressable
            testID="task-repeat-button"
            accessibilityRole="button"
            accessibilityLabel="Choose repeat rule"
            onPress={() => setRepeatPickerOpen(true)}
            style={({ pressed }) => [
              styles.selectRow,
              styles.selectRowSpacing,
              { backgroundColor: pressed ? c.surfaceMuted : c.inputBg, borderColor: c.border },
            ]}
          >
            <View style={[styles.selectIcon, { backgroundColor: c.violetSoft }]}>
              <Repeat size={18} color={c.violet} strokeWidth={2.1} />
            </View>
            <View style={styles.selectText}>
              <Text style={[styles.selectLabel, { color: c.text }]}>
                {describeRecurrence(recurrence)}
              </Text>
              <Text style={[styles.selectHint, { color: c.textSecondary }]}>
                {recurrence.type === 'none'
                  ? 'One-time task. Tap to repeat it.'
                  : 'Completing this task creates its next occurrence.'}
              </Text>
            </View>
            <ChevronRight size={19} color={c.textMuted} strokeWidth={2.1} />
          </Pressable>

          {recurrence.type !== 'none' && !dueAt ? (
            <View style={styles.warningSpacing}>
              <InlineNote tone="warning">Add a due date to use this repeat rule.</InlineNote>
            </View>
          ) : null}
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel
            right={
              checklist.length > 0 ? (
                <Text style={[styles.smallCount, { color: c.textMuted }]}>
                  {checklist.filter((row) => row.done).length}/{checklist.length} done
                </Text>
              ) : undefined
            }
          >
            Checklist
          </FieldLabel>
          {checklist.map((row, index) => (
            <View key={row.id} style={styles.checkRow}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: row.done }}
                accessibilityLabel={row.text || `Checklist item ${index + 1}`}
                onPress={() => toggleChecklistDone(row.id)}
                hitSlop={6}
                style={[
                  styles.checkBox,
                  {
                    borderColor: row.done ? c.accent : c.borderStrong,
                    backgroundColor: row.done ? c.accent : 'transparent',
                  },
                ]}
              >
                {row.done ? <Check size={13} color={c.onAccent} strokeWidth={3.1} /> : null}
              </Pressable>
              <TextInput
                testID={`task-checklist-input-${index}`}
                value={row.text}
                onChangeText={(text) => updateChecklistText(row.id, text)}
                placeholder={`Checklist item ${index + 1}`}
                placeholderTextColor={c.textMuted}
                selectionColor={c.accent}
                style={[
                  styles.checkInput,
                  {
                    backgroundColor: c.inputBg,
                    borderColor: c.border,
                    color: c.text,
                    textDecorationLine: row.done ? 'line-through' : 'none',
                  },
                ]}
                maxLength={200}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove checklist item"
                onPress={() => removeChecklistRow(row.id)}
                hitSlop={6}
                style={styles.removeButton}
                testID={`task-checklist-remove-${index}`}
              >
                <X size={18} color={c.textMuted} strokeWidth={2.2} />
              </Pressable>
            </View>
          ))}
          <Pressable
            testID="task-add-checklist"
            accessibilityRole="button"
            accessibilityLabel="Add checklist item"
            onPress={addChecklistRow}
            style={({ pressed }) => [
              styles.addRowButton,
              { borderColor: c.borderStrong, backgroundColor: pressed ? c.accentSoft : 'transparent' },
            ]}
          >
            <Plus size={17} color={c.accent} strokeWidth={2.3} />
            <Text style={[styles.addRowText, { color: c.accent }]}>Add checklist item</Text>
          </Pressable>
        </View>

        <View style={styles.sectionGap}>
          <FieldLabel>Notes</FieldLabel>
          <TextInput
            testID="task-notes-input"
            value={notes}
            onChangeText={setNotes}
            placeholder="Details, amounts, or context. Encrypted on this device."
            placeholderTextColor={c.textMuted}
            selectionColor={c.accent}
            style={[
              styles.input,
              styles.notesInput,
              { backgroundColor: c.inputBg, borderColor: c.border, color: c.text },
            ]}
            multiline
            textAlignVertical="top"
            maxLength={5000}
          />
        </View>

        {vaultItems.length > 0 ? (
          <View style={styles.sectionGap}>
            <FieldLabel>Linked vault item (optional)</FieldLabel>
            <View style={styles.chipRowWrap}>
              <Chip label="None" active={vaultItemId === null} onPress={() => setVaultItemId(null)} />
              {vaultItems.map((item) => (
                <Chip
                  key={item.id}
                  label={item.title}
                  icon={KeyRound}
                  active={vaultItemId === item.id}
                  color={c.violet}
                  activeBackground={c.violetSoft}
                  onPress={() => setVaultItemId(item.id)}
                />
              ))}
            </View>
            <Text style={[styles.helperText, { color: c.textMuted }]}>
              Only the vault item reference is stored with the task. Vault fields never appear in
              notifications.
            </Text>
          </View>
        ) : null}

        {editing ? (
          <Pressable
            testID="task-delete"
            accessibilityRole="button"
            onPress={() => setConfirmDelete(true)}
            style={({ pressed }) => [styles.deleteRow, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Trash size={17} color={c.danger} strokeWidth={2.1} />
            <Text style={[styles.deleteText, { color: c.danger }]}>Delete todo</Text>
          </Pressable>
        ) : null}
      </ScreenModal>

      <DateTimePickerModal
        visible={datePickerOpen}
        value={dueAt}
        onCancel={() => setDatePickerOpen(false)}
        onConfirm={(iso) => {
          setDueAt(iso);
          setDatePickerOpen(false);
          if (error) setError(null);
        }}
      />

      <RepeatPickerModal
        visible={repeatPickerOpen}
        value={recurrence}
        onCancel={() => setRepeatPickerOpen(false)}
        onConfirm={(rule) => {
          setRecurrence(rule);
          setRepeatPickerOpen(false);
          if (error) setError(null);
        }}
      />

      <ConfirmDialog
        visible={confirmDelete}
        title="Delete this todo?"
        message="The task and its checklist will be removed from this device. This cannot be undone."
        confirmLabel="Delete todo"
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
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  flexChip: {
    flex: 1,
    justifyContent: 'center',
  },
  chipRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  smartCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  smartText: {
    flex: 1,
    gap: 2,
  },
  smartTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  smartReason: {
    fontSize: 12.5,
    fontWeight: '500',
    lineHeight: 17,
  },
  applyText: {
    fontSize: 13.5,
    fontWeight: '800',
    paddingHorizontal: 2,
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  selectRowSpacing: {
    marginTop: 9,
  },
  selectIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectText: {
    flex: 1,
    gap: 2,
  },
  selectLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  selectHint: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  warningSpacing: {
    marginTop: 9,
  },
  smallCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 8,
  },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    fontWeight: '500',
    minHeight: 44,
  },
  removeButton: {
    width: 32,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    minHeight: 46,
    marginTop: 2,
  },
  addRowText: {
    fontSize: 14,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 8,
    fontWeight: '500',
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
