import { BadRequestException } from '@nestjs/common';
import { LatLng, isGoogleMapsUrl, isShortMapsLink, parseMapsCoordinates } from './race-day.rules';

/** One redirect hop: the status and Location header, without downloading the page. */
export type MapsFetch = (url: string) => Promise<{ status: number; location: string | null }>;

const MAX_REDIRECTS = 5;

export const defaultMapsFetch: MapsFetch = async (url) => {
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; race-location-resolver)' },
  });
  await res.body?.cancel().catch(() => undefined);
  return { status: res.status, location: res.headers.get('location') };
};

/**
 * Coordinates from what staff paste for a race location: a Google Maps link (full or short share link) or
 * plain "25.0321, 85.4199". Short links are followed only within Google hosts, at most 5 hops of 5 s each.
 * Throws a 400 with a plain-words reason when no location can be read.
 */
export async function resolveMapsLink(link: string, fetchHop: MapsFetch = defaultMapsFetch): Promise<LatLng & { resolvedFrom: 'text' | 'link' }> {
  const text = (link ?? '').trim();
  const direct = parseMapsCoordinates(text);
  if (direct) return { ...direct, resolvedFrom: 'text' };
  if (!isGoogleMapsUrl(text)) {
    throw new BadRequestException('Paste a Google Maps link (https://maps.app.goo.gl/… or https://www.google.com/maps/…) or coordinates such as "25.0321, 85.4199".');
  }
  if (!isShortMapsLink(text)) {
    throw new BadRequestException('That Google Maps link does not contain a location. In Google Maps, drop a pin on the start line, then Share → Copy link, and paste that.');
  }

  let url = text;
  for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
    let res: { status: number; location: string | null };
    try {
      res = await fetchHop(url);
    } catch {
      throw new BadRequestException('Google Maps could not be reached to read that link. Try again, or paste the coordinates (tap the pin in Google Maps to see them).');
    }
    if (res.status < 300 || res.status >= 400 || !res.location) break;
    const next = new URL(res.location, url).toString();
    if (!isGoogleMapsUrl(next)) break;
    const found = parseMapsCoordinates(next);
    if (found) return { ...found, resolvedFrom: 'link' };
    url = next;
  }
  throw new BadRequestException('That Google Maps link does not contain a location. In Google Maps, drop a pin on the start line, then Share → Copy link, and paste that.');
}
