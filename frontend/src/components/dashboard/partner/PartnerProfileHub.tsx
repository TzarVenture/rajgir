"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LuCheck, LuSave, LuUserRound } from "react-icons/lu";
import { updatePartnerProfileAction } from "@/app/actions/groupOps";
import type { ApiPartnerDashboard } from "@/lib/api";
import { AccountSecurityPanel } from "@/components/dashboard/AccountSecurityPanel";
import { Button, Checkbox, Field, Notice, Select, TextInput, Textarea } from "@/components/ui";
import { FSSAI_PATTERN, OTHER_VENDOR_CATEGORY, VENDOR_CATEGORY_OPTIONS, VENDOR_STALL_SIZE_OPTIONS, isFoodVendor } from "@/lib/vendors";

export function PartnerProfileHub({ initial }: { initial: ApiPartnerDashboard }) {
  const router = useRouter();
  const p = initial.profile;

  const [firstName, setFirstName] = useState(initial.identity.firstName);
  const [lastName, setLastName] = useState(initial.identity.lastName);
  const [phone, setPhone] = useState(initial.identity.phone ?? "");
  const [businessName, setBusinessName] = useState(String(p.brandName ?? p.businessName ?? ""));
  const [brandWebsite, setBrandWebsite] = useState(String(p.brandWebsite ?? ""));
  const [proposalDeliverables, setProposalDeliverables] = useState(String(p.proposalDeliverables ?? ""));
  const [fssaiNumber, setFssaiNumber] = useState(String(p.fssaiNumber ?? ""));
  const [electricPowerRequired, setElectricPowerRequired] = useState(Boolean(p.electricPowerRequired));
  const [stallCategory, setStallCategory] = useState(String(p.stallCategory ?? ""));
  const [categoryOther, setCategoryOther] = useState(String(p.categoryOther ?? ""));
  const [stallSize, setStallSize] = useState(String(p.stallSize ?? ""));
  // The stall was sold for this category and size: they are locked once a stall is allocated.
  const stallLocked = Boolean(p.stallNumber) || p.status === "stall_allocated";
  const food = isFoodVendor(stallCategory, stallSize);
  const [location, setLocation] = useState(String(p.location ?? ""));
  const [distanceFromStartLine, setDistanceFromStartLine] = useState(String(p.distanceFromStartLine ?? ""));
  const [inventoryCapacity, setInventoryCapacity] = useState(String(p.inventoryCapacity ?? ""));
  const [discountOffering, setDiscountOffering] = useState(String(p.discountOffering ?? ""));

  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaved(false);
    if (initial.role === "VENDOR") {
      const fssai = fssaiNumber.trim();
      if (fssai && !FSSAI_PATTERN.test(fssai)) return setError("An FSSAI number has exactly 14 digits.");
      if (food && !fssai) return setError("Food and drink vendors must keep a valid 14-digit FSSAI number on file.");
      if (stallCategory === OTHER_VENDOR_CATEGORY && !categoryOther.trim()) return setError('Tell us what you sell when you choose "Other".');
    }
    startTransition(async () => {
      const res = await updatePartnerProfileAction({
        firstName,
        lastName,
        phone: phone || undefined,
        businessName,
        brandWebsite: initial.role === "SPONSOR" ? brandWebsite : undefined,
        proposalDeliverables: initial.role === "SPONSOR" ? proposalDeliverables : undefined,
        fssaiNumber: initial.role === "VENDOR" ? fssaiNumber : undefined,
        electricPowerRequired: initial.role === "VENDOR" ? electricPowerRequired : undefined,
        stallCategory: initial.role === "VENDOR" && !stallLocked && stallCategory ? stallCategory : undefined,
        categoryOther: initial.role === "VENDOR" && stallCategory === OTHER_VENDOR_CATEGORY ? categoryOther : undefined,
        stallSize: initial.role === "VENDOR" && !stallLocked && stallSize ? stallSize : undefined,
        location: initial.role === "TOURISM_PARTNER" ? location : undefined,
        distanceFromStartLine: initial.role === "TOURISM_PARTNER" ? distanceFromStartLine : undefined,
        inventoryCapacity: initial.role === "TOURISM_PARTNER" ? inventoryCapacity : undefined,
        discountOffering: initial.role === "TOURISM_PARTNER" ? discountOffering : undefined,
      });
      if (!res.success) {
        setError(res.error ?? "Failed to update partner profile.");
        return;
      }
      setSaved(true);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <section className="rounded-card border border-charcoal-200 bg-white p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <LuUserRound className="h-5 w-5 text-brand-red" aria-hidden />
          <h3 className="text-lg font-extrabold text-charcoal-900">Partner &amp; Contact Profile</h3>
        </div>

        {error && <Notice tone="error" className="mb-4">{error}</Notice>}
        {saved && (
          <Notice tone="success" className="mb-4">
            <LuCheck className="mr-1 inline h-4 w-4" /> Profile updated successfully.
          </Notice>
        )}

        <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
          <Field htmlFor="pp-fn" label="Contact First Name" required>
            <TextInput id="pp-fn" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
          </Field>
          <Field htmlFor="pp-ln" label="Contact Last Name" required>
            <TextInput id="pp-ln" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
          </Field>
          <Field htmlFor="pp-ph" label="Contact Mobile">
            <TextInput
              id="pp-ph"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
            />
          </Field>
          <Field htmlFor="pp-biz" label={initial.role === "SPONSOR" ? "Brand Name" : "Business / Property Name"} required>
            <TextInput id="pp-biz" value={businessName} onChange={(e) => setBusinessName(e.target.value)} required />
          </Field>

          {initial.role === "SPONSOR" && (
            <>
              <Field htmlFor="pp-web" label="Brand Website">
                <TextInput id="pp-web" value={brandWebsite} onChange={(e) => setBrandWebsite(e.target.value)} />
              </Field>
              <Field
                htmlFor="pp-del"
                label={p.status === "approved" ? "Approved Proposal" : "Proposal: what you would like to deliver"}
                hint={p.status === "approved" ? "Locked after approval. Contact the partnerships desk to change the agreed deliverables." : "The organisers review this with your application."}
                className="sm:col-span-2"
              >
                <Textarea
                  id="pp-del"
                  rows={3}
                  value={proposalDeliverables}
                  onChange={(e) => setProposalDeliverables(e.target.value)}
                  readOnly={p.status === "approved"}
                  aria-readonly={p.status === "approved"}
                  maxLength={2000}
                />
              </Field>
            </>
          )}

          {initial.role === "VENDOR" && (
            <>
              <Field htmlFor="pp-cat" label="Stall Category" hint={stallLocked ? "Locked: your stall is allocated. Contact the expo desk to change it." : undefined}>
                <Select id="pp-cat" value={stallCategory} disabled={stallLocked} onChange={(e) => setStallCategory(e.target.value)}>
                  {!VENDOR_CATEGORY_OPTIONS.some(([v]) => v === stallCategory) && stallCategory ? <option value={stallCategory}>{stallCategory}</option> : null}
                  {VENDOR_CATEGORY_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field htmlFor="pp-size" label="Stall Size">
                <Select id="pp-size" value={stallSize} disabled={stallLocked} onChange={(e) => setStallSize(e.target.value)}>
                  {!VENDOR_STALL_SIZE_OPTIONS.some(([v]) => v === stallSize) && stallSize ? <option value={stallSize}>{stallSize}</option> : null}
                  {VENDOR_STALL_SIZE_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              {stallCategory === OTHER_VENDOR_CATEGORY ? (
                <Field htmlFor="pp-other" label="What you sell" required className="sm:col-span-2">
                  <TextInput id="pp-other" maxLength={64} value={categoryOther} onChange={(e) => setCategoryOther(e.target.value)} />
                </Field>
              ) : null}
              <Field htmlFor="pp-fssai" label={food ? "FSSAI Number (required)" : "FSSAI Number (if food)"} required={food} hint="14 digits. Changing it asks the expo team to re-verify you.">
                <TextInput
                  id="pp-fssai"
                  inputMode="numeric"
                  maxLength={14}
                  value={fssaiNumber}
                  onChange={(e) => setFssaiNumber(e.target.value.replace(/\D/g, "").slice(0, 14))}
                />
              </Field>
              <div className="sm:col-span-2">
                <Checkbox
                  id="pp-pow"
                  checked={electricPowerRequired}
                  onChange={(e) => setElectricPowerRequired(e.target.checked)}
                >
                  Electrical Power Connection Required at Expo Stall
                </Checkbox>
              </div>
            </>
          )}

          {initial.role === "TOURISM_PARTNER" && (
            <>
              <Field htmlFor="pp-loc" label="Location / Address">
                <TextInput id="pp-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
              </Field>
              <Field htmlFor="pp-dist" label="Distance from Start Line">
                <TextInput id="pp-dist" value={distanceFromStartLine} onChange={(e) => setDistanceFromStartLine(e.target.value)} />
              </Field>
              <Field htmlFor="pp-cap" label="Room / Fleet Capacity">
                <TextInput id="pp-cap" value={inventoryCapacity} onChange={(e) => setInventoryCapacity(e.target.value)} />
              </Field>
              <Field htmlFor="pp-disc" label="Runner Discount Offer">
                <TextInput id="pp-disc" value={discountOffering} onChange={(e) => setDiscountOffering(e.target.value)} />
              </Field>
            </>
          )}

          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="primary" icon={LuSave} disabled={pending}>
              {pending ? "Saving..." : "Save Profile"}
            </Button>
          </div>
        </form>
      </section>

      <AccountSecurityPanel email={initial.identity.email} />
    </div>
  );
}
