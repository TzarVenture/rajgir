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

/** Only an https, same-site or local preview (blob:) address is used as a photo; anything else falls back to initials. */
export function usablePhotoUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  const value = src.trim();
  return /^https:\/\//i.test(value) || /^blob:/i.test(value) || value.startsWith("/") ? value : null;
}
