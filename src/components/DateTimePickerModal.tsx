import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Minus,
  Plus,
  X,
} from 'lucide-react-native';

import {
  MONTHS_LONG,
  WEEKDAYS_SHORT,
  buildMonthGrid,
  isSameDay,
  startOfDay,
} from '../core/dates';
import { useTheme } from '../theme';
import { IconButton, PrimaryButton } from './Controls';

interface DateTimePickerModalProps {
  visible: boolean;
  value: string | null;
  onCancel: () => void;
  onConfirm: (iso: string | null) => void;
}

const WEEK_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function defaultPickerDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
}

export function DateTimePickerModal({
  visible,
  value,
  onCancel,
  onConfirm,
}: DateTimePickerModalProps) {
  const { theme } = useTheme();
  const c = theme.colors;

  const [selected, setSelected] = useState<Date>(defaultPickerDate);
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const base = defaultPickerDate();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [hour12, setHour12] = useState(9);
  const [minute, setMinute] = useState(0);
  const [meridiem, setMeridiem] = useState<'AM' | 'PM'>('AM');

  useEffect(() => {
    if (!visible) return;
    const base = value ? new Date(value) : defaultPickerDate();
    const valid = Number.isNaN(base.getTime()) ? defaultPickerDate() : base;
    setSelected(startOfDay(valid));
    setViewMonth(new Date(valid.getFullYear(), valid.getMonth(), 1));
    const h24 = valid.getHours();
    setHour12(h24 % 12 === 0 ? 12 : h24 % 12);
    setMinute(valid.getMinutes());
    setMeridiem(h24 >= 12 ? 'PM' : 'AM');
  }, [visible, value]);

  const today = useMemo(() => startOfDay(new Date()), [visible]);
  const cells = useMemo(
    () => buildMonthGrid(viewMonth.getFullYear(), viewMonth.getMonth()),
    [viewMonth],
  );

  const changeMonth = (delta: number) => {
    setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  };

  const changeHour = (delta: number) => {
    setHour12((current) => {
      const next = current + delta;
      if (next > 12) return 1;
      if (next < 1) return 12;
      return next;
    });
  };

  const changeMinute = (delta: number) => {
    setMinute((current) => (current + delta + 60) % 60);
  };

  const confirm = () => {
    const hours24 = (hour12 % 12) + (meridiem === 'PM' ? 12 : 0);
    const result = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate(),
      hours24,
      minute,
      0,
      0,
    );
    onConfirm(result.toISOString());
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <View style={[styles.backdrop, { backgroundColor: c.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Close date picker" />
        <View
          style={[
            styles.sheet,
            { backgroundColor: c.bgElevated, borderColor: c.border },
            theme.shadows.floating,
          ]}
          testID="date-time-picker"
        >
          <View style={styles.headerRow}>
            <View style={styles.headerTitleRow}>
              <CalendarDays size={19} color={c.accent} strokeWidth={2.1} />
              <Text style={[styles.sheetTitle, { color: c.text }]}>Due date & time</Text>
            </View>
            <IconButton icon={X} label="Close date picker" onPress={onCancel} size={36} iconSize={18} />
          </View>

          <View style={styles.monthRow}>
            <IconButton
              testID="date-picker-prev-month"
              icon={ChevronLeft}
              label="Previous month"
              onPress={() => changeMonth(-1)}
              size={36}
              iconSize={19}
            />
            <Text style={[styles.monthLabel, { color: c.text }]}>
              {MONTHS_LONG[viewMonth.getMonth()]} {viewMonth.getFullYear()}
            </Text>
            <IconButton
              testID="date-picker-next-month"
              icon={ChevronRight}
              label="Next month"
              onPress={() => changeMonth(1)}
              size={36}
              iconSize={19}
            />
          </View>

          <View style={styles.weekRow}>
            {WEEK_HEADERS.map((label, index) => (
              <Text key={`${label}-${index}`} style={[styles.weekLabel, { color: c.textMuted }]}>
                {label}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((day) => {
              const inMonth = day.getMonth() === viewMonth.getMonth();
              const isSelected = isSameDay(day, selected);
              const isToday = isSameDay(day, today);
              const dateKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(
                day.getDate(),
              ).padStart(2, '0')}`;
              return (
                <Pressable
                  key={dateKey}
                  testID={`date-picker-day-${dateKey}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${WEEKDAYS_SHORT[day.getDay()]} ${day.getDate()} ${MONTHS_LONG[day.getMonth()]}`}
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => {
                    setSelected(startOfDay(day));
                    if (!inMonth) {
                      setViewMonth(new Date(day.getFullYear(), day.getMonth(), 1));
                    }
                  }}
                  style={styles.dayCell}
                >
                  <View
                    style={[
                      styles.dayCircle,
                      isSelected && { backgroundColor: c.accent },
                      !isSelected && isToday && { borderWidth: 1.5, borderColor: c.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        { color: isSelected ? c.onAccent : inMonth ? c.text : c.textMuted },
                        isSelected && { fontWeight: '800' },
                      ]}
                    >
                      {day.getDate()}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.timeCard, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
            <View style={styles.timeLabelRow}>
              <Clock size={15} color={c.textSecondary} strokeWidth={2.1} />
              <Text style={[styles.timeLabel, { color: c.textSecondary }]}>Time</Text>
            </View>
            <View style={styles.timeControls}>
              <View style={styles.stepper}>
                <IconButton
                  icon={Minus}
                  label="Hour earlier"
                  onPress={() => changeHour(-1)}
                  size={32}
                  iconSize={15}
                  backgroundColor={c.surface}
                />
                <Text style={[styles.timeValue, { color: c.text }]}>{String(hour12).padStart(2, '0')}</Text>
                <IconButton
                  icon={Plus}
                  label="Hour later"
                  onPress={() => changeHour(1)}
                  size={32}
                  iconSize={15}
                  backgroundColor={c.surface}
                />
              </View>
              <Text style={[styles.colon, { color: c.textMuted }]}>:</Text>
              <View style={styles.stepper}>
                <IconButton
                  icon={Minus}
                  label="Minute earlier"
                  onPress={() => changeMinute(-5)}
                  size={32}
                  iconSize={15}
                  backgroundColor={c.surface}
                />
                <Text style={[styles.timeValue, { color: c.text }]}>{String(minute).padStart(2, '0')}</Text>
                <IconButton
                  icon={Plus}
                  label="Minute later"
                  onPress={() => changeMinute(5)}
                  size={32}
                  iconSize={15}
                  backgroundColor={c.surface}
                />
              </View>
              <View style={[styles.meridiem, { backgroundColor: c.surface, borderColor: c.border }]}>
                {(['AM', 'PM'] as const).map((entry) => {
                  const active = meridiem === entry;
                  return (
                    <Pressable
                      key={entry}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => setMeridiem(entry)}
                      style={[styles.meridiemButton, active && { backgroundColor: c.accent }]}
                    >
                      <Text
                        style={[
                          styles.meridiemText,
                          { color: active ? c.onAccent : c.textSecondary },
                        ]}
                      >
                        {entry}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={styles.footerRow}>
            <PrimaryButton
              testID="date-picker-clear"
              label="No date"
              variant="ghost"
              onPress={() => onConfirm(null)}
              compact
            />
            <PrimaryButton
              testID="date-picker-done"
              label="Set date"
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
    maxWidth: 400,
    borderRadius: 26,
    borderWidth: 1,
    padding: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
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
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 8,
  },
  monthLabel: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  weekLabel: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '700',
    paddingVertical: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: `${100 / 7}%`,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    width: 35,
    height: 35,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
  },
  timeCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 11,
    marginTop: 10,
  },
  timeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  timeLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  timeControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeValue: {
    fontSize: 19,
    fontWeight: '700',
    minWidth: 30,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  colon: {
    fontSize: 19,
    fontWeight: '700',
    marginHorizontal: 1,
  },
  meridiem: {
    flexDirection: 'row',
    borderRadius: 11,
    borderWidth: 1,
    padding: 3,
    marginLeft: 5,
  },
  meridiemButton: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  meridiemText: {
    fontSize: 12,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    gap: 10,
  },
  doneButton: {
    flex: 1,
    maxWidth: 180,
  },
});
