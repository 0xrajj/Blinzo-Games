export type UnoColor = 'red' | 'blue' | 'green' | 'yellow';
export type UnoCardColor = UnoColor | 'wild';
export type UnoValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  value: UnoValue;
}

export const UNO_COLORS: UnoColor[] = ['red', 'blue', 'green', 'yellow'];

export const UNO_HEX: Record<UnoCardColor, string> = {
  red: '#DC2626',
  blue: '#2563EB',
  green: '#16A34A',
  yellow: '#EAB308',
  wild: '#111827',
};

export function shuffleCards<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Builds an authentic 108-card UNO Classic deck */
export function createUnoDeck(): UnoCard[] {
  const deck: UnoCard[] = [];
  let uid = 1;

  for (const color of UNO_COLORS) {
    // One 0 per color
    deck.push({ id: `u_${uid++}`, color, value: '0' });
    // Two of 1-9 + Skip, Reverse, Draw Two per color
    const pairs: UnoValue[] = [
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      'skip',
      'reverse',
      'draw2',
    ];
    for (const val of pairs) {
      deck.push({ id: `u_${uid++}`, color, value: val });
      deck.push({ id: `u_${uid++}`, color, value: val });
    }
  }

  // Four Wild and Four Wild Draw Four
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `u_${uid++}`, color: 'wild', value: 'wild' });
    deck.push({ id: `u_${uid++}`, color: 'wild', value: 'wild4' });
  }

  return shuffleCards(deck);
}

export function isCardPlayable(
  card: UnoCard,
  topCard: UnoCard,
  activeColor: UnoColor
): boolean {
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

export function pickBotColor(hand: UnoCard[]): UnoColor {
  const counts: Record<UnoColor, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const c of hand) {
    if (c.color !== 'wild') counts[c.color] += 1;
  }
  let best: UnoColor = 'red';
  let max = -1;
  for (const col of UNO_COLORS) {
    if (counts[col] > max) {
      max = counts[col];
      best = col;
    }
  }
  return best;
}

const COLOR_ORDER: Record<UnoCardColor, number> = {
  red: 0,
  blue: 1,
  green: 2,
  yellow: 3,
  wild: 4,
};

const VALUE_ORDER: Record<UnoValue, number> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  skip: 10,
  reverse: 11,
  draw2: 12,
  wild: 13,
  wild4: 14,
};

export function sortUnoHand(hand: UnoCard[]): UnoCard[] {
  return [...hand].sort((a, b) => {
    const colorDiff = COLOR_ORDER[a.color] - COLOR_ORDER[b.color];
    if (colorDiff !== 0) return colorDiff;
    return VALUE_ORDER[a.value] - VALUE_ORDER[b.value];
  });
}

export function pickBotCard(
  hand: UnoCard[],
  topCard: UnoCard,
  activeColor: UnoColor,
  difficulty: 'easy' | 'medium' | 'hard',
  nextPlayerCardCount = 7
): UnoCard | null {
  const playable = hand.filter((c) => isCardPlayable(c, topCard, activeColor));
  if (playable.length === 0) return null;

  if (difficulty === 'easy') {
    return playable[Math.floor(Math.random() * playable.length)];
  }

  // If next opponent is close to winning, aggressively play +4 / +2 / Skip / Reverse
  if (nextPlayerCardCount <= 2) {
    const attack =
      playable.find((c) => c.value === 'wild4') ??
      playable.find((c) => c.value === 'draw2') ??
      playable.find((c) => c.value === 'skip') ??
      playable.find((c) => c.value === 'reverse');
    if (attack) return attack;
  }

  // Medium/Hard: prefer colored high-value/action cards -> save Wilds for last
  const colored = playable.filter((c) => c.color !== 'wild');
  if (colored.length > 0) {
    if (difficulty === 'hard') {
      const sorted = [...colored].sort((a, b) => VALUE_ORDER[b.value] - VALUE_ORDER[a.value]);
      return sorted[0];
    }
    return colored[0];
  }

  return playable.find((c) => c.value === 'wild') ?? playable[0];
}
