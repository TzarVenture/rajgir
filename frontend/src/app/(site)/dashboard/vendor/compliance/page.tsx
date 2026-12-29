import { loadVendorPortal } from "@/lib/vendorPortal";
import { formatDate } from "@/lib/event";
import { isFoodVendor } from "@/lib/vendors";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { FssaiDocumentCard } from "@/components/dashboard/vendor/FssaiDocumentCard";
import { ComplianceNoteBanner } from "@/components/vendorOps/ComplianceNoteBanner";
import { VendorDocumentRequests } from "@/components/vendorOps/VendorDocumentRequests";
import { Badge, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";

export const metadata = {
  title: "Food-Safety Compliance | Rajgir Marathon 2027",
};

/** FSSAI number + certificate upload; the expo team verifies it from the admin console. */
export default async function VendorCompliancePage() {
  const [{ dashboard }, ctx] = await Promise.all([loadVendorPortal(), authContext()]);
  const interestsRes = ctx ? await api.partners.vendorInterests(ctx) : null;
  const docRequests = interestsRes?.success && interestsRes.data ? interestsRes.data.documentRequests : [];
  const p = dashboard.profile;
  const food = isFoodVendor(String(p.stallCategory ?? ""), String(p.stallSize ?? ""));
  const verifiedAt = p.complianceVerifiedAt ? String(p.complianceVerifiedAt) : null;

  return (
    <div className="space-y-6">
      <DashboardHeading
        eyebrow={<Badge tone={verifiedAt ? "success" : food ? "warning" : "neutral"}>{verifiedAt ? "Verified" : food ? "Action needed" : "Not required"}</Badge>}
        title="Food-Safety Compliance"
        subtitle="Food, drink and supplement sellers must hold a valid FSSAI registration or licence (FSS Act, 2006)."
      />

      {!food ? (
        <Notice tone="info" title="Not required for your category">
          You can still upload a certificate if you plan to sample or sell any food or drink at your stall.
        </Notice>
      ) : null}
      {p.complianceNote && !verifiedAt ? <ComplianceNoteBanner note={String(p.complianceNote)} /> : null}

      <SectionCard title="Status">
        <DetailList
          rows={[
            { label: "FSSAI Number", value: String(p.fssaiNumber || (food ? "Missing — add it in Business Profile" : "Not provided")) },
            { label: "Certificate", value: p.hasFssaiDocument ? `Uploaded ${p.fssaiDocUploadedAt ? formatDate(String(p.fssaiDocUploadedAt)) : ""}` : "Not uploaded" },
            { label: "Verification", value: verifiedAt ? `Verified on ${formatDate(verifiedAt)}` : "Waiting for the expo team" },
            ...(verifiedAt && p.complianceNote ? [{ label: "Note", value: String(p.complianceNote) }] : []),
          ]}
        />
      </SectionCard>

      <SectionCard title="FSSAI certificate" description="PDF, JPEG or PNG, up to 5 MB. Uploading a new file asks the expo team to verify again.">
        <FssaiDocumentCard hasDocument={Boolean(p.hasFssaiDocument)} />
      </SectionCard>

      {docRequests.length > 0 ? (
        <SectionCard title="Documents requested by the organisers" description="Upload any additional documents requested by the expo team (PDF, JPEG or PNG, up to 5 MB).">
          <VendorDocumentRequests requests={docRequests} />
        </SectionCard>
      ) : null}

      <SectionCard title="At the stall">
        <ul className="list-disc space-y-1 pl-5 text-sm text-charcoal-700">
          <li>Display your FSSAI number and the Food Safety Display Board where customers can see it.</li>
          <li>Buy ingredients only from FSSAI-licensed suppliers and keep the bills at the stall.</li>
          <li>Keep cooked food covered, use clean water, and wear gloves and head covers while serving.</li>
          <li>Trade only inside your stall and during expo hours.</li>
        </ul>
      </SectionCard>
    </div>
  );
}
