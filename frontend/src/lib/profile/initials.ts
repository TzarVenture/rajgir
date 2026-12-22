/** Up to two capital letters from a name ("Sam Runner" -> "SR"); "U" when there is no usable name. */
export function initialsOf(name: string | null | undefined, max = 2): string {
  const letters = (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, max)
    .map((part) => Array.from(part)[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "U";
}

/** True when there is a real name to take initials from (otherwise the avatar shows a plain person shape). */
export function hasName(name: string | null | undefined): boolean {
  return (name ?? "").trim().length > 0;
}

/**
 * Only an https, same-site or local preview (blob:) address is used as a photo; anything else falls back to initials.
 * Outside production a local address (http://localhost) is also accepted, so a local photo store is not silently ignored.
 */
export function usablePhotoUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  const value = src.trim();
  if (/^https:\/\//i.test(value) || /^blob:/i.test(value) || value.startsWith("/")) return value;
  if (process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(value)) return value;
  return null;
}

/**
 * Soft background and text colours for a placeholder, picked from the person's name (every screen has it), so the
 * same person gets the same colour everywhere. Case and spacing do not matter.
 */
const SOFT_TONES: ReadonlyArray<readonly [string, string]> = [
  ["#E8F0FE", "#1A56DB"],
  ["#ECFDF3", "#05603A"],
  ["#FFF4E5", "#B54708"],
  ["#F4EBFF", "#6941C6"],
  ["#FDECEC", "#B4141A"],
  ["#E6F7F7", "#0E7070"],
];

export function softToneFor(name: string | null | undefined): { background: string; color: string } {
  let hash = 0;
  const text = (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  const [background, color] = SOFT_TONES[hash % SOFT_TONES.length];
  return { background, color };
}
