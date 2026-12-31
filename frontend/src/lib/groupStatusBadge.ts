/** Maps an organisation's account/profile status to a human badge label and tone. */
export function orgStatusBadge(
  accountStatus?: string | null,
  profileStatus?: unknown,
): { label: string; tone: "success" | "warning" | "error" | "neutral" } {
  const acct = String(accountStatus ?? "").toUpperCase();
  const prof = String(profileStatus ?? "").toLowerCase();

  if (acct === "SUSPENDED" || prof === "rejected") {
    return { label: acct === "SUSPENDED" ? "Suspended" : "Rejected", tone: "error" };
  }
  if (acct === "PENDING_APPROVAL" || prof === "pending") {
    return { label: "Pending approval", tone: "warning" };
  }
  return { label: "Active", tone: "success" };
}
