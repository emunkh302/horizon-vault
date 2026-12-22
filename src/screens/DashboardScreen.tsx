import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListFilter, ListTodo, LockKeyhole, Plus, Search, X } from 'lucide-react-native';

import { Chip, IconButton, PrimaryButton } from '../components/Controls';
import { TaskCard } from '../components/TaskCard';
import { formatHeaderDate } from '../core/dates';
import {
  EMPTY_FILTERS,
  buildHorizonSections,
  type HorizonSection,
  type TaskFilters,
} from '../core/horizons';
import { useApp } from '../state/AppProvider';
import { categoryTone, priorityTone, useTheme } from '../theme';
import {
  ALL_CATEGORIES,
  ALL_PRIORITIES,
  CATEGORY_SHORT_LABELS,
  PRIORITY_LABELS,
  type Category,
  type ChecklistItem,
  type Priority,
  type Task,
} from '../types/models';

interface DashboardScreenProps {
  onAddTask: () => void;
  onEditTask: (task: Task) => void;
}

export function DashboardScreen({ onAddTask, onEditTask }: DashboardScreenProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const isWide = width >= 960;
  const {
    tasks,
    checklistItems,
    completeTask,
    completeStep,
    toggleChecklistItem,
    lock,
    showToast,
  } = useApp();

  const [filters, setFilters] = useState<TaskFilters>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const activeCount = useMemo(() => tasks.filter((task) => !task.completedAt).length, [tasks]);
  const sections = useMemo(() => buildHorizonSections(tasks, now, filters), [tasks, now, filters]);
  const filteredCount = useMemo(
    () => sections.reduce((sum, section) => sum + section.tasks.length, 0),
    [sections],
  );
  const itemsByTask = useMemo(() => {
    const map = new Map<string, ChecklistItem[]>();
    for (const item of checklistItems) {
      const list = map.get(item.taskId);
      if (list) list.push(item);
      else map.set(item.taskId, [item]);
    }
    return map;
  }, [checklistItems]);

  const hasFilters =
    filters.priority !== 'all' || filters.category !== 'all' || filters.query.trim().length > 0;
  const visibleSections = sections.filter((section) => section.tasks.length > 0);
  const hasTodos = activeCount > 0;

  // Do not keep hidden filters when the list becomes empty. Otherwise the
  // next added todo could be filtered out by an old search or priority.
  useEffect(() => {
    if (hasTodos) return;
    setShowFilters(false);
    setFilters((current) => (current === EMPTY_FILTERS ? current : EMPTY_FILTERS));
  }, [hasTodos]);

  const setPriorityFilter = (priority: Priority | 'all') =>
    setFilters((current) => ({ ...current, priority }));
  const setCategoryFilter = (category: Category | 'all') =>
    setFilters((current) => ({ ...current, category }));
  const clearFilters = () => setFilters(EMPTY_FILTERS);

  const toneColor = (section: HorizonSection): string => {
    if (section.tone === 'danger') return c.danger;
    if (section.tone === 'accent') return c.accent;
    if (section.tone === 'violet') return c.violet;
    return c.textSecondary;
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          isWide && styles.contentWide,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: c.accent }]}>
              {formatHeaderDate(now).toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: c.text }]}>Todos</Text>
            {hasTodos ? (
              <Text style={[styles.subtitle, { color: c.textSecondary }]}>
                {activeCount === 1 ? '1 todo in your list.' : `${activeCount} todos in your list.`}
              </Text>
            ) : null}
          </View>
          <View style={styles.headerActions}>
            {hasTodos ? (
              <IconButton
                testID="dashboard-filter-toggle"
                icon={ListFilter}
                label={showFilters ? 'Hide filters' : 'Show filters'}
                onPress={() => setShowFilters((current) => !current)}
                backgroundColor={showFilters || hasFilters ? c.accentSoft : c.surface}
                color={showFilters || hasFilters ? c.accent : c.text}
              />
            ) : null}
            <IconButton
              testID="dashboard-lock"
              icon={LockKeyhole}
              label="Lock Horizon now"
              onPress={lock}
              backgroundColor={c.surface}
              color={c.text}
            />
          </View>
        </View>

        {hasTodos && showFilters ? (
          <View
            style={[styles.filterPanel, { backgroundColor: c.surface, borderColor: c.border }]}
            testID="dashboard-filters"
          >
            <View style={[styles.searchBox, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <Search size={18} color={c.textMuted} strokeWidth={2.1} />
              <TextInput
                testID="task-search-input"
                value={filters.query}
                onChangeText={(query) => setFilters((current) => ({ ...current, query }))}
                placeholder="Search todos and notes"
                placeholderTextColor={c.textMuted}
                selectionColor={c.accent}
                style={[styles.searchInput, { color: c.text }]}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
              />
              {filters.query.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setFilters((current) => ({ ...current, query: '' }))}
                  hitSlop={8}
                >
                  <X size={18} color={c.textSecondary} strokeWidth={2.2} />
                </Pressable>
              ) : null}
            </View>

            <Text style={[styles.filterLabel, { color: c.textMuted }]}>PRIORITY</Text>
            <View style={styles.chipWrap}>
              <Chip
                testID="filter-priority-all"
                label="All"
                active={filters.priority === 'all'}
                onPress={() => setPriorityFilter('all')}
              />
              {ALL_PRIORITIES.map((priority) => {
                const tone = priorityTone(theme, priority);
                return (
                  <Chip
                    key={priority}
                    testID={`filter-priority-${priority}`}
                    label={PRIORITY_LABELS[priority]}
                    active={filters.priority === priority}
                    onPress={() => setPriorityFilter(priority)}
                    color={tone.fg}
                    activeBackground={tone.bg}
                  />
                );
              })}
            </View>

            <Text style={[styles.filterLabel, { color: c.textMuted }]}>CATEGORY</Text>
            <View style={styles.chipWrap}>
              <Chip
                testID="filter-category-all"
                label="All"
                active={filters.category === 'all'}
                onPress={() => setCategoryFilter('all')}
              />
              {ALL_CATEGORIES.map((category) => {
                const tone = categoryTone(theme, category);
                return (
                  <Chip
                    key={category}
                    testID={`filter-category-${category}`}
                    label={CATEGORY_SHORT_LABELS[category]}
                    active={filters.category === category}
                    onPress={() => setCategoryFilter(category)}
                    color={tone.fg}
                    activeBackground={tone.bg}
                  />
                );
              })}
            </View>

            {hasFilters ? (
              <Pressable
                testID="filters-clear"
                accessibilityRole="button"
                accessibilityLabel="Clear filters"
                onPress={clearFilters}
                style={styles.clearFilters}
              >
                <Text style={[styles.clearFiltersText, { color: c.accent }]}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {hasFilters && hasTodos && !showFilters ? (
          <View style={styles.activeFiltersRow}>
            <Text style={[styles.activeFiltersText, { color: c.textSecondary }]}>
              Filters are active.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear filters"
              onPress={clearFilters}
              hitSlop={8}
            >
              <Text style={[styles.activeFiltersClear, { color: c.accent }]}>Clear</Text>
            </Pressable>
          </View>
        ) : null}

        {!hasTodos ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: c.surface, borderColor: c.border },
              isWide && styles.emptyCardWide,
            ]}
            testID="dashboard-empty"
          >
            <View style={[styles.emptyIcon, { backgroundColor: c.accentSoft }]}>
              <ListTodo size={32} color={c.accent} strokeWidth={1.9} />
            </View>
            <Text style={[styles.emptyTitle, { color: c.text }]}>No todos</Text>
            <Text style={[styles.emptyBody, { color: c.textSecondary }]}>
              Add a todo to start your list.
            </Text>
            <PrimaryButton
              testID="dashboard-empty-add"
              label="Add todo"
              icon={Plus}
              onPress={onAddTask}
              compact
              style={styles.emptyButton}
            />
          </View>
        ) : filteredCount === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: c.surfaceMuted }]}>
              <Search size={30} color={c.textSecondary} strokeWidth={1.9} />
            </View>
            <Text style={[styles.emptyTitle, { color: c.text }]}>No todos match</Text>
            <Text style={[styles.emptyBody, { color: c.textSecondary }]}>
              Try another priority, category, or search phrase.
            </Text>
            <PrimaryButton
              testID="filters-clear-empty"
              label="Clear filters"
              variant="secondary"
              onPress={clearFilters}
              compact
              style={styles.emptyButton}
            />
          </View>
        ) : (
          visibleSections.map((section) => {
            const tone = toneColor(section);
            const overdue = section.key === 'overdue';
            return (
              <View
                key={section.key}
                style={[
                  styles.section,
                  overdue && {
                    backgroundColor: c.dangerSoft,
                    borderColor: c.dangerBorder,
                    borderWidth: 1,
                    borderRadius: 24,
                    padding: 12,
                    marginHorizontal: -2,
                  },
                ]}
                testID={`section-${section.key}`}
              >
                <View style={styles.sectionHeaderRow}>
                  <View style={[styles.sectionBar, { backgroundColor: tone }]} />
                  <Text style={[styles.sectionTitle, { color: overdue ? c.danger : c.text }]}>
                    {section.label}
                  </Text>
                  <View
                    style={[
                      styles.countPill,
                      { backgroundColor: overdue ? c.surface : c.surfaceMuted, borderColor: c.border },
                    ]}
                  >
                    <Text style={[styles.countText, { color: overdue ? c.danger : c.textSecondary }]}>
                      {section.tasks.length}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.sectionHint, { color: overdue ? c.danger : c.textMuted }]}>
                  {section.hint}
                </Text>

                {section.tasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    items={itemsByTask.get(task.id) ?? []}
                    now={now}
                    onPress={() => onEditTask(task)}
                    onComplete={() => {
                      void completeTask(task.id).catch(() =>
                        showToast('Could not complete that todo.', 'danger'),
                      );
                    }}
                    onCompleteStep={(stepId) => {
                      void completeStep(task.id, stepId).catch(() =>
                        showToast('Could not update that step.', 'danger'),
                      );
                    }}
                    onToggleItem={(itemId) => {
                      void toggleChecklistItem(itemId).catch(() =>
                        showToast('Could not update the checklist.', 'danger'),
                      );
                    }}
                  />
                ))}
              </View>
            );
          })
        )}
      </ScrollView>

      {hasTodos ? (
        <View pointerEvents="box-none" style={styles.fabLayer}>
          <View
            pointerEvents="box-none"
            style={[styles.fabColumn, isWide && styles.fabColumnWide]}
          >
            <Pressable
              testID="dashboard-add"
              accessibilityRole="button"
              accessibilityLabel="Add todo"
              onPress={onAddTask}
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
              <Text style={[styles.fabText, { color: c.onAccent }]}>Add todo</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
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
    maxWidth: 900,
    alignSelf: 'center',
  },
  contentWide: {
    paddingHorizontal: 32,
    paddingTop: 28,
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  filterPanel: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    marginTop: 16,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 9,
  },
  filterLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginTop: 13,
    marginBottom: 7,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  clearFilters: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 3,
  },
  clearFiltersText: {
    fontSize: 13,
    fontWeight: '700',
  },
  activeFiltersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    marginLeft: 2,
  },
  activeFiltersText: {
    fontSize: 13,
    fontWeight: '500',
  },
  activeFiltersClear: {
    fontSize: 13,
    fontWeight: '700',
  },
  section: {
    marginTop: 22,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  countPill: {
    minWidth: 26,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  sectionHint: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 3,
    marginBottom: 11,
    marginLeft: 12,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
    marginTop: 24,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  emptyCardWide: {
    marginTop: 56,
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
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14.5,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 300,
  },
  emptyButton: {
    marginTop: 20,
    minWidth: 200,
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
    maxWidth: 900,
    alignSelf: 'center',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  fabColumnWide: {
    paddingHorizontal: 32,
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
