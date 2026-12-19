export const isRekhaDemoPaymentEnabled = () =>
  process.env.NODE_ENV === 'development' && process.env.REKHA_DEMO_PAYMENTS === 'true';
