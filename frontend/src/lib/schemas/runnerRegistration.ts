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

export const runnerRegistrationSchema = z.object({
  // Category
  // Any category staff have created; the API checks it exists, is open, has places and the runner's age.
  distance: z.string().trim().min(1, "Please select a race category").max(32),
  raceTitle: z.string().min(1),
  baseFee: z.number().positive(),

  // Personal (name, email and mobile come from the signed-in account, not this form)
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Please enter a valid date of birth (YYYY-MM-DD)"),
  // The minimum age is per category (race_categories.min_age) and enforced by the API.
  ageOnRaceDay: z.number().int().min(0),
  gender: z.enum(["Male", "Female", "Other"], {
    errorMap: () => ({ message: "Select your gender" }),
  }),

  // Bib & Apparel
  bibName: z
    .string()
    .trim()
    .min(2, "Bib name must be at least 2 characters")
    .max(16, "Bib name cannot exceed 16 characters")
    .regex(/^[A-Za-z0-9 ]+$/, "Only letters, numbers, and spaces allowed on Bib"),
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
    .min(2, "Emergency contact name is required"),
  emergencyRelation: z
    .string()
    .trim()
    .min(2, "Emergency contact relation is required"),
  emergencyPhone: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, "Emergency contact phone must be 10 digits"),
  medicalNotes: z.string().max(500).optional(),

  // Address
  city: z.string().trim().min(2, "City is required"),
  state: z.string().trim().min(2, "State is required"),
  pincode: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, "Pincode must be 6 digits"),
  country: z.string().default("India"),
  runningClub: z.string().max(100).optional(),

  // Addons & Financials
  selectedAddons: z.array(z.string()).default([]),
  grossAmount: z.number().nonnegative(),
  discountAmount: z.number().nonnegative().default(0),
  netAmount: z.number().positive(),
  couponCode: z.string().optional(),

  // Expected finish time "H:MM" (timed categories; target pace band)
  estimatedFinishTime: z
    .string()
    .trim()
    .regex(/^\d{1,2}:[0-5]\d$/, "Use H:MM, for example 2:05")
    .optional(),

  // Waiver
  waiverAgreed: z.literal(true, {
    errorMap: () => ({ message: "You must accept the event waiver to register" }),
  }),
});

export type RunnerRegistrationInput = z.infer<typeof runnerRegistrationSchema>;

