"use client";

import { useState } from "react";
import { LuCheck, LuDownload, LuPencil, LuRotateCcw, LuTrash2, LuX } from "react-icons/lu";
import {
  adminAddInfluencerAccountAction,
  adminCreateReferralLinkAction,
  adminDeleteInfluencerAccountAction,
  adminDeleteInfluencerAction,
  adminDeleteReferralLinkAction,
  adminRefreshInfluencerAccountAction,
  adminReviewInfluencerAction,
  adminSetReferralAccessAction,
  adminUpdateInfluencerAccountAction,
  adminUpdateInfluencerAction,
  adminUpdateReferralLinkAction,
} from "@/app/actions/adminOps";
import { AdminTable, FormActions, Panel, PersonCell, StatusBadge, formatDateTime, td, useAdminAction } from "@/components/admin/shared";
import { DetailList } from "@/components/dashboard/DashboardParts";
import { AboutFields, OfferField } from "@/components/influencer/ProfileFields";
import { ReferralDays, ReferralLinks, ReferralTotals, type ShareableLink } from "@/components/influencer/ReferralLinks";
import { SocialAccounts } from "@/components/influencer/SocialAccounts";
import { Badge, Button, Field, Modal, Notice, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminInfluencerDetail, ApiReferralSignup } from "@/lib/api";
import { roleLabel } from "@/lib/auth/roles";
import { ACCESS_LABELS, STATUS_LABELS, parseCount, profileInput } from "@/lib/influencers";
import { downloadCsv, toCsv } from "@/lib/volunteerAttendance";
import { Payments } from "./InfluencerPayments";
import { ReasonModal } from "./ReasonModal";

type Influencer = ApiAdminInfluencerDetail;

/** One influencer: decide, edit, check social accounts, referral access and results. */
export function InfluencerDetail({ influencer, links, signups }: { influencer: Influencer; links: ShareableLink[]; signups: ApiReferralSignup[] | null }) {
  const { id, status, referralStatus } = influencer;
  const blocked =
    status !== "approved"
      ? "The influencer is not approved. Clicks and signups are not counted."
      : referralStatus !== "enabled"
        ? "Referral access is off. Press Switch on under Referral access to start counting clicks and signups."
        : undefined;
  return (
    <div className="space-y-6">
      <Decision influencer={influencer} />
      <Profile influencer={influencer} />

      <Panel title="Social accounts">
        <div className="p-5">
          <SocialAccounts
            staff
            accounts={influencer.socialAccounts}
            youtubeAuto={influencer.youtubeAuto}
            actions={{
              add: (input) => adminAddInfluencerAccountAction(id, input),
              update: (accountId, input) => adminUpdateInfluencerAccountAction(id, accountId, input),
              remove: (accountId) => adminDeleteInfluencerAccountAction(id, accountId),
              refresh: (accountId) => adminRefreshInfluencerAccountAction(id, accountId),
            }}
          />
        </div>
      </Panel>

      <Notes influencer={influencer} />
      <ReferralAccess influencer={influencer} />

      <Panel title="Referral links and results">
        <div className="space-y-5 p-5">
          <ReferralTotals totals={influencer.referrals.totals} />
          <ReferralLinks
            links={links}
            maxLinks={influencer.maxReferralLinks}
            blocked={blocked}
            actions={{ create: (input) => adminCreateReferralLinkAction(id, input), update: adminUpdateReferralLinkAction, remove: adminDeleteReferralLinkAction }}
          />
          <h3 className="text-sm font-bold text-charcoal-900">By date, last 30 days</h3>
          <ReferralDays daily={influencer.referrals.daily} />
        </div>
      </Panel>

      <Payments influencer={influencer} />

      <Signups name={influencer.fullName} signups={signups} />
    </div>
  );
}

