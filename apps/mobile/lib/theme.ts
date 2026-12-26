export const colors = {
  black: '#000000',
  navy: '#0A1628',
  background: '#0A0A0A',
  surface: '#141414',
  surfaceRaised: '#1C1C1C',
  accent: '#B89D60',
  accentHover: '#9A8550',
  accentLight: '#C9B078',
  text: '#F5F5F5',
  textMuted: '#A3A3A3',
  // High enough contrast for small secondary copy on the app background.
  textSecondary: '#8A8A8A',
  border: '#2A2A2A',
  danger: '#EF4444',
  success: '#22C55E',
  white: '#FFFFFF',
};

/**
 * Native equivalent of the website's `.theme-market` storefront palette.
 */
export const marketColors = {
  ...colors,
  background: '#0A0A0A',
  surface: '#161616',
  surfaceRaised: '#222222',
  text: '#FAFAFA',
  textMuted: '#BDBDBD',
  textSecondary: '#B8B8B8',
  border: '#383838',
  accent: '#DBB570',
  accentLight: '#E8C784',
  accentHover: '#CDA45D',
  danger: '#FF8989',
  success: '#85D49D',
};

export const typography = {
  brand: {
    fontFamily: 'PlayfairDisplay_700Bold',
    letterSpacing: 3,
  },
  display: {
    fontFamily: 'PlayfairDisplay_700Bold',
  },
  displayRegular: {
    fontFamily: 'PlayfairDisplay_400Regular',
  },
  body: {
    fontFamily: 'Inter_400Regular',
  },
  bodyMedium: {
    fontFamily: 'Inter_500Medium',
  },
  bodySemi: {
    fontFamily: 'Inter_600SemiBold',
  },
  bodyBold: {
    fontFamily: 'Inter_700Bold',
  },
};
