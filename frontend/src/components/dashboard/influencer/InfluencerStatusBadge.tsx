import { Badge } from "@/components/ui";
import type { ApiInfluencerStatus } from "@/lib/api";
import { STATUS_LABELS } from "@/lib/influencers";

export function InfluencerStatusBadge({ status }: { status: ApiInfluencerStatus }) {
  return <Badge tone={status === "approved" ? "success" : status === "pending" ? "warning" : "error"}>{STATUS_LABELS[status]}</Badge>;
}