function Decision({ influencer }: { influencer: Influencer }) {
  const { run, confirmRun, pending } = useAdminAction();
  const [asking, setAsking] = useState<"reject" | "suspend" | null>(null);
  const { id, fullName } = influencer;
  const status = influencer.status ?? "pending";

  return (
    <Panel title="Status" action={<StatusBadge status={status} label={STATUS_LABELS[status]} />}>
      <div className="space-y-4 p-5">
        {influencer.statusReason ? <p className="text-sm text-charcoal-700">Reason given: {influencer.statusReason}</p> : null}
        <p className="text-sm text-charcoal-600">
          Applied {formatDateTime(influencer.submittedAt)}
          {influencer.reviewedAt ? `. Last decision ${formatDateTime(influencer.reviewedAt)}` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          {["pending", "rejected", "suspended"].includes(status) ? (
            <Button size="md" icon={LuCheck} disabled={pending} onClick={() => run(() => adminReviewInfluencerAction(id, "approve"), `${fullName} ${status === "suspended" ? "reinstated" : "approved"}.`)}>
              {status === "suspended" ? "Reinstate" : "Approve"}
            </Button>
          ) : null}
          {status === "pending" ? (
            <Button size="md" variant="secondary" icon={LuX} disabled={pending} onClick={() => setAsking("reject")}>
              Reject
            </Button>
          ) : null}
          {status === "approved" ? (
            <Button size="md" variant="secondary" icon={LuX} disabled={pending} onClick={() => setAsking("suspend")}>
              Suspend
            </Button>
          ) : null}
          {status === "removed" ? (
            <Button size="md" icon={LuRotateCcw} disabled={pending} onClick={() => run(() => adminReviewInfluencerAction(id, "restore"), `${fullName} is back and waiting for review.`)}>
              Restore
            </Button>
          ) : (
            <Button
              size="md"
              variant="secondary"
              icon={LuTrash2}
              disabled={pending}
              onClick={() =>
                confirmRun(
                  `Remove ${fullName}? Posting and referral links stop. Links, clicks and signups are kept, and you can restore the influencer later.`,
                  () => adminDeleteInfluencerAction(id),
                  `${fullName} removed.`,
                )
              }
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      {asking ? (
        <ReasonModal
          title={`${asking === "reject" ? "Reject" : "Suspend"} ${fullName}`}
          submitLabel={asking === "reject" ? "Reject" : "Suspend"}
          onClose={() => setAsking(null)}
          onSubmit={(reason) => {
            setAsking(null);
            run(() => adminReviewInfluencerAction(id, asking, reason), `${fullName} ${asking === "reject" ? "rejected" : "suspended"}.`);
          }}
        />
      ) : null}
    </Panel>
  );
}

function Profile({ influencer }: { influencer: Influencer }) {
  const { run, pending } = useAdminAction();
  const [draft, setDraft] = useState<ReturnType<typeof profileInput> | null>(null);
  const [error, setError] = useState("");
  const i = influencer;

  return (
    <Panel
      title="Profile"
      action={
        <Button size="sm" variant="secondary" icon={LuPencil} disabled={pending} onClick={() => { setError(""); setDraft(profileInput(i)); }}>
          Edit
        </Button>
      }
    >
      <div className="p-5">
        <DetailList
          rows={[
            { label: "Creator name", value: i.stageName || "Not given" },
            { label: "Email", value: i.email },
            { label: "Mobile", value: i.phone || "Not given" },
            { label: "City", value: [i.city, i.country].filter(Boolean).join(", ") || "Not given" },
            { label: "Languages", value: i.languages || "Not given" },
            { label: "Content topic", value: i.targetNiche || "Not given" },
            { label: "Bio", value: i.bio || "Not given" },
            { label: "Offer", value: i.collaborationDeliverables || "Not given" },
          ]}
        />
        <p className="mt-2 text-xs text-charcoal-500">Name, email, mobile and password are changed under Users.</p>
      </div>
      <Modal open={Boolean(draft)} onClose={() => setDraft(null)} title="Edit profile" size="lg">
        {draft ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const res = await adminUpdateInfluencerAction(i.id, draft);
                if (!res.success) setError(res.error ?? "Could not save the influencer.");
                return res;
              }, "Profile saved.", () => setDraft(null));
            }}
          >
            <AboutFields id="edit" value={draft} onChange={setDraft} />
            <OfferField id="edit" value={draft} onChange={setDraft} />
            {error ? <Notice tone="error">{error}</Notice> : null}
            <FormActions onCancel={() => setDraft(null)} pending={pending} />
          </form>
        ) : null}
      </Modal>
    </Panel>
  );
}

