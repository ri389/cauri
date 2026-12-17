import type { Tone } from '@cauri/contracts';

/** The web site's design tokens (apps/web/src/app/globals.css), for React Native. */
export const colors = {
  ink: '#15201c',
  inkSoft: '#34413b',
  muted: '#56635d',
  faint: '#5f6b66',
  line: '#e1e6e4',
  field: '#8a9590',
  canvas: '#f4f6f5',
  track: '#ecefee',
  sunken: '#e4e9e7',
  white: '#ffffff',

  brand: '#0e4d64',
  brandDark: '#08384a',
  brandSoft: '#e1eef3',
  brandLine: '#bfd8e1',
  shell: '#f3e6c8',

  ok: '#1b6b36',
  okBright: '#25a55f',
  okSoft: '#e2f3e7',
  okDeep: '#14522a',
  wait: '#7a4e00',
  waitBright: '#e8b44a',
  waitDeep: '#5c3a00',
  waitSoft: '#fcefd2',
  waitLine: '#f0d79c',
  todo: '#46524d',
  todoSoft: '#ecefee',
  late: '#a3231b',
  lateDot: '#d9534a',
  lateDeep: '#7a1a14',
  lateSoft: '#fbe3e1',
  lateLine: '#f1b9b4',
  dangerLine: '#e2a8a3',
} as const;

/** Text and background of a status pill, by tone. */
export const toneColors: Readonly<Record<Tone, { text: string; background: string }>> = {
  ok: { text: colors.ok, background: colors.okSoft },
  wait: { text: colors.wait, background: colors.waitSoft },
  todo: { text: colors.todo, background: colors.todoSoft },
  late: { text: colors.late, background: colors.lateSoft },
  info: { text: colors.brand, background: colors.brandSoft },
};

/**
 * Poppins, loaded in the root layout. On Android a custom font ignores
 * `fontWeight`: each weight is its own family, picked here.
 */
export const fonts = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  extrabold: 'Poppins_800ExtraBold',
} as const;
export type FontWeight = keyof typeof fonts;

export const radius = { field: 12, card: 16, pill: 999 } as const;

/** Smallest comfortable tap target (WCAG 2.5.5, Apple and Material guidelines). */
export const TAP = 44;
