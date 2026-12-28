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
  // Sleek Obsidian Teal Pro-Gaming Theme (crisp carbon-slate + emerald/cyan accents, zero purple)
  background: '#0B1114',
  backgroundDeep: '#070B0D',
  backgroundElevated: '#101A1F',
  surface: '#162228',
  surfaceLight: '#1E2E35',
  cardLight: '#162228',
  cardCream: '#1C2B32',

  // Pure Crisp White & Cool Slate Ink
  textPrimary: '#F8FAFC',
  textSecondary: '#CBE0E6',
  textMuted: '#8CA8B3',
  textDark: '#F8FAFC',
  textDarkMuted: '#CBE0E6',

  // Sharp Frosted Teal-Slate Borders & Glass
  borderSubtle: '#29424B',
  borderBright: '#3D6472',
  glassSurface: 'rgba(22, 34, 40, 0.90)',
  glassSurfaceStrong: 'rgba(22, 34, 40, 0.97)',
  shadowDark: '#020507',
} as const;

export const DarkGradients = {
  ...Gradients,
  universeBg: ['#0B1114', '#0F1A1F', '#12242B'] as const,
  heroCard: ['#059669', '#0D9488', '#0284C7'] as const,
  goldBadge: ['#FDE047', '#F59E0B'] as const,
  mintButton: ['#10B981', '#06B6D4'] as const,
  coralButton: ['#F97316', '#EF4444'] as const,
  purpleButton: ['#0D9488', '#0284C7'] as const,
  blueButton: ['#0284C7', '#10B981'] as const,
} as const;
