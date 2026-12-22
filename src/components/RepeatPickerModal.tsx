import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Circle, CircleDot, Minus, Plus, Repeat, X } from 'lucide-react-native';

import {
  RECURRENCE_PRESETS,
  RECURRENCE_UNITS,
  createRecurrence,
  describeRecurrence,
} from '../core/recurrence';
import type { RecurrenceRule, RecurrenceType, RecurrenceUnit } from '../types/models';
import { useTheme } from '../theme';
import { Chip, IconButton, PrimaryButton } from './Controls';

interface RepeatPickerModalProps {
  visible: boolean;
  value: RecurrenceRule;
  onCancel: () => void;
  onConfirm: (rule: RecurrenceRule) => void;
}

export function RepeatPickerModal({
  visible,
  value,
  onCancel,
  onConfirm,
}: RepeatPickerModalProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [type, setType] = useState<RecurrenceType>(value.type);
  const [interval, setIntervalValue] = useState(value.interval ?? 3);
  const [unit, setUnit] = useState<RecurrenceUnit>(value.unit ?? 'months');

  useEffect(() => {
    if (!visible) return;
    setType(value.type);
    setIntervalValue(Math.min(99, Math.max(1, value.interval ?? 3)));
    setUnit(value.unit ?? 'months');
  }, [visible, value.type, value.interval, value.unit]);

  const preview = describeRecurrence(
    type === 'custom' ? { type, interval, unit } : { type },
  );

  const confirm = () => {
    const next = createRecurrence(type, { interval, unit });
    // Preserve end-of-month / leap-day anchors when the original rule had them.
    if (type !== 'none') {
      if (value.anchorDay !== undefined) next.anchorDay = value.anchorDay;
      if (value.anchorMonth !== undefined) next.anchorMonth = value.anchorMonth;
    }
    onConfirm(next);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <View style={[styles.backdrop, { backgroundColor: c.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Close repeat picker" />
        <View
          style={[
            styles.sheet,
            { backgroundColor: c.bgElevated, borderColor: c.border },
            theme.shadows.floating,
          ]}
          testID="repeat-picker"
        >
          <View style={styles.headerRow}>
            <View style={styles.headerTitleRow}>
              <Repeat size={19} color={c.accent} strokeWidth={2.1} />
              <Text style={[styles.sheetTitle, { color: c.text }]}>Repeat</Text>
            </View>
            <IconButton icon={X} label="Close repeat picker" onPress={onCancel} size={36} iconSize={18} />
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {RECURRENCE_PRESETS.map((preset) => {
              const active = type === preset.type;
              return (
                <Pressable
                  key={preset.type}
                  testID={`repeat-option-${preset.type}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setType(preset.type)}
                  style={({ pressed }) => [
                    styles.optionRow,
                    {
                      backgroundColor: active ? c.accentSoft : pressed ? c.surfaceMuted : 'transparent',
                      borderColor: active ? c.accent : c.border,
                    },
                  ]}
                >
                  {active ? (
                    <CircleDot size={20} color={c.accent} strokeWidth={2.2} />
                  ) : (
                    <Circle size={20} color={c.textMuted} strokeWidth={1.9} />
                  )}
                  <View style={styles.optionText}>
                    <Text style={[styles.optionLabel, { color: c.text }]}>{preset.label}</Text>
                    <Text style={[styles.optionHint, { color: c.textSecondary }]}>{preset.hint}</Text>
                  </View>
                </Pressable>
              );
            })}

            {type === 'custom' ? (
              <View style={[styles.customCard, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
                <Text style={[styles.customLabel, { color: c.textSecondary }]}>Repeat every</Text>
                <View style={styles.intervalRow}>
                  <IconButton
                    testID="repeat-interval-minus"
                    icon={Minus}
                    label="Decrease interval"
                    onPress={() => setIntervalValue((current) => Math.max(1, current - 1))}
                    size={38}
                    iconSize={17}
                    backgroundColor={c.surface}
                  />
                  <Text style={[styles.intervalValue, { color: c.text }]} testID="repeat-interval-value">
                    {interval}
                  </Text>
                  <IconButton
                    testID="repeat-interval-plus"
                    icon={Plus}
                    label="Increase interval"
                    onPress={() => setIntervalValue((current) => Math.min(99, current + 1))}
                    size={38}
                    iconSize={17}
                    backgroundColor={c.surface}
                  />
                </View>
                <View style={styles.unitRow}>
                  {RECURRENCE_UNITS.map((entry) => (
                    <Chip
                      key={entry.unit}
                      label={entry.label}
                      active={unit === entry.unit}
                      onPress={() => setUnit(entry.unit)}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.footerRow}>
            <Text style={[styles.preview, { color: c.textSecondary }]} numberOfLines={1}>
              {preview}
            </Text>
            <PrimaryButton
              testID="repeat-done"
              label="Use rule"
              onPress={confirm}
              compact
              style={styles.doneButton}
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
    padding: 16,
  },
  sheet: {
    width: '100%',
    maxWidth: 410,
    maxHeight: '88%',
    borderRadius: 26,
    borderWidth: 1,
    padding: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  list: {
    flexGrow: 0,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 7,
  },
  optionText: {
    flex: 1,
    gap: 1,
  },
  optionLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  optionHint: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  customCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginTop: 4,
    marginBottom: 6,
    gap: 10,
  },
  customLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  intervalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  intervalValue: {
    fontSize: 26,
    fontWeight: '800',
    minWidth: 44,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  unitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 10,
  },
  preview: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  doneButton: {
    minWidth: 118,
  },
});
