/** Bank details and payments of influencers. Pure rules, no database. */

export const PAYMENT_METHODS = ['UPI', 'BANK'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Rupees in one payment. */
export const MAX_PAYMENT = 10_000_000;

/** The part after @ is a bank handle without a dot, so an email address is refused. */
const UPI = /^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,63}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT = /^\d{9,18}$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;

export interface PayoutDetails {
  accountHolder: string;
  upiId: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  bankName: string | null;
  pan: string;
}

/** Left out = keep what is saved (the form never gets the full numbers back). Empty = clear it. */
export type PayoutInput = Partial<Record<keyof PayoutDetails, string>>;

export type PayoutResult = { ok: true; details: PayoutDetails } | { ok: false; error: string };

const text = (value: string | null | undefined) => value?.trim().replace(/\s+/g, ' ') || null;
const compact = (value: string | null | undefined) => value?.replace(/[\s-]/g, '').toUpperCase() || null;

/** The saved details with the changes applied, or what is wrong with them. */
export function mergePayoutDetails(input: PayoutInput, saved: PayoutDetails | null): PayoutResult {
  const pick = (key: keyof PayoutDetails) => (input[key] === undefined ? saved?.[key] : input[key]);
  const accountHolder = text(pick('accountHolder'));
  const upiId = pick('upiId')?.trim().toLowerCase() || null;
  const accountNumber = compact(pick('accountNumber'));
  const ifsc = compact(pick('ifsc'));
  const bankName = text(pick('bankName'));
  const pan = compact(pick('pan'));
  const fail = (error: string): PayoutResult => ({ ok: false, error });

  if (!accountHolder || accountHolder.length < 2) return fail('Enter the account holder name.');
  // Checked only when it is sent, so a wrong UPI ID saved earlier never blocks a change to the bank account.
  if (input.upiId !== undefined && upiId && !UPI.test(upiId)) return fail('Enter a valid UPI ID, for example name@okbank.');
  const bank = [accountNumber, ifsc, bankName];
  const hasBank = bank.some(Boolean);
  if (!upiId && !hasBank) return fail('Enter a UPI ID or your bank account.');
  if (hasBank) {
    if (!bank.every(Boolean)) return fail('For a bank account, enter the account number, IFSC and bank name.');
    if (!ACCOUNT.test(accountNumber!)) return fail('Enter a valid account number (9 to 18 digits).');
    if (!IFSC.test(ifsc!)) return fail('Enter a valid IFSC, for example SBIN0001234.');
  }
  if (!pan) return fail('Enter your PAN.');
  if (!PAN.test(pan)) return fail('Enter a valid PAN, for example ABCDE1234F.');
  return { ok: true, details: { accountHolder, upiId, accountNumber, ifsc, bankName, pan } };
}

/** Only the last 4 characters stay readable. */
export function maskTail(value: string): string;
export function maskTail(value: string | null): string | null;
export function maskTail(value: string | null): string | null {
  return value && `${'•'.repeat(Math.max(0, value.length - 4))}${value.slice(-4)}`;
}

/** Today in India as YYYY-MM-DD. */
export const todayInIndia = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** The day as a date for the database, or null when it does not exist or is in the future. */
export function paidOnDate(day: string, now = new Date()): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2020-01-01' || day > todayInIndia(now)) return null;
  const date = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? date : null;
}
