"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { postRegistrationPath } from "@/lib/auth/paths";
import { LuArrowRight, LuStore } from "react-icons/lu";
import { AppUser } from "@/lib/auth/session";
import { submitVendorRegistration } from "@/app/actions/registerGroup";
import { AccountSummary, Button, Checkbox, Field, FormSection, Notice, Select, TextInput } from "@/components/ui";
import { FSSAI_PATTERN, OTHER_VENDOR_CATEGORY, VENDOR_CATEGORY_OPTIONS, VENDOR_STALL_SIZE_OPTIONS, isFoodVendor } from "@/lib/vendors";

interface VendorRegisterFormProps {
  user: AppUser;
}

export default function VendorRegisterForm({ user }: VendorRegisterFormProps) {
  const router = useRouter();
  const [formData, setFormData] = useState({
    businessName: "",
    stallCategory: "Running Apparel & Shoes",
    categoryOther: "",
    stallSize: "Standard Expo Stall (3x3m)",
    fssaiNumber: "",
    electricPowerRequired: true,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const food = isFoodVendor(formData.stallCategory, formData.stallSize);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!formData.businessName.trim()) {
      setError("Please provide your business or trade name.");
      return;
    }
    if (formData.stallCategory === OTHER_VENDOR_CATEGORY && !formData.categoryOther.trim()) {
      setError('Tell us what you will sell when you choose "Other".');
      return;
    }
    const fssai = formData.fssaiNumber.trim();
    if (food && !fssai) {
      setError("Food and drink vendors must give their 14-digit FSSAI registration or licence number.");
      return;
    }
    if (fssai && !FSSAI_PATTERN.test(fssai)) {
      setError("An FSSAI number has exactly 14 digits.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitVendorRegistration({
        businessName: formData.businessName.trim(),
        stallCategory: formData.stallCategory,
        categoryOther: formData.stallCategory === OTHER_VENDOR_CATEGORY ? formData.categoryOther.trim() : undefined,
        stallSize: formData.stallSize.trim(),
        fssaiNumber: formData.fssaiNumber.trim() || undefined,
        electricPowerRequired: formData.electricPowerRequired,
      });

      if (!res.success) {
        throw new Error(res.error || "Failed to submit vendor application.");
      }

      router.replace(postRegistrationPath("VENDOR", res.signedIn ?? true, user.email));
    } catch (err: unknown) {
      setError((err instanceof Error && err.message) || "An unexpected error occurred during submission.");
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error ? <Notice tone="error">{error}</Notice> : null}

      <AccountSummary name={user.name} email={user.email} phone={user.phone} title="Vendor proprietor" />

      <FormSection icon={LuStore} title="Expo stall preferences" description="Tell us what you sell and the space you need.">
        <Field label="Business / store / brand name" htmlFor="vendor-business" required>
          <TextInput
            id="vendor-business"
            required
            value={formData.businessName}
            onChange={(e) => setFormData({ ...formData, businessName: e.target.value })}
            placeholder="e.g. Magadh Sports Wear & Nutrition"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Stall / merchandise category" htmlFor="vendor-category" required>
            <Select
              id="vendor-category"
              value={formData.stallCategory}
              onChange={(e) => setFormData({ ...formData, stallCategory: e.target.value })}
            >
              {VENDOR_CATEGORY_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Stall footprint size" htmlFor="vendor-size" required>
            <Select
              id="vendor-size"
              value={formData.stallSize}
              onChange={(e) => setFormData({ ...formData, stallSize: e.target.value })}
            >
              {VENDOR_STALL_SIZE_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {formData.stallCategory === OTHER_VENDOR_CATEGORY ? (
          <Field label="What will you sell or show?" htmlFor="vendor-other" required>
            <TextInput
              id="vendor-other"
              required
              maxLength={64}
              value={formData.categoryOther}
              onChange={(e) => setFormData({ ...formData, categoryOther: e.target.value })}
              placeholder="e.g. Yoga mats & accessories"
            />
          </Field>
        ) : null}

        <Field
          label="FSSAI registration / food licence no."
          htmlFor="vendor-fssai"
          required={food}
          hint={
            food
              ? "Required: you will sell food or drink. 14 digits, shown on your FSSAI certificate. You can upload the certificate after approval."
              : "Only needed if you serve food, drinks or supplements."
          }
        >
          <TextInput
            id="vendor-fssai"
            inputMode="numeric"
            maxLength={14}
            required={food}
            value={formData.fssaiNumber}
            onChange={(e) => setFormData({ ...formData, fssaiNumber: e.target.value.replace(/\D/g, "").slice(0, 14) })}
            placeholder="e.g. 10014022002727"
          />
        </Field>

        <div className="rounded-card bg-surface-soft p-4">
          <Checkbox
            checked={formData.electricPowerRequired}
            onChange={(e) => setFormData({ ...formData, electricPowerRequired: e.target.checked })}
          >
            Dedicated 15A electrical power connection required at stall
          </Checkbox>
        </div>
      </FormSection>

      <Button type="submit" size="xl" fullWidth loading={isSubmitting} iconRight={LuArrowRight}>
        {isSubmitting ? "Submitting application" : "Apply for expo stall"}
      </Button>
    </form>
  );
}
