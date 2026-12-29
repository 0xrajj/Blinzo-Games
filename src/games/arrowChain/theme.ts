export interface TileTheme {
  face: string;
  lip: string;
  sheen: string;
  rim: string;
  glow: string;
}

export const ARROW_TILE_THEMES: Record<string, TileTheme> = {
  '#0EA5E9': {
    face: '#0EA5E9',
    lip: '#0369A1',
    sheen: 'rgba(224,242,254,0.42)',
    rim: 'rgba(255,255,255,0.72)',
    glow: '#38BDF8',
  },
  '#10B981': {
    face: '#10B981',
    lip: '#047857',
    sheen: 'rgba(209,250,229,0.40)',
    rim: 'rgba(255,255,255,0.70)',
    glow: '#34D399',
  },
  '#F59E0B': {
    face: '#F59E0B',
    lip: '#B45309',
    sheen: 'rgba(254,243,199,0.45)',
    rim: 'rgba(255,251,235,0.78)',
    glow: '#FBBF24',
  },
  '#F43F5E': {
    face: '#F43F5E',
    lip: '#BE123C',
    sheen: 'rgba(255,228,230,0.38)',
    rim: 'rgba(255,255,255,0.68)',
    glow: '#FB7185',
  },
  '#06B6D4': {
    face: '#06B6D4',
    lip: '#0E7490',
    sheen: 'rgba(207,250,254,0.42)',
    rim: 'rgba(255,255,255,0.72)',
    glow: '#22D3EE',
  },
  '#F97316': {
    face: '#F97316',
    lip: '#C2410C',
    sheen: 'rgba(255,237,213,0.40)',
    rim: 'rgba(255,255,255,0.70)',
    glow: '#FB923C',
  },
  '#3B82F6': {
    face: '#3B82F6',
    lip: '#1D4ED8',
    sheen: 'rgba(219,234,254,0.40)',
    rim: 'rgba(255,255,255,0.70)',
    glow: '#60A5FA',
  },
  '#14B8A6': {
    face: '#14B8A6',
    lip: '#0F766E',
    sheen: 'rgba(204,251,241,0.40)',
    rim: 'rgba(255,255,255,0.70)',
    glow: '#2DD4BF',
  },
  '#FACC15': {
    face: '#F59E0B',
    lip: '#92400E',
    sheen: 'rgba(255,251,235,0.52)',
    rim: '#FEF08A',
    glow: '#FDE047',
  },
  '#64748B': {
    face: '#475569',
    lip: '#1E293B',
    sheen: 'rgba(203,213,225,0.22)',
    rim: 'rgba(148,163,184,0.55)',
    glow: '#64748B',
  },
};

export function getTileTheme(color: string, isGold: boolean, isBlocker: boolean): TileTheme {
  if (isBlocker) return ARROW_TILE_THEMES['#64748B'];
  if (isGold) return ARROW_TILE_THEMES['#FACC15'];
  return ARROW_TILE_THEMES[color] ?? ARROW_TILE_THEMES['#0EA5E9'];
}

export function getDifficultyMeta(level: number): { label: string; color: string; bg: string } {
  if (level <= 20) return { label: 'STARTER', color: '#059669', bg: 'rgba(16,185,129,0.14)' };
  if (level <= 80) return { label: 'TRICKY', color: '#0284C7', bg: 'rgba(14,165,233,0.14)' };
  if (level <= 180) return { label: 'TACTICAL', color: '#D97706', bg: 'rgba(245,158,11,0.16)' };
  if (level <= 320) return { label: 'EXPERT', color: '#EA580C', bg: 'rgba(249,115,22,0.16)' };
  return { label: 'MASTER', color: '#E11D48', bg: 'rgba(244,63,94,0.16)' };
}
