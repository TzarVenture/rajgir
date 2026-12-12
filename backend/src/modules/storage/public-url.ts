/**
 * Public address of a file in the public R2 bucket. Files are stored by key; the host comes from one setting
 * (R2_PUBLIC_BASE_URL, e.g. https://cdn.rajgir.org) so moving to another domain later needs no data change.
 * Returns null when there is no file or the setting is missing, so callers fall back to "no photo".
 */
export function publicFileUrl(key: string | null | undefined): string | null {
  const base = (process.env.R2_PUBLIC_BASE_URL ?? '').trim().replace(/\/+$/, '');
  return key && base ? `${base}/${key}` : null;
}
