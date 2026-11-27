import { Platform } from 'react-native';

export const colors = {
  bg: '#FBFBFA',           // near-white ground
  card: '#FFFFFF',          // clean white cards
  cardBorder: '#ECECEE',   // light neutral border
  primary: '#5B6CFF',      // indigo — buttons, active states, emphasis
  primaryDim: '#EEF0FF',   // soft indigo tint
  blue: '#2DBEF0',         // sky — links & sub-goals
  teal: '#16C79A',         // mint — accents
  text: '#16161A',         // near-black
  muted: '#94949B',        // neutral gray
  success: '#16C79A',      // mint green
  progress: '#16C79A',     // progress bars read as "growing"
  danger: '#E2574C',       // soft brick — destructive actions
  inputBg: '#F5F5F7',      // light neutral input background
  warnBg: '#FFF4E8',       // warm tint — notices & errors
  warnBorder: '#FFD9A8',   // warm border for notices
};

// Playful accent set — cycle through these so each goal, step and
// action button gets its own color. Order matters: it's the rotation.
export const accents = [
  '#5B6CFF', // indigo
  '#FF6B5A', // coral
  '#16C79A', // mint
  '#9B5BFF', // violet
  '#FFB020', // amber
  '#2DBEF0', // sky
] as const;

// Pick a stable accent for anything with a position (step 1, goal 3, …)
export function accentFor(index: number): string {
  return accents[Math.abs(index) % accents.length];
}

// Translucent version of an accent, for soft tinted backgrounds.
// alpha: '12' ≈ 7%, '22' ≈ 13%, '55' ≈ 33%
export function tint(hex: string, alpha: string = '14'): string {
  return `${hex}${alpha}`;
}

// Gradient pairs — use with expo-linear-gradient
export const gradients = {
  primary: ['#5B6CFF', '#9B5BFF'] as const,   // indigo → violet (buttons)
  focus:   ['#5B6CFF', '#2DBEF0'] as const,   // indigo → sky (Focus Mode banner)
  card:    ['#F7F8FF', '#FBFBFA'] as const,   // whisper indigo (subtle card headers)
  warm:    ['#FF6B5A', '#FFB020'] as const,   // coral → amber (celebration moments)
};

// Logo sizing. The web build renders on a much larger canvas than a
// phone, so every logo gets a bigger size there.
const isWeb = Platform.OS === 'web';
export const logo = {
  login:      isWeb ? 180 : 90,
  splash:     isWeb ? 280 : 140,
  loading:    isWeb ? 280 : 200,
  setup:      isWeb ? 340 : 250,
  planBanner: isWeb ? 60  : 40,
};

export const spacing = {
  xs: 4,
  sm: 10,
  md: 18,
  lg: 28,
  xl: 40,
  xxl: 56,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
};
