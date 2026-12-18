export type StackGameMode = 'classic' | 'turbo' | 'zen';

export interface ModeConfig {
  id: StackGameMode;
  label: string;
  tagline: string;
  baseSpeed: number;
  speedStep: number;
  maxSpeed: number;
  perfectTolerance: number;
  coinMultiplier: number;
  initialFocusCharges: number;
  accentColor: string;
}

export const MODE_CONFIGS: Record<StackGameMode, ModeConfig> = {
  classic: {
    id: 'classic',
    label: 'Classic',
    tagline: 'Balanced arcade climb',
    baseSpeed: 2.8,
    speedStep: 0.13,
    maxSpeed: 7.4,
    perfectTolerance: 8,
    coinMultiplier: 1,
    initialFocusCharges: 2,
    accentColor: '#10B981',
  },
  turbo: {
    id: 'turbo',
    label: 'Turbo Rush',
    tagline: 'High speed • 2x Coins',
    baseSpeed: 4.1,
    speedStep: 0.18,
    maxSpeed: 9.2,
    perfectTolerance: 7,
    coinMultiplier: 2,
    initialFocusCharges: 3,
    accentColor: '#FF7A1A',
  },
  zen: {
    id: 'zen',
    label: 'Zen',
    tagline: 'Relaxed pace • Wide snap',
    baseSpeed: 2.2,
    speedStep: 0.06,
    maxSpeed: 4.8,
    perfectTolerance: 13,
    coinMultiplier: 1,
    initialFocusCharges: 3,
    accentColor: '#0EA5E9',
  },
};

export interface BiomeTheme {
  name: string;
  minBlocks: number;
  skyColors: readonly [string, string, string];
  textColor: string;
  badgeBg: string;
  showStars: boolean;
  showClouds: boolean;
}

export const BIOMES: BiomeTheme[] = [
  {
    name: 'Meadow Sky',
    minBlocks: 0,
    skyColors: ['#BAE6FD', '#E0F2FE', '#FEF9C3'],
    textColor: '#0F172A',
    badgeBg: 'rgba(255,255,255,0.78)',
    showStars: false,
    showClouds: true,
  },
  {
    name: 'Golden Sunset',
    minBlocks: 10,
    skyColors: ['#FB7185', '#FDBA74', '#FEF08A'],
    textColor: '#1E293B',
    badgeBg: 'rgba(255,255,255,0.75)',
    showStars: false,
    showClouds: true,
  },
  {
    name: 'Twilight Dusk',
    minBlocks: 25,
    skyColors: ['#4338CA', '#818CF8', '#F472B6'],
    textColor: '#FFFFFF',
    badgeBg: 'rgba(15,23,42,0.45)',
    showStars: true,
    showClouds: false,
  },
  {
    name: 'Cosmic Orbit',
    minBlocks: 45,
    skyColors: ['#090D16', '#1E1B4B', '#312E81'],
    textColor: '#F8FAFC',
    badgeBg: 'rgba(15,23,42,0.65)',
    showStars: true,
    showClouds: false,
  },
];

export interface BlockPalette {
  top: string;
  bottom: string;
  edge: string;
}

export const BLOCK_PALETTES: BlockPalette[] = [
  { top: '#34D399', bottom: '#10B981', edge: '#047857' },
  { top: '#22D3EE', bottom: '#06B6D4', edge: '#0E7490' },
  { top: '#38BDF8', bottom: '#0EA5E9', edge: '#0369A1' },
  { top: '#60A5FA', bottom: '#3B82F6', edge: '#1D4ED8' },
  { top: '#818CF8', bottom: '#6366F1', edge: '#4338CA' },
  { top: '#F472B6', bottom: '#EC4899', edge: '#BE185D' },
  { top: '#FB7185', bottom: '#F43F5E', edge: '#BE123C' },
  { top: '#FB923C', bottom: '#F97316', edge: '#C2410C' },
  { top: '#FACC15', bottom: '#EAB308', edge: '#A16207' },
];

export const GOLD_PALETTE: BlockPalette = {
  top: '#FEF08A',
  bottom: '#F59E0B',
  edge: '#B45309',
};

export interface StackBlock {
  id: number;
  x: number;
  width: number;
  palette: BlockPalette;
  isGolden?: boolean;
  isPerfect?: boolean;
}

export interface FallingSlice {
  id: number;
  x: number;
  bottom: number;
  width: number;
  palette: BlockPalette;
  dir: number;
}

export interface FloatingPopup {
  id: number;
  text: string;
  subtext?: string;
  x: number;
  bottom: number;
  color: string;
}

export interface ShockwaveEffect {
  id: number;
  x: number;
  bottom: number;
  width: number;
  color: string;
}
