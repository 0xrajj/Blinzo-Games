export const Colors = {
  // Bright Daylight Toybox / Arcade Surfaces
  background: '#EFF6FF',
  backgroundDeep: '#E0EEFF',
  backgroundElevated: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceLight: '#F1F5F9',
  cardLight: '#FFFFFF',
  cardCream: '#FFFDF7',

  // Blinzo Brand Palette (Bright, Playful, Non-Purple-Default)
  purple: '#6366F1',
  purpleLight: '#818CF8',
  purpleDark: '#4338CA',

  electricBlue: '#2563EB',
  electricBlueLight: '#38BDF8',

  cyan: '#06B6D4',
  cyanLight: '#0EA5E9',

  coral: '#FF5A5F',
  coralLight: '#FF8A8E',

  yellow: '#FFC800',
  yellowDark: '#E5A800',

  orange: '#FF7A1A',
  orangeDark: '#D95D00',

  mint: '#10B981',
  mintDark: '#059669',

  pink: '#F43F5E',
  pinkLight: '#FB7185',

  // Text (High-Contrast Daylight Ink)
  textPrimary: '#14213D',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textDark: '#14213D',
  textDarkMuted: '#475569',

  // Semantic
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
  info: '#0EA5E9',

  // Borders & Highlights
  borderSubtle: '#DCE7F5',
  borderBright: '#CBD5E1',
  glassSurface: 'rgba(255, 255, 255, 0.85)',
  glassSurfaceStrong: 'rgba(255, 255, 255, 0.96)',
  shadowDark: '#1E3A5F',
} as const;

export const Gradients = {
  universeBg: ['#E8F2FF', '#F5F9FF', '#FFF9EE'] as const,
  heroCard: ['#0EA5E9', '#2563EB', '#1D4ED8'] as const,
  goldBadge: ['#FFE047', '#FFA51F'] as const,
  mintButton: ['#10B981', '#06B6D4'] as const,
  coralButton: ['#FF5A5F', '#FF7A1A'] as const,
  purpleButton: ['#0EA5E9', '#2563EB'] as const,
  blueButton: ['#2563EB', '#06B6D4'] as const,
} as const;

export const DarkColors = {
  ...Colors,
  // Professional Matte Charcoal / Graphite Surfaces
  background: '#121418',
  backgroundDeep: '#0D0F12',
  backgroundElevated: '#171A20',
  surface: '#1C2027',
  surfaceLight: '#252A33',
  cardLight: '#1C2027',
  cardCream: '#22262E',

  // High-Contrast Soft Ink
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textDark: '#F1F5F9',
  textDarkMuted: '#94A3B8',

  // Borders & Glass
  borderSubtle: '#2E3440',
  borderBright: '#3B4252',
  glassSurface: 'rgba(28, 32, 39, 0.88)',
  glassSurfaceStrong: 'rgba(28, 32, 39, 0.96)',
  shadowDark: '#000000',
} as const;

export const DarkGradients = {
  ...Gradients,
  universeBg: ['#121418', '#171A20', '#1C2027'] as const,
  heroCard: ['#0284C7', '#1D4ED8', '#1E3A8A'] as const,
} as const;
