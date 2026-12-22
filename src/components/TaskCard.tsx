import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BellRing,
  CalendarDays,
  Check,
  Clock,
  Gift,
  KeyRound,
  Link,
  ListChecks,
  Repeat,
  User,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';

import { formatDueLabel, formatTime, parseDate } from '../core/dates';
import { describeRecurrence } from '../core/recurrence';
import { isTaskOverdue } from '../core/horizons';
import {
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  type Category,
  type ChecklistItem,
  type Task,
} from '../types/models';
import { categoryTone, priorityTone, useTheme } from '../theme';

const CATEGORY_ICONS: Record<Category, LucideIcon> = {
  bills: Wallet,
  birthdays: Gift,
  personal: User,
  checklists: ListChecks,
  vault: KeyRound,
};

interface TaskCardProps {
  task: Task;
  items: ChecklistItem[];
  now: Date;
  onPress: () => void;
  onComplete: () => void;
  onToggleItem: (itemId: string) => void;
}

export function TaskCard({ task, items, now, onPress, onComplete, onToggleItem }: TaskCardProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const overdue = isTaskOverdue(task, now);
  const priority = priorityTone(theme, task.priority);
  const category = categoryTone(theme, task.category);
  const CategoryIcon = CATEGORY_ICONS[task.category];
  const dueDate = parseDate(task.dueAt);
  const snoozedDate = parseDate(task.snoozedUntil);
  const snoozed = snoozedDate !== null && snoozedDate.getTime() > now.getTime();
  const orderedItems = [...items].sort((a, b) => a.position - b.position);
  const doneCount = orderedItems.filter((item) => item.done).length;
  const total = orderedItems.length;
  const visibleItems = orderedItems.slice(0, 3);
  const progress = total > 0 ? doneCount / total : 0;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: overdue ? c.dangerSoft : c.surface,
          borderColor: overdue ? c.dangerBorder : c.border,
        },
        !overdue && theme.shadows.card,
      ]}
      testID={`task-card-${task.id}`}
    >
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: false }}
          accessibilityLabel={`Complete ${task.title}`}
          onPress={onComplete}
          hitSlop={10}
          style={({ pressed }) => [
            styles.completeButton,
            {
              borderColor: priority.fg,
              backgroundColor: pressed ? priority.fg : 'transparent',
              opacity: pressed ? 0.85 : 1,
            },
          ]}
          testID={`task-complete-${task.id}`}
        >
          <Check size={15} color={priority.fg} strokeWidth={3} style={{ opacity: 0 }} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Edit ${task.title}`}
          onPress={onPress}
          style={({ pressed }) => [styles.content, { opacity: pressed ? 0.72 : 1 }]}
          testID={`task-open-${task.id}`}
        >
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
              {task.title}
            </Text>
          </View>

          <View style={styles.badgesRow}>
            <View style={[styles.badge, { backgroundColor: priority.bg, borderColor: priority.border }]}>
              <View style={[styles.priorityDot, { backgroundColor: priority.fg }]} />
              <Text style={[styles.badgeText, { color: priority.fg }]}>{PRIORITY_LABELS[task.priority]}</Text>
            </View>
            <View style={[styles.categoryTag, { backgroundColor: category.bg }]}>
              <CategoryIcon size={12.5} color={category.fg} strokeWidth={2.3} />
              <Text style={[styles.categoryText, { color: category.fg }]} numberOfLines={1}>
                {CATEGORY_LABELS[task.category]}
              </Text>
            </View>
          </View>

          <View style={styles.metaRow}>
            <View style={styles.metaItem}>
              <CalendarDays
                size={14}
                color={overdue ? c.danger : dueDate ? c.textSecondary : c.textMuted}
                strokeWidth={2.1}
              />
              <Text
                style={[
                  styles.metaText,
                  { color: overdue ? c.danger : dueDate ? c.textSecondary : c.textMuted },
                  overdue && { fontWeight: '700' },
                ]}
              >
                {overdue ? `Overdue · ${formatDueLabel(task.dueAt, now)}` : formatDueLabel(task.dueAt, now)}
              </Text>
            </View>

            {snoozed && snoozedDate ? (
              <View style={styles.metaItem}>
                <BellRing size={14} color={c.warning} strokeWidth={2.1} />
                <Text style={[styles.metaText, { color: c.warning, fontWeight: '600' }]}>
                  Snoozed to {formatTime(snoozedDate)}
                </Text>
              </View>
            ) : null}

            {task.recurrence.type !== 'none' ? (
              <View style={styles.metaItem}>
                <Repeat size={14} color={c.textSecondary} strokeWidth={2.1} />
                <Text style={[styles.metaText, { color: c.textSecondary }]} numberOfLines={1}>
                  {describeRecurrence(task.recurrence)}
                </Text>
              </View>
            ) : null}

            {task.vaultItemId ? (
              <View style={styles.metaItem}>
                <Link size={14} color={c.violet} strokeWidth={2.1} />
                <Text style={[styles.metaText, { color: c.violet, fontWeight: '600' }]}>
                  Vault linked
                </Text>
              </View>
            ) : null}
          </View>

          {task.notes.trim().length > 0 ? (
            <Text style={[styles.notes, { color: c.textSecondary }]} numberOfLines={2}>
              {task.notes.trim()}
            </Text>
          ) : null}

          {total > 0 ? (
            <View style={styles.progressRow}>
              <View style={[styles.progressTrack, { backgroundColor: c.surfaceMuted }]}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.round(progress * 100)}%`, backgroundColor: c.accent },
                  ]}
                />
              </View>
              <Text style={[styles.progressText, { color: c.textSecondary }]}>
                {doneCount}/{total}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {visibleItems.length > 0 ? (
        <View style={styles.checklist}>
          {visibleItems.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.done }}
              accessibilityLabel={item.text}
              onPress={() => onToggleItem(item.id)}
              style={({ pressed }) => [styles.checkRow, { opacity: pressed ? 0.65 : 1 }]}
              testID={`checklist-item-${item.id}`}
            >
              <View
                style={[
                  styles.checkBox,
                  {
                    borderColor: item.done ? c.accent : c.borderStrong,
                    backgroundColor: item.done ? c.accent : 'transparent',
                  },
                ]}
              >
                {item.done ? <Check size={12} color={c.onAccent} strokeWidth={3.2} /> : null}
              </View>
              <Text
                style={[
                  styles.checkText,
                  {
                    color: item.done ? c.textMuted : c.textSecondary,
                    textDecorationLine: item.done ? 'line-through' : 'none',
                  },
                ]}
                numberOfLines={2}
              >
                {item.text}
              </Text>
            </Pressable>
          ))}
          {total > visibleItems.length ? (
            <Pressable onPress={onPress} style={styles.moreRow}>
              <Text style={[styles.moreText, { color: c.accent }]}>
                +{total - visibleItems.length} more checklist {total - visibleItems.length === 1 ? 'item' : 'items'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!dueDate && snoozed ? (
        <View style={styles.hiddenMeta}>
          <Clock size={13} color={c.textMuted} />
          <Text style={{ color: c.textMuted, fontSize: 12 }}>No due date</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  completeButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  title: {
    flex: 1,
    fontSize: 16.5,
    fontWeight: '700',
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  priorityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  categoryTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '75%',
  },
  categoryText: {
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 5,
    marginTop: 9,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  metaText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  notes: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 7,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 10,
  },
  progressTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  checklist: {
    marginTop: 10,
    marginLeft: 38,
    gap: 6,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 2,
  },
  checkBox: {
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
  },
  moreRow: {
    paddingVertical: 3,
  },
  moreText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  hiddenMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    marginLeft: 38,
  },
});
