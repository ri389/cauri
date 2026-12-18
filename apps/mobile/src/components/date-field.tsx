import { formatDateFr } from '@cauri/contracts';
import { daysInMonth, type CalendarDate } from '@cauri/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, TAP } from '@/theme';
import { BackIcon, CalendarIcon, ChevronIcon } from './icons';
import { Sheet } from './sheet';
import { Button, Text } from './ui';

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/**
 * Today in Benin (UTC+1 all year, no daylight saving), without `Intl` time
 * zones, which Hermes does not support everywhere.
 */
export function todayInBenin(now: Date = new Date()): CalendarDate {
  return new Date(now.getTime() + 3_600_000).toISOString().slice(0, 10) as CalendarDate;
}

const pad = (value: number) => String(value).padStart(2, '0');
const dateOf = (year: number, month: number, day: number) =>
  `${String(year)}-${pad(month)}-${pad(day)}` as CalendarDate;

/** A date shown as text; a tap opens a month calendar in a sheet. */
export function DateField({
  label,
  value,
  onChange,
  min,
  error,
  hint,
}: {
  label: string;
  value: CalendarDate | null;
  onChange: (date: CalendarDate) => void;
  min?: CalendarDate;
  error?: string | undefined;
  hint?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const note = error ?? hint;
  return (
    <View style={styles.field}>
      <Text weight="semibold" size={14}>
        {label}
      </Text>
      <Pressable
        onPress={() => {
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${value ? formatDateFr(value, { weekday: true }) : 'à choisir'}`}
        style={[styles.box, { borderColor: error !== undefined ? colors.late : colors.field }]}
      >
        <CalendarIcon size={20} color={colors.muted} />
        <Text color={value ? colors.ink : colors.field} style={styles.grow}>
          {value ? formatDateFr(value, { weekday: true }) : 'Choisir une date'}
        </Text>
        <ChevronIcon size={18} color={colors.muted} />
      </Pressable>
      {note !== undefined && (
        <Text
          size={13}
          color={error === undefined ? colors.muted : colors.late}
          weight={error === undefined ? 'regular' : 'medium'}
        >
          {note}
        </Text>
      )}
      <Sheet
        visible={open}
        onClose={() => {
          setOpen(false);
        }}
        title={label}
      >
        <Calendar
          value={value}
          min={min}
          onPick={(date) => {
            onChange(date);
            setOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}

function Calendar({
  value,
  min,
  onPick,
}: {
  value: CalendarDate | null;
  min: CalendarDate | undefined;
  onPick: (date: CalendarDate) => void;
}) {
  const start = value ?? min ?? todayInBenin();
  const [shown, setShown] = useState({
    year: Number(start.slice(0, 4)),
    month: Number(start.slice(5, 7)),
  });
  const { year, month } = shown;
  const days = daysInMonth(year, month);
  // Monday first: getUTCDay is 0 on Sunday.
  const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: days }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, week) =>
    cells.slice(week * 7, week * 7 + 7),
  );
  const minMonth = min ? min.slice(0, 7) : null;
  const canGoBack = minMonth === null || `${String(year)}-${pad(month)}` > minMonth;
  const today = todayInBenin();

  const move = (step: number) => {
    const index = year * 12 + (month - 1) + step;
    setShown({ year: Math.floor(index / 12), month: (index % 12) + 1 });
  };

  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <Pressable
          onPress={() => {
            move(-1);
          }}
          disabled={!canGoBack}
          accessibilityRole="button"
          accessibilityLabel="Mois précédent"
          style={styles.arrow}
        >
          <BackIcon size={22} color={canGoBack ? colors.brand : colors.line} />
        </Pressable>
        <Text weight="semibold" size={17} accessibilityRole="header">
          {MONTHS[month - 1]} {year}
        </Text>
        <Pressable
          onPress={() => {
            move(1);
          }}
          accessibilityRole="button"
          accessibilityLabel="Mois suivant"
          style={styles.arrow}
        >
          <ChevronIcon size={22} color={colors.brand} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((day, index) => (
          <Text key={index} size={13} color={colors.muted} style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>
      {weeks.map((week, row) => (
        <View key={row} style={styles.week}>
          {week.map((day, column) => {
            if (day === null) return <View key={column} style={styles.cell} />;
            const date = dateOf(year, month, day);
            const disabled = min !== undefined && date < min;
            const selected = date === value;
            const isToday = date === today;
            return (
              <Pressable
                key={column}
                onPress={() => {
                  onPick(date);
                }}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={formatDateFr(date, { weekday: true })}
                accessibilityState={{ selected, disabled }}
                style={styles.cell}
              >
                <View style={[styles.day, isToday && styles.today, selected && styles.selected]}>
                  <Text
                    weight={selected || isToday ? 'semibold' : 'regular'}
                    size={15}
                    color={selected ? colors.white : disabled ? colors.line : colors.ink}
                  >
                    {day}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      {(min === undefined || today >= min) && (
        <Button
          variant="link"
          onPress={() => {
            onPick(today);
          }}
        >
          Aujourd’hui
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  grow: { flex: 1 },
  box: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: radius.field,
    borderWidth: 1.5,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
  },
  calendar: { gap: 4 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, height: TAP, alignItems: 'center', justifyContent: 'center' },
  day: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  today: { borderWidth: 1.5, borderColor: colors.brandLine },
  selected: { backgroundColor: colors.brand, borderColor: colors.brand },
});
