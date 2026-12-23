import { z } from "zod";

// Race categories are not defined here: they come from the race_categories table (admin console >
// Events) via lib/raceCategories.server.ts. Add-ons and their prices are below (the API prices them).

export const availableAddons = [
  {
    id: "hoodie",
    title: "Official Rajgir Marathon Finisher Hoodie",
    description: "Premium fleece hoodie with embroidered 2027 heritage crest.",
    price: 899,
  },
  {
    id: "transit_patna",
    title: "Patna Junction AC Shuttle (Round-Trip)",
    description: "Patna Jn. <-> Rajgir Race Village scheduled air-conditioned coach.",
    price: 350,
  },
  {
    id: "transit_gaya",
    title: "Gaya Airport/Jn. AC Shuttle (Round-Trip)",
    description: "Gaya <-> Rajgir Race Village scheduled air-conditioned coach.",
    price: 300,
  },
  {
    id: "pasta_party",
    title: "Carb-Load Pasta Dinner Buffet (Race Eve)",
    description: "Athlete nutritionist-approved pasta & carb buffet on race eve.",
    price: 450,
  },
] as const;

/** Race choices: which race, plus extras priced with it. Prices themselves are always computed by the API. */
export const raceChoiceSchema = z.object({
  // Any category staff have created; the API checks it exists, is open, has places and the runner's age.
  distance: z.string().trim().min(1, "Please select a race category").max(32),
  selectedAddons: z.array(z.string()).default([]),
  couponCode: z.string().trim().max(32).optional(),
  // Expected finish time "H:MM" (timed categories; target pace band)
  estimatedFinishTime: z
    .string()
    .trim()
    .regex(/^\d{1,2}:[0-5]\d$/, "Use H:MM, for example 2:05")
    .optional(),
});

export type RaceChoiceInput = z.infer<typeof raceChoiceSchema>;

/** The runner's own details (name, email and mobile come from the signed-in account, not this form). */
const runnerDetailsSchema = z.object({
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Please enter a valid date of birth (YYYY-MM-DD)"),
  // The minimum age is per category (race_categories.min_age) and enforced by the API.
  gender: z.enum(["Male", "Female", "Other"], {
    errorMap: () => ({ message: "Select your gender" }),
  }),

  // Bib & Apparel
  // Optional: the printed name defaults to the runner's first name (the API fills it in).
  bibName: z
    .string()
    .trim()
    .max(16, "Bib name cannot exceed 16 characters")
    .regex(/^[A-Za-z0-9 ]*$/, "Only letters, numbers, and spaces allowed on Bib")
    .optional(),
  bloodGroup: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], {
    errorMap: () => ({ message: "Select your blood group" }),
  }),
  tshirtSize: z.enum(["XS", "S", "M", "L", "XL", "XXL", "3XL"], {
    errorMap: () => ({ message: "Select your T-shirt size" }),
  }),

  // Emergency Contact
  emergencyName: z
    .string()
    .trim()
    .min(2, "Emergency contact name is required")
    .max(64, "Emergency contact name is too long (max 64 characters)"),
  emergencyRelation: z
    .string()
    .trim()
    .min(2, "Emergency contact relation is required")
    .max(32, "Relation is too long (max 32 characters)"),
  emergencyPhone: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, "Emergency contact phone must be 10 digits"),
  medicalNotes: z.string().max(500).optional(),

  // Address
  city: z.string().trim().min(2, "City is required").max(64, "City is too long (max 64 characters)"),
  state: z.string().trim().min(2, "State is required").max(64, "State is too long (max 64 characters)"),
  pincode: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, "Pincode must be 6 digits"),
  country: z.string().max(32).default("India"),
  runningClub: z.string().max(64, "Running club is too long (max 64 characters)").optional(),

  // Waiver
  waiverAgreed: z.literal(true, {
    errorMap: () => ({ message: "You must accept the event waiver to register" }),
  }),
});

/**
 * The runner registration form: the runner's details plus EITHER a race (with its extras) OR
 * raceLater = true ("I'll choose my race later" from the runner portal, nothing to pay yet).
 */
export const runnerRegistrationSchema = z.discriminatedUnion("raceLater", [
  runnerDetailsSchema.merge(raceChoiceSchema).extend({ raceLater: z.literal(false) }),
  runnerDetailsSchema.extend({ raceLater: z.literal(true) }),
]);

export type RunnerRegistrationInput = z.infer<typeof runnerRegistrationSchema>;
