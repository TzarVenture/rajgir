/**
 * TEST DATA: fills each race category's course map from the sample GPX files in prisma/seed-data/race-routes/.
 * The sample routes follow real roads around Rajgir (generated from OpenStreetMap) but are NOT the certified courses;
 * replace them in Admin → Events → Route map with the organisers' real GPX files.
 *
 *   npx ts-node --transpile-only scripts/seed-race-routes.ts            # categories without a route only
 *   npx ts-node --transpile-only scripts/seed-race-routes.ts --force    # overwrite existing routes too
 *   npx ts-node --transpile-only scripts/seed-race-routes.ts --dry-run  # show what would happen
 *
 * Needs the 20261229020000_race_category_routes migration applied.
 */
import { randomUUID } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  LatLng,
  ROUTE_POINT_TYPES,
  RoutePoint,
  RoutePointType,
  courseKind,
  fitRoute,
  metresAlong,
  pathLength,
  round6,
} from '../src/modules/admin/race-route.util';

const DIR = join(__dirname, '..', 'prisma', 'seed-data', 'race-routes');
const force = process.argv.includes('--force');
const dryRun = process.argv.includes('--dry-run');

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function parseGpx(xml: string) {
  const path: LatLng[] = [];
  for (const m of xml.matchAll(/<(?:trkpt|rtept)\s+([^>]*?)\/?>/g)) {
    const lat = Number(/lat="([^"]+)"/.exec(m[1])?.[1]);
    const lng = Number(/lon="([^"]+)"/.exec(m[1])?.[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) path.push([lat, lng]);
  }
  const wpts: Array<{ name: string; type: RoutePointType; lat: number; lng: number }> = [];
  for (const m of xml.matchAll(/<wpt\s+([^>]*)>([\s\S]*?)<\/wpt>/g)) {
    const lat = Number(/lat="([^"]+)"/.exec(m[1])?.[1]);
    const lng = Number(/lon="([^"]+)"/.exec(m[1])?.[1]);
    const name = decode(/<name>([\s\S]*?)<\/name>/.exec(m[2])?.[1]?.trim() ?? '');
    const rawType = (/<type>([\s\S]*?)<\/type>/.exec(m[2])?.[1] ?? 'INFO').trim().toUpperCase();
    const type = ((ROUTE_POINT_TYPES as readonly string[]).includes(rawType) ? rawType : 'INFO') as RoutePointType;
    if (Number.isFinite(lat) && Number.isFinite(lng) && name) wpts.push({ name: name.slice(0, 80), type, lat, lng });
  }
  return { path, wpts };
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.gpx'));
    const routes = files.map((file) => {
      const { path: raw, wpts } = parseGpx(readFileSync(join(DIR, file), 'utf8'));
      const path = fitRoute(raw);
      const points: RoutePoint[] = wpts
        .map((w) => ({ id: randomUUID(), ...w, lat: round6(w.lat), lng: round6(w.lng), km: Math.round(metresAlong(path, [w.lat, w.lng]).metres / 10) / 100 }))
        .sort((a, b) => a.km - b.km);
      return { file, path, points, metres: pathLength(path) };
    });

    const categories = await prisma.eventCategoryConfig.findMany({ select: { id: true, distance: true, title: true, routeUpdatedAt: true, routePath: true } });
    for (const c of categories) {
      const km = parseFloat(c.distance);
      // The sample route whose length is nearest this race's distance (within 8% of it, so a 35 km race never gets the 42 km sample).
      const match = routes
        .filter((r) => Number.isFinite(km) && Math.abs(r.metres / 1000 - km) <= Math.max(0.3, km * 0.08))
        .sort((a, b) => Math.abs(a.metres / 1000 - km) - Math.abs(b.metres / 1000 - km))[0];
      if (!match) {
        console.log(`- ${c.distance} (${c.title}): no sample route of a similar length, skipped`);
        continue;
      }
      if (c.routePath && !force) {
        console.log(`- ${c.distance} (${c.title}): already has a route, skipped (use --force to overwrite)`);
        continue;
      }
      const kind = courseKind(match.path);
      console.log(`${dryRun ? '[dry run] ' : ''}+ ${c.distance} (${c.title}) <- ${match.file}: ${(match.metres / 1000).toFixed(2)} km, ${kind}, ${match.path.length} vertices, ${match.points.length} points`);
      if (dryRun) continue;
      await prisma.eventCategoryConfig.update({
        where: { id: c.id },
        data: {
          routePath: match.path as unknown as Prisma.InputJsonValue,
          routeDistanceM: Math.round(match.metres),
          routeKind: kind,
          routePoints: match.points as unknown as Prisma.InputJsonValue,
          routeFileName: `${match.file} (test data)`,
          routeUpdatedAt: new Date(),
        },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
