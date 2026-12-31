/**
 * Prices are integers in the currency's smallest unit, so the number of decimals matters:
 * 3000 is LKR 30.00 but JPY 3,000. Only listed currencies are accepted; the rest are refused
 * instead of being shown at the wrong price.
 */
export const CURRENCIES = { LKR: 2, INR: 2, USD: 2, EUR: 2, GBP: 2, AUD: 2, AED: 2, SGD: 2, JPY: 0, KWD: 3 } as const;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as (keyof typeof CURRENCIES)[];
