import type { ApiConnectionSummary } from "@/lib/api";

export type ConnectTab = "discover" | "requests" | "connections" | "blocked";

/** The tab lives in ?tab= so notifications can link to it. */
export const CONNECT_TABS: Array<{ key: ConnectTab; label: string; count?: keyof ApiConnectionSummary }> = [
  { key: "discover", label: "Discover" },
  { key: "requests", label: "Requests", count: "requests" },
  { key: "connections", label: "Connections", count: "connections" },
  { key: "blocked", label: "Blocked" },
];

export const connectTab = (value: string | undefined): ConnectTab => CONNECT_TABS.find((t) => t.key === value)?.key ?? "discover";
