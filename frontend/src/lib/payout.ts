/** Checks of the payment details form, shown under each field. The API checks the same rules again. */

export interface PayoutDraft {
  accountHolder: string;
  pan: string;
  upiId: string;
  accountNumber: string;
  confirmAccount: string;
  ifsc: string;
  bankName: string;
}

export type PayoutErrors = Partial<Record<keyof PayoutDraft, string>>;
export type PayoutPart = "payee" | "upi" | "bank";

export const compact = (value: string) => value.replace(/[\s-]/g, "").toUpperCase();

const UPI = /^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,63}$/;

export function upiProblem(value: string): string | undefined {
  const upi = value.trim().toLowerCase();
  if (!upi) return "Enter your UPI ID.";
  if (UPI.test(upi)) return undefined;
  return /@.+\./.test(upi) ? "This looks like an email address. A UPI ID looks like name@okbank." : "Enter a valid UPI ID, for example name@okbank.";
}

/** Problems in the parts being saved. `saved` says which hidden numbers may stay empty to be kept. */
export function payoutErrors(draft: PayoutDraft, parts: PayoutPart[], saved: { pan: boolean; accountNumber: boolean }): PayoutErrors {
  const errors: PayoutErrors = {};
  if (parts.includes("payee")) {
    if (draft.accountHolder.trim().length < 2) errors.accountHolder = "Enter the account holder name.";
    const pan = compact(draft.pan);
    if (!pan && !saved.pan) errors.pan = "Enter your PAN.";
    else if (pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) errors.pan = "Enter a valid PAN, for example ABCDE1234F.";
  }
  if (parts.includes("upi")) {
    const problem = upiProblem(draft.upiId);
    if (problem) errors.upiId = problem;
  }
  if (parts.includes("bank")) {
    const account = compact(draft.accountNumber);
    if (!account && !saved.accountNumber) errors.accountNumber = "Enter your account number.";
    else if (account && !/^\d{9,18}$/.test(account)) errors.accountNumber = "An account number has 9 to 18 digits.";
    if (account && !errors.accountNumber && compact(draft.confirmAccount) !== account) errors.confirmAccount = "The account numbers do not match.";
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(compact(draft.ifsc))) errors.ifsc = "Enter a valid IFSC, for example SBIN0001234.";
    if (!draft.bankName.trim()) errors.bankName = "Enter the bank name.";
  }
  return errors;
}
