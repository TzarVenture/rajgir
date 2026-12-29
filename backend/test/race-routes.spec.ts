import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { join } from 'path';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '../src/prisma/prisma.service';
import type { AdminService } from '../src/modules/admin/admin.service';
import { RaceRoutesService } from '../src/modules/admin/race-routes.service';
import { LatLng, courseKind, fitRoute, googleMapsUrl, metresAlong, pathLength, simplify } from '../src/modules/admin/race-route.util';

/** Race course maps: geometry helpers on the sample GPX files, and the save / version / public-list rules. */

const GPX_DIR = join(__dirname, '..', '..', 'prisma', 'seed-data', 'race-routes');
const gpxDir = (() => {
  for (const d of [GPX_DIR, join(process.cwd(), 'prisma', 'seed-data', 'race-routes')]) {
    try {
      readFileSync(join(d, 'marathon-42k.gpx'));
      return d;
    } catch {
      /* try the next */
    }
  }
  throw new Error('sample GPX files not found');
})();
function track(file: string): LatLng[] {
  const xml = readFileSync(join(gpxDir, file), 'utf8');
  return [...xml.matchAll(/<trkpt lat="([^"]+)" lon="([^"]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe('race route geometry', () => {
  it('measures the sample marathon at its official distance and sees an out-and-back', () => {
    const p = fitRoute(track('marathon-42k.gpx'));
    assert.ok(Math.abs(pathLength(p) - 42195) < 120, `length ${pathLength(p)}`);
    assert.equal(courseKind(p), 'OUT_AND_BACK');
  });

  it('sees the 5K as a loop and a one-way track as point to point', () => {
    assert.equal(courseKind(track('5k-dream-run.gpx')), 'LOOP');
    const full = track('marathon-42k.gpx');
    assert.equal(courseKind(full.slice(0, Math.floor(full.length / 2))), 'POINT_TO_POINT');
  });

  it('simplifies a dense track without changing its length much', () => {
    const p = track('half-marathon-21k.gpx');
    // Densify: 10 sub-points per segment.
    const dense: LatLng[] = [];
    for (let i = 1; i < p.length; i++) for (let k = 0; k < 10; k++) dense.push([p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * k) / 10, p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * k) / 10]);
    dense.push(p[p.length - 1]);
    const s = fitRoute(dense, 150);
    assert.ok(s.length <= 150);
    assert.ok(Math.abs(pathLength(s) - pathLength(dense)) / pathLength(dense) < 0.02);
    assert.ok(simplify(dense, 2).length < dense.length);
  });

  it('places a point at its km along the course (outward pass on an out-and-back)', () => {
    const p = track('marathon-42k.gpx');
    const at = metresAlong(p, p[200]);
    assert.ok(at.offsetM < 1);
    assert.ok(at.metres < 21_100, 'outward pass');
  });

  it('builds a Google Maps walking link with start, finish and 8 stops', () => {
    const url = new URL(googleMapsUrl(track('10k-timed-run.gpx')));
    assert.equal(url.searchParams.get('travelmode'), 'walking');
    assert.equal(url.searchParams.get('waypoints')!.split('|').length, 8);
    assert.equal(url.searchParams.get('origin'), url.searchParams.get('destination'));
  });
});

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function harness() {
  const rows: Row[] = [
    { id: 'c1', distance: '10 KM', title: '10K', imageUrl: '/img.jpg', isActive: true, routePath: null, routeDistanceM: null, routeKind: null, routePoints: [], routeFileName: null, routeUpdatedAt: null },
    { id: 'c2', distance: '5 KM', title: '5K', imageUrl: null, isActive: false, routePath: track('5k-dream-run.gpx'), routeDistanceM: 5270, routeKind: 'LOOP', routePoints: [], routeFileName: 'x.gpx', routeUpdatedAt: new Date('2026-12-01') },
  ];
  const audits: string[] = [];
  const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);
  const prisma = {
    eventCategoryConfig: {
      findUnique: async ({ where }: Row) => rows.find((r) => r.id === where.id) ?? null,
      findMany: async ({ where }: Row) => rows.filter((r) => r.isActive === where.isActive && r.routePath !== null),
      updateMany: async ({ where, data }: Row) => {
        const r = rows.find((x) => x.id === where.id && same(x.routeUpdatedAt ?? null, where.routeUpdatedAt));
        if (!r) return { count: 0 };
        Object.assign(r, data);
        return { count: 1 };
      },
      update: async ({ where, data }: Row) => Object.assign(rows.find((r) => r.id === where.id)!, data),
    },
  } as unknown as PrismaService;
  const admin = { recordAuditLog: async (_a: unknown, action: string) => void audits.push(action) } as unknown as AdminService;
  return { rows, audits, svc: new RaceRoutesService(prisma, admin) };
}
const actor = { id: 'a', email: 'a@x', role: 'SUPER_ADMIN' } as never;

describe('race routes service', () => {
  it('saves an uploaded route with its points, km and a version', async () => {
    const { svc, audits } = harness();
    const path = track('10k-timed-run.gpx');
    const res = await svc.save('c1', { path, fileName: '10k.gpx', version: null, points: [{ type: 'WATER', name: ' Water  2.5 km ', lat: path[40][0], lng: path[40][1] }] }, actor);
    assert.equal(res.kind, 'OUT_AND_BACK');
    assert.ok(Math.abs((res.distanceM ?? 0) - 10_000) < 60);
    assert.equal(res.points.length, 1);
    assert.equal(res.points[0].name, 'Water 2.5 km');
    assert.ok(res.points[0].km > 0);
    assert.ok(res.updatedAt);
    assert.ok(res.googleMapsUrl?.startsWith('https://www.google.com/maps/dir/?'));
    assert.deepEqual(audits, ['UPLOAD_RACE_ROUTE']);
  });

  it('refuses a stale version, points without a route, far-away points and tiny routes', async () => {
    const { svc } = harness();
    const path = track('10k-timed-run.gpx');
    await assert.rejects(svc.save('c1', { points: [] }, actor), BadRequestException);
    const first = await svc.save('c1', { path, version: null }, actor);
    await assert.rejects(svc.save('c1', { points: [], version: null }, actor), ConflictException);
    await assert.rejects(svc.save('c1', { points: [{ type: 'WATER', name: 'Far', lat: 25.3, lng: 85.9 }], version: first.updatedAt }, actor), /km from the course/);
    await assert.rejects(svc.save('c1', { path: [[25, 85], [25.0001, 85.0001]] }, actor), /shorter than 500 m/);
    await assert.rejects(svc.save('c1', { path: [[25, 85], [91, 85]] }, actor), /not a valid latitude/);
  });

  it('lists only open races with a route on the website, without the file name', async () => {
    const { svc, rows } = harness();
    assert.equal((await svc.publicRoutes()).length, 0);
    rows[1].isActive = true;
    const list = await svc.publicRoutes();
    assert.equal(list.length, 1);
    assert.equal(list[0].kind, 'LOOP');
    assert.equal('fileName' in list[0], false);
  });

  it('removes a route so the fallback image shows again', async () => {
    const { svc, rows, audits } = harness();
    await svc.remove('c2', actor);
    const v = await svc.get('c2');
    assert.equal(v.path, null);
    assert.equal(v.points.length, 0);
    assert.equal(rows[1].routeKind, null);
    assert.deepEqual(audits, ['REMOVE_RACE_ROUTE']);
  });
});
