export interface Theme {
  name: 'light' | 'dark';
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  gradient: readonly [string, string];
  income: string;
  expense: string;
  transfer: string;
  danger: string;
  incomeSoft: string;
  expenseSoft: string;
  shadow: string;
  /** luxury banking accents */
  gold: string;
  goldSoft: string;
  onHeader: string;
  headerCard: string;
  headerCardAlt: string;
  onHeaderMuted: string;
}

const light: Theme = {
  name: 'light',
  bg: '#F7F4EE',
  card: '#FFFFFF',
  cardAlt: '#F1EDE3',
  text: '#17130B',
  muted: '#6E6553',
  border: '#E7E0D2',
  primary: '#0F766E',
  primarySoft: '#DCEFEA',
  onPrimary: '#FFFFFF',
  gradient: ['#0B5F57', '#12806F'],
  income: '#128A52',
  expense: '#C22E2E',
  transfer: '#8A6D1F',
  danger: '#B42318',
  incomeSoft: '#E3F7EC',
  expenseSoft: '#FBE7E7',
  shadow: 'rgba(60, 50, 20, 0.10)',
  gold: '#B08A2E',
  goldSoft: '#F3E9CF',
  onHeader: '#FFFFFF',
  headerCard: 'rgba(255,255,255,0.10)',
  headerCardAlt: 'rgba(255,255,255,0.07)',
  onHeaderMuted: 'rgba(255,255,255,0.85)',
};

const dark: Theme = {
  name: 'dark',
  bg: '#0A0D12',
  card: '#131820',
  cardAlt: '#1B222D',
  text: '#F0EAD8',
  muted: '#9A9483',
  border: '#252D3A',
  primary: '#D4AF37',
  primarySoft: '#2B2410',
  onPrimary: '#171204',
  gradient: ['#14100A', '#3A2F14'],
  income: '#3FCE7E',
  expense: '#F0716F',
  transfer: '#E3C55C',
  danger: '#F08A82',
  incomeSoft: '#12281B',
  expenseSoft: '#331A19',
  shadow: 'rgba(0, 0, 0, 0.5)',
  gold: '#D4AF37',
  goldSoft: '#2B2410',
  onHeader: '#F0EAD8',
  headerCard: 'rgba(212,175,55,0.10)',
  headerCardAlt: 'rgba(212,175,55,0.06)',
  onHeaderMuted: 'rgba(240,234,216,0.8)',
};

export const themes = { light, dark };

export function themeOf(name: 'light' | 'dark'): Theme {
  return name === 'dark' ? dark : light;
}
