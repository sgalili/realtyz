/** The complete broker sidebar order, including fixed shell actions. */
export const BROKER_MENU_ORDER = [
  '/',
  '/properties',
  '/clients/sellers',
  '/clients/buyers',
  '/clients/landlords',
  '/clients/renters',
  '/my-ads',
  '/command-center',
  '/signatures',
  '/inbox',
  '/campaigns',
  '/referral',
  'accessibility',
] as const;

/** Routed entries rendered between the fixed homepage and accessibility rows. */
export const BROKER_NAV_PATHS = BROKER_MENU_ORDER.filter(
  (path) => path !== '/' && path !== 'accessibility',
);
