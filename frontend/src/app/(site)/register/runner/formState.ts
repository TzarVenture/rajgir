import type { RaceCategoryView } from "@/lib/raceCategory";

/** The three steps. `hint` is the short line under the label in the stepper. */
export const STEPS = [
  { label: "Race", hint: "Pick a distance" },
  { label: "Your details", hint: "About you" },
  { label: "Review and pay", hint: "Confirm" },
] as const;

export const GENDERS = ["Male", "Female", "Other"] as const;
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const TSHIRT_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"] as const;
export const RELATIONS = ["Parent", "Spouse", "Sibling", "Relative", "Friend", "Coach", "Other"] as const;

export type Gender = (typeof GENDERS)[number];
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export type TShirtSize = (typeof TSHIRT_SIZES)[number];

export interface FormState {
  dateOfBirth: string;
  gender: Gender | "";
  bloodGroup: BloodGroup | "";
  tshirtSize: TShirtSize | "";
  bibName: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  medicalNotes: string;
  city: string;
  state: string;
  pincode: string;
  runningClub: string;
  /** Never pre-ticked: the runner has to agree on purpose. */
  waiverAgreed: boolean;
}

export function initialFormState(firstName: string): FormState {
  return {
    dateOfBirth: "",
    gender: "",
    bloodGroup: "",
    tshirtSize: "",
    bibName: firstName.toUpperCase().slice(0, 16),
    emergencyName: "",
    emergencyRelation: "Parent",
    emergencyPhone: "",
    medicalNotes: "",
    city: "",
    state: "",
    pincode: "",
    runningClub: "",
    waiverAgreed: false,
  };
}

/** A race category with its cut-off already formatted for display. */
export type CategoryRow = RaceCategoryView & { cutoff: string };

export type FieldErrors = Record<string, string>;

/** Props every step receives: the form, how to change it, and the current errors. */
export interface StepProps {
  form: FormState;
  setField: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  errors: FieldErrors;
}

/** Ties an input to its inline error text (id, aria-invalid, aria-describedby). */
export function a11y(errors: FieldErrors, name: string) {
  return {
    id: `rr-${name}`,
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": errors[name] ? `rr-${name}-message` : undefined,
  };
}
