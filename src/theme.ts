export const colors = {
  ground: '#0E0F11',
  surface: '#1A1C20',
  bar: '#131519',
  line: '#24272C',
  outline: '#4A4F58',
  text: '#FFFFFF',
  textSoft: '#D6D9DE',
  textMuted: '#9AA0A6',
  yellow: '#F5C518',
  severe: '#FF6B4A',
  ok: '#3DDC84',
  you: '#4DA3FF',
};

// Loaded in src/app/_layout.tsx. Each weight is its own family, so never pair these with fontWeight.
export const fonts = {
  body: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  /** Numbers and titles. Narrow, so big figures fit. */
  display: 'BarlowSemiCondensed_700Bold',
  displaySemibold: 'BarlowSemiCondensed_600SemiBold',
};

/** The one card look used on every screen. */
export const card = {
  backgroundColor: colors.surface,
  borderWidth: 1,
  borderColor: colors.line,
  borderRadius: 16,
} as const;

/** Small capital label above a group. */
export const eyebrow = {
  color: colors.textMuted,
  fontFamily: fonts.semibold,
  fontSize: 13,
  letterSpacing: 1.2,
  textTransform: 'uppercase',
} as const;