function Notes({ influencer }: { influencer: Influencer }) {
  const { run, pending } = useAdminAction();
  const [notes, setNotes] = useState(influencer.adminNotes ?? "");
  return (
    <Panel title="Private notes">
      <form
        className="space-y-3 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => adminUpdateInfluencerAction(influencer.id, { adminNotes: notes }), "Notes saved.");
        }}
      >
        <Field label="Notes" htmlFor="admin-notes" hint="Only staff see these.">
          <Textarea id="admin-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Button type="submit" size="md" variant="secondary" disabled={pending || notes === (influencer.adminNotes ?? "")}>
          Save notes
        </Button>
      </form>
    </Panel>
  );
}

function ReferralAccess({ influencer }: { influencer: Influencer }) {
  const { run, pending, showError } = useAdminAction();
  const [max, setMax] = useState(String(influencer.maxReferralLinks));
  const { id, referralStatus } = influencer;
  const on = referralStatus === "enabled";

  return (
    <Panel title="Referral access" action={<Badge tone={on ? "success" : referralStatus === "requested" ? "warning" : "neutral"}>{ACCESS_LABELS[referralStatus]}</Badge>}>
      <div className="space-y-4 p-5">
        {referralStatus === "requested" ? (
          <Notice tone="info" title="This influencer asked for referral links">
            {influencer.referralNote || "They left no message."}
          </Notice>
        ) : null}
        {influencer.status !== "approved" ? <p className="text-sm text-charcoal-600">Links work only while the influencer is approved.</p> : null}
        <div className="flex flex-wrap items-end gap-3">
          <Button
            size="md"
            variant={on ? "secondary" : "primary"}
            disabled={pending || (!on && influencer.status !== "approved")}
            onClick={() => run(() => adminSetReferralAccessAction(id, { enabled: !on }), on ? "Referral links switched off." : "Referral links switched on.")}
          >
            {on ? "Switch off" : "Switch on"}
          </Button>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const maxLinks = parseCount(max);
              if (!maxLinks || maxLinks > 100) return showError("Enter a number of links from 1 to 100.");
              run(() => adminSetReferralAccessAction(id, { maxLinks }), "Limit saved.");
            }}
          >
            <Field label="Links on at the same time" htmlFor="max-links">
              <TextInput id="max-links" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
            </Field>
            <Button type="submit" size="md" variant="secondary" disabled={pending || max === String(influencer.maxReferralLinks)}>
              Save limit
            </Button>
          </form>
        </div>
      </div>
    </Panel>
  );
}

function Signups({ name, signups }: { name: string; signups: ApiReferralSignup[] | null }) {
  if (!signups) return <Notice tone="error">Could not load the people who signed up. Refresh the page to try again.</Notice>;
  const shown = signups.slice(0, 200);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-charcoal-900">People who signed up ({signups.length.toLocaleString("en-IN")})</h2>
        {signups.length ? (
          <Button
            size="sm"
            variant="secondary"
            icon={LuDownload}
            onClick={() =>
              downloadCsv(
                `signups-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
                toCsv(["Name", "Email", "Account type", "Link", "Code", "Paid registrations", "Signed up"], signups.map((s) => [s.name, s.email, roleLabel(s.role), s.label, s.code, s.paid, s.createdAt])),
              )
            }
          >
            Download CSV
          </Button>
        ) : null}
      </div>
      <AdminTable columns={["Person", "Account type", "Link", "Paid", "Signed up"]} isEmpty={!signups.length} empty="Nobody has signed up through these links yet." caption="Signups">
        {shown.map((s) => (
          <tr key={s.userId}>
            <td className={td}>
              <PersonCell name={s.name}>
                <p className="font-semibold text-charcoal-900">{s.name}</p>
                <p className="text-xs text-charcoal-500">{s.email}</p>
              </PersonCell>
            </td>
            <td className={td}>{roleLabel(s.role)}</td>
            <td className={td}>
              {s.label} <span className="font-mono text-xs text-charcoal-500">{s.code}</span>
            </td>
            <td className={`${td} tabular-nums`}>{s.paid}</td>
            <td className={`${td} text-xs text-charcoal-600`}>{formatDateTime(s.createdAt)}</td>
          </tr>
        ))}
      </AdminTable>
      {signups.length > shown.length ? <p className="text-xs text-charcoal-500">Showing the newest {shown.length}. The CSV has all of them.</p> : null}
    </section>
  );
}
