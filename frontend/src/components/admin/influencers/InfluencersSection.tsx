"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LuExternalLink, LuPlus } from "react-icons/lu";
import { AdminTable, PersonCell, StatusBadge, Toolbar, formatDateTime, matches, td } from "@/components/admin/shared";
import { NumberSource } from "@/components/influencer/SocialAccounts";
import { Badge, Button, ChoiceChip, Select, buttonClasses } from "@/components/ui";
import type { ApiAdminInfluencer, ApiInfluencerStatus } from "@/lib/api";
import { ACCESS_LABELS, SOCIAL_PLATFORMS, STATUS_LABELS, audienceWord, formatCount, mainAccount, platformLabel } from "@/lib/influencers";
import { AddInfluencerModal } from "./AddInfluencerModal";

type StatusFilter = "all" | "referral" | ApiInfluencerStatus;

const statusOf = (i: ApiAdminInfluencer): ApiInfluencerStatus => i.status ?? "pending";

/** Removed influencers only show under their own filter. */
function inFilter(i: ApiAdminInfluencer, filter: StatusFilter): boolean {
  if (filter === "all") return statusOf(i) !== "removed";
  if (filter === "referral") return i.referralStatus === "requested" && statusOf(i) === "approved";
  return statusOf(i) === filter;
}

const FILTERS: [StatusFilter, string][] = [
  ["all", "All"],
  ["pending", STATUS_LABELS.pending],
  ["referral", "Asked for referral links"],
  ["approved", STATUS_LABELS.approved],
  ["rejected", STATUS_LABELS.rejected],
  ["suspended", STATUS_LABELS.suspended],
  ["removed", STATUS_LABELS.removed],
];

/** Every influencer: search, filter, add. Decisions and edits are on the influencer's own page. */
export function InfluencersSection({ influencers }: { influencers: ApiAdminInfluencer[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [platform, setPlatform] = useState("");
  const [adding, setAdding] = useState(false);

  const counts = useMemo(() => new Map(FILTERS.map(([value]) => [value, influencers.filter((i) => inFilter(i, value)).length])), [influencers]);
  const rows = influencers.filter(
    (i) =>
      inFilter(i, filter) &&
      (!platform || i.socialAccounts.some((a) => a.platform === platform)) &&
      matches(search, i.fullName, i.stageName, i.email, i.phone, i.city, i.targetNiche, ...i.socialAccounts.map((a) => a.handle)),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {FILTERS.map(([value, label]) => (
          <ChoiceChip key={value} selected={filter === value} onClick={() => setFilter(value)}>
            {label} ({counts.get(value)})
          </ChoiceChip>
        ))}
      </div>

      <Toolbar search={search} onSearch={setSearch} placeholder="Search name, username, email, city...">
        <div className="w-44">
          <Select aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            <option value="">All platforms</option>
            {SOCIAL_PLATFORMS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>
        <Button icon={LuPlus} size="lg" onClick={() => setAdding(true)}>
          Add influencer
        </Button>
      </Toolbar>

      <AdminTable
        columns={["Influencer", "Main account", "Referral links", "Clicks / signups", "Applied", "Status", ""]}
        isEmpty={rows.length === 0}
        empty={influencers.length ? "No influencers match." : "No influencer applications yet."}
        caption="Influencers"
      >
        {rows.map((i) => {
          const main = mainAccount(i.socialAccounts);
          const others = i.socialAccounts.length - 1;
          return (
            <tr key={i.id}>
              <td className={td}>
                <PersonCell name={i.fullName} src={i.avatarUrl}>
                  <Link href={`/admin/influencers/${i.id}`} className="font-semibold text-charcoal-900 hover:underline">
                    {i.fullName}
                  </Link>
                  {i.stageName ? <span className="text-charcoal-500"> ({i.stageName})</span> : null}
                  <p className="text-xs text-charcoal-500">{i.email}</p>
                </PersonCell>
              </td>
              <td className={`${td} text-xs`}>
                {main ? (
                  <div className="space-y-1">
                    <a href={main.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-semibold text-brand-red hover:underline">
                      {platformLabel(main.platform)} <LuExternalLink className="h-3.5 w-3.5" aria-hidden />
                      <span className="sr-only">Open profile</span>
                    </a>
                    <p className="tabular-nums text-charcoal-800">
                      {formatCount(main.followers)} {main.followers == null ? "" : audienceWord(main.platform)}
                    </p>
                    <NumberSource account={main} />
                    {others > 0 ? <p className="text-charcoal-500">and {others} more</p> : null}
                  </div>
                ) : (
                  "None"
                )}
              </td>
              <td className={td}>
                <Badge tone={i.referralStatus === "enabled" ? "success" : i.referralStatus === "requested" ? "warning" : "neutral"}>{ACCESS_LABELS[i.referralStatus]}</Badge>
              </td>
              <td className={`${td} tabular-nums`}>
                {formatCount(i.clicks)} / {formatCount(i.signups)}
              </td>
              <td className={`${td} text-xs text-charcoal-600`}>{formatDateTime(i.submittedAt)}</td>
              <td className={td}>
                <StatusBadge status={statusOf(i)} label={STATUS_LABELS[statusOf(i)]} />
              </td>
              <td className={td}>
                <Link href={`/admin/influencers/${i.id}`} className={buttonClasses({ variant: "secondary", size: "sm" })}>
                  {statusOf(i) === "pending" ? "Review" : "Open"}
                </Link>
              </td>
            </tr>
          );
        })}
      </AdminTable>

      {adding ? <AddInfluencerModal onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
