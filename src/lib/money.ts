// Amounts are in Indian rupees for now; change CURRENCY and LOCALE here to switch.
const CURRENCY = 'INR';
const LOCALE = 'en-IN';

const full = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, maximumFractionDigits: 0 });

/** ₹1,250 or ₹1,250.50 */
export function money(amount: number): string {
  return Number.isInteger(amount) ? whole.format(amount) : full.format(amount);
}

/** Short form for chart axes: ₹0, ₹500, ₹2K, ₹1.5L */
export function moneyShort(amount: number): string {
  if (amount >= 100000) return `₹${trim(amount / 100000)}L`;
  if (amount >= 1000) return `₹${trim(amount / 1000)}K`;
  return `₹${Math.round(amount)}`;
}

const trim = (n: number) => (Math.round(n * 10) / 10).toString();

/** Reads what someone typed ("1,250", "₹ 99.5") as a number, or null. */
export function parseMoney(text: string): number | null {
  const n = Number(text.replace(/[^\d.]/g, ''));
  return text.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export const CURRENCY_SYMBOL = '₹';
