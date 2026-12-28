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
  // Vibrant Royal Cosmos Arcade Theme — luminous deep violet-indigo with crisp pop!
  background: '#0F0B29',
  backgroundDeep: '#09061B',
  backgroundElevated: '#1A1342',
  surface: '#211852',
  surfaceLight: '#2E226B',
  cardLight: '#211852',
  cardCream: '#2B1F63',

  // High-Contrast Crisp Starlight Ink
  textPrimary: '#FFFFFF',
  textSecondary: '#D8CCFF',
  textMuted: '#A799D9',
  textDark: '#FFFFFF',
  textDarkMuted: '#D8CCFF',

  // Electric Luminous Borders & Glass
  borderSubtle: '#3B2C82',
  borderBright: '#634BD1',
  glassSurface: 'rgba(33, 24, 82, 0.90)',
  glassSurfaceStrong: 'rgba(33, 24, 82, 0.97)',
  shadowDark: '#050214',
} as const;

export const DarkGradients = {
  ...Gradients,
  universeBg: ['#0F0B29', '#1D1248', '#0D2247'] as const,
  heroCard: ['#7C3AED', '#2563EB', '#06B6D4'] as const,
  goldBadge: ['#FDE047', '#F97316'] as const,
  mintButton: ['#10B981', '#06B6D4'] as const,
  coralButton: ['#EC4899', '#F97316'] as const,
  purpleButton: ['#8B5CF6', '#06B6D4'] as const,
  blueButton: ['#6366F1', '#0EA5E9'] as const,
} as const;
