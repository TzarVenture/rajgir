/**
 * Which chat API calls the browser may make through app/api/chat. Everything else is refused here, before
 * anything reaches the backend. Pure functions so they can be unit-tested.
 */
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const UUID_RE = new RegExp(`^${UUID}$`);

export type ChatMethod = "GET" | "POST" | "DELETE";

interface Rule {
  method: ChatMethod;
  path: RegExp;
  /** Query parameters forwarded to the backend (others are dropped). */
  query?: string[];
}

const RULES: Rule[] = [
  { method: "POST", path: /^ticket$/ },
  { method: "GET", path: /^channels$/ },
  { method: "GET", path: new RegExp(`^channels/${UUID}/messages$`), query: ["before"] },
  { method: "POST", path: /^read$/ },
  { method: "GET", path: /^unread$/ },
  { method: "POST", path: new RegExp(`^channels/${UUID}/clear$`) },
  { method: "POST", path: new RegExp(`^channels/${UUID}/report$`) },
  { method: "POST", path: /^direct$/ },
  { method: "GET", path: /^people$/, query: ["q"] },
  { method: "GET", path: /^blocks$/ },
  { method: "POST", path: /^blocks$/ },
  { method: "DELETE", path: new RegExp(`^blocks/${UUID}$`) },
  { method: "DELETE", path: new RegExp(`^messages/${UUID}$`) },
];

/** The backend endpoint for an allowed call, or null when the call is not allowed. */
export function resolveChatCall(method: string, segments: string[], search: URLSearchParams): { method: ChatMethod; endpoint: string } | null {
  const path = segments.join("/");
  const rule = RULES.find((r) => r.method === method && r.path.test(path));
  if (!rule) return null;
  const params = new URLSearchParams();
  for (const key of rule.query ?? []) {
    const value = search.get(key);
    if (value === null) continue;
    if (key === "before" && !UUID_RE.test(value)) return null;
    if (key === "q" && value.length > 60) return null;
    params.set(key, value);
  }
  const qs = params.toString();
  return { method: rule.method, endpoint: `chat/${path}${qs ? `?${qs}` : ""}` };
}

/** Browsers send Origin on cross-site POST/DELETE; refuse when it names a different host than the one asked. */
export function isSameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // same-origin GETs and non-browser clients; the session cookie is still required
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
