"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  LuArrowRight,
  LuCalendar,
  LuCircleCheck,
  LuClipboardList,
  LuHandHeart,
  LuMegaphone,
  LuMessageSquare,
  LuPhone,
  LuUser,
} from "react-icons/lu";
import { Button, Checkbox, ChoiceCard, ChoiceChip, Field, FormSection, Notice, Select, TextInput } from "@/components/ui";

interface VolunteerState {
  fullName: string;
  email: string;
  phone: string;
  tShirtSize: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  availability: string[];
  rolePreference: string;
  languagesSpoken: string;
  dietaryRestrictions: string;
  medicalCertification: boolean;
  waiverAgreed: boolean;
}

const AVAILABILITY_OPTIONS = [
  "Pre-Race Setup",
  "Race Day Morning",
  "Race Day Afternoon",
  "Post-Race Teardown",
];

const TSHIRT_OPTIONS = ["S", "M", "L", "XL", "XXL"];

const ROLE_PREFERENCES = [
  "Water Stations",
  "Course Marshals",
  "Baggage Drop",
  "Medal Distribution",
  "Information Desk",
];

export default function UnifiedRegistrationForm() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
    subId?: string;
  } | null>(null);

  // Volunteer State
  const [volunteer, setVolunteer] = useState<VolunteerState>({
    fullName: "",
    email: "",
    phone: "",
    tShirtSize: "M",
    emergencyContactName: "",
    emergencyContactPhone: "",
    availability: ["Race Day Morning"],
    rolePreference: "Water Stations",
    languagesSpoken: "",
    dietaryRestrictions: "",
    medicalCertification: false,
    waiverAgreed: false,
  });

  const handleAvailabilityToggle = (option: string) => {
    setVolunteer((prev) => {
      const exists = prev.availability.includes(option);
      if (exists) {
        return {
          ...prev,
          availability: prev.availability.filter((item) => item !== option),
        };
      } else {
        return { ...prev, availability: [...prev.availability, option] };
      }
    });
  };

  const handleVolunteerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (volunteer.availability.length === 0) {
      setFeedback({
        type: "error",
        message: "Please choose at least one availability slot.",
      });
      return;
    }

    if (!volunteer.waiverAgreed) {
      setFeedback({
        type: "error",
        message: "You must accept the liability waiver and terms to volunteer.",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          formType: "volunteer",
          formData: volunteer,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to submit volunteer form.");
      }

      setFeedback({
        type: "success",
        message:
          "Thank you! Your volunteer application has been submitted and stored in local records.",
        subId: data.data?.id,
      });

      // Reset form
      setVolunteer({
        fullName: "",
        email: "",
        phone: "",
        tShirtSize: "M",
        emergencyContactName: "",
        emergencyContactPhone: "",
        availability: ["Race Day Morning"],
        rolePreference: "Water Stations",
        languagesSpoken: "",
        dietaryRestrictions: "",
        medicalCertification: false,
        waiverAgreed: false,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err.message || "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full">
      {/* Path switch */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-label="Choose your participation path">
        <ChoiceCard selected onClick={() => setFeedback(null)}>
          <span className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-red-light text-brand-red">
              <LuHandHeart className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-base font-bold text-charcoal-900">Volunteer crew</span>
              <span className="mt-0.5 block text-sm text-charcoal-500">On-ground support across the race zones.</span>
            </span>
          </span>
        </ChoiceCard>
        <ChoiceCard selected={false} onClick={() => router.push("/register/influencer")}>
          <span className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-red-light text-brand-red">
              <LuMegaphone className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <span className="block text-base font-bold text-charcoal-900">Influencer and media</span>
              <span className="mt-0.5 block text-sm text-charcoal-500">Partner with us as a creator or ambassador.</span>
            </span>
          </span>
        </ChoiceCard>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <Notice
          tone={feedback.type === "success" ? "success" : "error"}
          title={feedback.type === "success" ? "Application stored successfully" : "Submission failed"}
          className="mb-6"
        >
          <p>{feedback.message}</p>
          {feedback.subId && (
            <p className="mt-1.5 font-mono text-xs">
              Reference ID: {feedback.subId} (Saved to server simulated storage)
            </p>
          )}
        </Notice>
      )}

        <form onSubmit={handleVolunteerSubmit} className="space-y-5">
          <p className="text-sm text-charcoal-600">
            Be the backbone of the historic Rajgir Marathon. Provide on-ground support across race zones.
          </p>

          <FormSection icon={LuUser} title="Personal details">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Full name" htmlFor="join-vol-name" required>
                <TextInput
                  id="join-vol-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={volunteer.fullName}
                  onChange={(e) => setVolunteer({ ...volunteer, fullName: e.target.value })}
                  placeholder="e.g. Rahul Sharma"
                />
              </Field>
              <Field label="Email address" htmlFor="join-vol-email" required>
                <TextInput
                  id="join-vol-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={volunteer.email}
                  onChange={(e) => setVolunteer({ ...volunteer, email: e.target.value })}
                  placeholder="e.g. rahul@example.com"
                />
              </Field>
              <Field label="Phone number" htmlFor="join-vol-phone" required>
                <TextInput
                  id="join-vol-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={volunteer.phone}
                  onChange={(e) => setVolunteer({ ...volunteer, phone: e.target.value })}
                  placeholder="10-digit mobile number"
                />
              </Field>
              <Field label="T-shirt size" htmlFor="join-vol-size" required>
                <Select
                  id="join-vol-size"
                  required
                  value={volunteer.tShirtSize}
                  onChange={(e) => setVolunteer({ ...volunteer, tShirtSize: e.target.value })}
                >
                  {TSHIRT_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      Size {size}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </FormSection>

          <FormSection icon={LuPhone} title="Emergency contact" description="Who we can call if something happens.">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Emergency contact name" htmlFor="join-vol-em-name" required>
                <TextInput
                  id="join-vol-em-name"
                  type="text"
                  required
                  value={volunteer.emergencyContactName}
                  onChange={(e) => setVolunteer({ ...volunteer, emergencyContactName: e.target.value })}
                  placeholder="Name of family member or guardian"
                />
              </Field>
              <Field label="Emergency contact phone" htmlFor="join-vol-em-phone" required>
                <TextInput
                  id="join-vol-em-phone"
                  type="tel"
                  required
                  value={volunteer.emergencyContactPhone}
                  onChange={(e) => setVolunteer({ ...volunteer, emergencyContactPhone: e.target.value })}
                  placeholder="Emergency contact phone number"
                />
              </Field>
            </div>
          </FormSection>

          <FormSection icon={LuCalendar} title="Availability" description="Select all slots you can commit to.">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Availability slots">
              {AVAILABILITY_OPTIONS.map((slot) => {
                const isChecked = volunteer.availability.includes(slot);
                return (
                  <ChoiceChip
                    key={slot}
                    selected={isChecked}
                    onClick={() => handleAvailabilityToggle(slot)}
                    className="justify-between"
                  >
                    <span>{slot}</span>
                    {isChecked ? <LuCircleCheck className="h-4 w-4" aria-label="Selected" /> : null}
                  </ChoiceChip>
                );
              })}
            </div>
          </FormSection>

          <FormSection icon={LuClipboardList} title="Preferred volunteer duty">
            <Field label="Duty" htmlFor="join-vol-role" required>
              <Select
                id="join-vol-role"
                required
                value={volunteer.rolePreference}
                onChange={(e) => setVolunteer({ ...volunteer, rolePreference: e.target.value })}
              >
                {ROLE_PREFERENCES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </Select>
            </Field>
          </FormSection>

          <FormSection icon={LuMessageSquare} title="Additional context">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Languages spoken" htmlFor="join-vol-lang">
                <TextInput
                  id="join-vol-lang"
                  type="text"
                  value={volunteer.languagesSpoken}
                  onChange={(e) => setVolunteer({ ...volunteer, languagesSpoken: e.target.value })}
                  placeholder="e.g. Hindi, English, Magahi, Bhojpuri"
                />
              </Field>
              <Field label="Dietary restrictions / allergies" htmlFor="join-vol-diet">
                <TextInput
                  id="join-vol-diet"
                  type="text"
                  value={volunteer.dietaryRestrictions}
                  onChange={(e) => setVolunteer({ ...volunteer, dietaryRestrictions: e.target.value })}
                  placeholder="e.g. Vegetarian, Jain, Peanut Allergy"
                />
              </Field>
            </div>

            <div className="space-y-3 border-t border-charcoal-200 pt-4">
              <Checkbox
                checked={volunteer.medicalCertification}
                onChange={(e) => setVolunteer({ ...volunteer, medicalCertification: e.target.checked })}
              >
                I hold a valid Medical / First Aid / CPR certification.
              </Checkbox>
              <Checkbox
                required
                checked={volunteer.waiverAgreed}
                onChange={(e) => setVolunteer({ ...volunteer, waiverAgreed: e.target.checked })}
              >
                I agree to the volunteer liability waiver and understand the terms and safety guidelines of the Rajgir
                Marathon. <span aria-hidden className="text-brand-red">*</span>
              </Checkbox>
            </div>
          </FormSection>

          <Button type="submit" size="xl" fullWidth loading={isSubmitting} iconRight={LuArrowRight}>
            {isSubmitting ? "Submitting application" : "Submit volunteer registration"}
          </Button>
        </form>
    </div>
  );
}
