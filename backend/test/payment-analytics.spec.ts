import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { AdminService } from '../src/modules/admin/admin.service';
import {
  dailySeries,
  dayKeyIST,
  distributionStats,
  isDayKey,
  isoWeekNumber,
  methodLabel,
  monthlySeries,
  pctChange,
  previousRange,
  resolveRange,
  sourceOf,
  weekStart,
  weeklySeries,
} from '../src/modules/admin/payment-analytics';

/** 21 Dec 2026, 20:00 UTC = 22 Dec 2026, 01:30 India time (the IST day has already rolled over). */
const NOW = new Date('2026-12-21T20:00:00Z');

describe('analytics ranges (India time)', () => {
  it('uses the India calendar day, not the UTC one', () => {
    assert.equal(dayKeyIST(NOW), '2026-12-22');
    assert.equal(dayKeyIST(new Date('2026-12-21T18:29:59Z')), '2026-12-21');
  });

  it('presets end today and include it', () => {
    const r = resolveRange({ range: '30d' }, NOW);
    assert.equal(r.to, '2026-12-22');
    assert.equal(r.from, '2026-11-23');
    assert.equal(r.days, 30);
    assert.equal(r.start.toISOString(), '2026-11-22T18:30:00.000Z', 'midnight IST');
    assert.equal(r.end.toISOString(), '2026-12-22T18:30:00.000Z', 'exclusive end: next IST midnight');
  });

  it('12 months is a year to the day; the default is 12 months', () => {
    const r = resolveRange({}, NOW);
    assert.equal(r.key, '12m');
    assert.equal(r.from, '2025-12-23');
    assert.equal(r.to, '2026-12-22');
  });

  it('"all" starts at the first transaction, or today when there are none', () => {
    assert.equal(resolveRange({ range: 'all' }, NOW, new Date('2025-03-04T10:00:00Z')).from, '2025-03-04');
    assert.equal(resolveRange({ range: 'all' }, NOW, null).from, '2026-12-22');
    assert.equal(previousRange(resolveRange({ range: 'all' }, NOW, null)), null, 'nothing to compare all-time with');
  });

  it('custom ranges are validated', () => {
    const ok = resolveRange({ from: '2026-11-01', to: '2026-11-30' }, NOW);
    assert.equal(ok.key, 'custom');
    assert.equal(ok.days, 30);
    assert.throws(() => resolveRange({ from: '2026-11-01' }, NOW), /both a start and an end/);
    assert.throws(() => resolveRange({ from: '2026-02-30', to: '2026-03-01' }, NOW), /both a start and an end/, 'not a real date');
    assert.throws(() => resolveRange({ from: '2026-12-01', to: '2026-11-01' }, NOW), /on or before/);
    assert.throws(() => resolveRange({ from: '2026-12-01', to: '2026-12-31' }, NOW), /future/);
    assert.throws(() => resolveRange({ from: '2020-01-01', to: '2026-12-01' }, NOW), /at most/);
  });

  it('the previous period is equally long and ends the day before', () => {
    const p = previousRange(resolveRange({ from: '2026-11-01', to: '2026-11-30' }, NOW))!;
    assert.deepEqual([p.from, p.to], ['2026-10-02', '2026-10-31']);
    assert.equal(p.end.toISOString(), '2026-10-31T18:30:00.000Z');
  });

  it('percentage change is null without a baseline', () => {
    assert.equal(pctChange(150, 100), 50);
    assert.equal(pctChange(50, 150), -66.7);
    assert.equal(pctChange(10, 0), null);
    assert.equal(pctChange(10, null), null);
  });

  it('recognises real calendar dates only', () => {
    assert.ok(isDayKey('2028-02-29'));
    assert.ok(!isDayKey('2027-02-29'));
    assert.ok(!isDayKey('2026-1-01'));
  });
});

describe('analytics series', () => {
  const rows = [
    { day: '2026-12-01', status: 'CAPTURED', count: 2, amount: 1800 },
    { day: '2026-12-01', status: 'REFUNDED', count: 1, amount: 900 },
    { day: '2026-12-08', status: 'CAPTURED', count: 1, amount: 900 },
    { day: '2026-11-30', status: 'CAPTURED', count: 5, amount: 9999 }, // outside the range
  ];

  it('fills every day, including days without payments', () => {
    const d = dailySeries(rows, '2026-12-01', '2026-12-10');
    assert.equal(d.length, 10);
    assert.deepEqual(d[0], { start: '2026-12-01', label: '1 Dec', revenue: 1800, count: 2, refunded: 900 });
    assert.equal(d[3].revenue, 0);
    assert.equal(d.reduce((s, p) => s + p.revenue, 0), 2700, 'rows outside the range are ignored');
  });

  it('weeks start on Monday and carry ISO week numbers', () => {
    assert.equal(weekStart('2026-12-06'), '2026-11-30', 'Sunday belongs to the week before');
    assert.equal(weekStart('2026-12-07'), '2026-12-07');
    assert.equal(isoWeekNumber('2026-12-28'), 53);
    assert.equal(isoWeekNumber('2027-01-04'), 1);
    const w = weeklySeries(dailySeries(rows, '2026-12-01', '2026-12-10'));
    assert.deepEqual(w.map((p) => [p.start, p.label, p.revenue]), [
      ['2026-11-30', 'W49 · 30 Nov', 1800],
      ['2026-12-07', 'W50 · 7 Dec', 900],
    ]);
  });

  it('months are calendar months, zero-filled', () => {
    const m = monthlySeries(dailySeries(rows, '2026-10-15', '2026-12-10'));
    assert.deepEqual(m.map((p) => [p.label, p.revenue, p.count]), [
      ['Oct 2026', 0, 0],
      ['Nov 2026', 9999, 5],
      ['Dec 2026', 2700, 3],
    ]);
  });
});

describe('distribution statistics', () => {
  it('is exact from a frequency table', () => {
    // 600 ×3, 900 ×5, 1400 ×2  → n = 10
    const s = distributionStats([
      { amount: 900, count: 5 },
      { amount: 600, count: 3 },
      { amount: 1400, count: 2 },
    ]);
    assert.equal(s.count, 10);
    assert.equal(s.mean, 910);
    assert.equal(s.median, 900);
    assert.deepEqual(s.modes, [900]);
    assert.equal(s.modeCount, 5);
    assert.equal(s.min, 600);
    assert.equal(s.max, 1400);
    assert.equal(s.p25, 600 + (900 - 600) * 0.25, 'interpolates between ranks 2 and 3 like percentile_cont');
    assert.equal(s.p90, 1400);
    assert.equal(s.stdDev, 277.31);
  });

  it('even counts take the midpoint for the median; ties report every mode', () => {
    const s = distributionStats([
      { amount: 500, count: 2 },
      { amount: 1000, count: 2 },
    ]);
    assert.equal(s.median, 750);
    assert.deepEqual(s.modes, [500, 1000]);
  });

  it('is all zeros when there are no payments', () => {
    const s = distributionStats([]);
    assert.equal(s.count, 0);
    assert.deepEqual(s.modes, []);
  });
});

describe('sources and methods', () => {
  it('classifies ledger rows by their booked label', () => {
    assert.equal(sourceOf('EXPO STALL'), 'EXPO_STALLS');
    assert.equal(sourceOf('Tourism booking'), 'TOURISM');
    assert.equal(sourceOf('21.1 KM'), 'RACE_ENTRIES');
    assert.equal(sourceOf(null), 'RACE_ENTRIES');
  });

  it('labels methods for people', () => {
    assert.equal(methodLabel('BANK_TRANSFER'), 'Bank transfer');
    assert.equal(methodLabel('upi'), 'UPI');
    assert.equal(methodLabel(''), 'Manual');
  });
});

// ---------------------------------------------------------------------------------------------
// AdminService.getPaymentAnalytics against a Prisma stand-in that answers the aggregate queries
// ---------------------------------------------------------------------------------------------

function fakePrisma() {
  const seen: any[] = [];
  const prisma: any = {
    seen,
    paymentTransaction: {
      aggregate: async () => ({ _min: { createdAt: new Date('2026-01-10T00:00:00Z') } }),
      groupBy: async (args: any) => {
        seen.push(args);
        if (args.by.join() === 'status,distance,method')
          return [
            { status: 'CAPTURED', distance: '10 KM', method: 'UPI', _count: { _all: 3 }, _sum: { amount: 2700, gstAmount: 412 } },
            { status: 'CAPTURED', distance: 'EXPO STALL', method: 'CARD', _count: { _all: 1 }, _sum: { amount: 5000, gstAmount: 763 } },
            { status: 'CAPTURED', distance: 'Tourism booking', method: 'UPI', _count: { _all: 1 }, _sum: { amount: 3000, gstAmount: 0 } },
            { status: 'REFUNDED', distance: '10 KM', method: 'UPI', _count: { _all: 1 }, _sum: { amount: 900, gstAmount: 137 } },
            { status: 'PENDING', distance: '5 KM', method: 'MANUAL', _count: { _all: 2 }, _sum: { amount: 1200, gstAmount: 0 } },
          ];
        if (args.by.join() === 'amount')
          return [
            { amount: 900, _count: { _all: 3 } },
            { amount: 3000, _count: { _all: 1 } },
            { amount: 5000, _count: { _all: 1 } },
          ];
        if (args.by.join() === 'status') return [{ status: 'CAPTURED', _count: { _all: 4 }, _sum: { amount: 5350 } }];
        throw new Error(`unexpected groupBy ${args.by}`);
      },
    },
    $queryRaw: async () => [
      { day: '2026-12-20', status: 'CAPTURED', count: 5, amount: 10700n },
      { day: '2026-12-20', status: 'REFUNDED', count: 1, amount: 900n },
    ],
    runnerRegistration: {
      aggregate: async () => ({ _count: { _all: 3 }, _sum: { netAmount: 2700, grossAmount: 3100, baseFee: 2700, discountAmount: 400 } }),
      groupBy: async () => [{ raceCategoryId: 'c10', _count: { _all: 3 }, _sum: { netAmount: 2700 } }],
    },
    eventCategoryConfig: { findMany: async () => [{ id: 'c10', distance: '10 KM', title: '10K Timed Run' }] },
  };
  return prisma;
}

describe('AdminService.getPaymentAnalytics', () => {
  it('assembles totals, splits, change, stats and zero-filled series', async () => {
    const prisma = fakePrisma();
    const a = await new AdminService(prisma).getPaymentAnalytics({ range: '30d' }, NOW);

    assert.equal(a.range.key, '30d');
    assert.equal(a.range.days, 30);
    assert.equal(a.totals.captured, 10700);
    assert.equal(a.totals.collected, 11600);
    assert.equal(a.totals.refunded, 900);
    assert.equal(a.totals.refundRatePct, 7.8);
    assert.equal(a.totals.pending, 1200);
    assert.equal(a.totals.gst, 1175);
    assert.equal(a.totals.partnerPassThrough, 3000, 'tourism money is held for partners');
    assert.equal(a.totals.organiserRevenue, 7700);
    assert.equal(a.totals.organiserRevenueExGst, 7700 - 1175);
    assert.equal(a.totals.transactions, 8);
    assert.equal(a.change.captured, 100, '10,700 vs 5,350 in the previous 30 days');

    assert.deepEqual(a.bySource.map((s) => [s.key, s.amount]), [['EXPO_STALLS', 5000], ['TOURISM', 3000], ['RACE_ENTRIES', 2700]]);
    assert.deepEqual(a.byMethod.map((m) => [m.label, m.amount]), [['UPI', 5700], ['Card', 5000]]);
    assert.deepEqual(a.byCategory.map((c) => c.label), ['10 KM'], 'only race entries are race categories');

    assert.equal(a.stats.median, 900);
    assert.deepEqual(a.stats.modes, [900]);

    assert.equal(a.series.daily!.length, 30);
    assert.equal(a.series.daily!.find((p) => p.start === '2026-12-20')!.revenue, 10700, 'bigint sums become numbers');
    assert.equal(a.series.daily!.reduce((s, p) => s + p.revenue, 0), 10700);

    assert.equal(a.registrations.addOns, 400);
    assert.equal(a.registrations.discounts, 400);
    assert.deepEqual(a.registrations.byCategory, [{ label: '10 KM', title: '10K Timed Run', count: 3, net: 2700, share: 100 }]);

    const ledger = prisma.seen.find((q: any) => q.by.join() === 'status,distance,method');
    assert.ok(ledger.where.createdAt.gte instanceof Date && ledger.where.createdAt.lt instanceof Date, 'bounded by the range');
  });

  it('long ranges skip the daily series; all-time has no comparison', async () => {
    const a = await new AdminService(fakePrisma()).getPaymentAnalytics({ range: 'all' }, NOW);
    assert.equal(a.range.key, 'all');
    assert.equal(a.series.daily, null);
    assert.equal(a.previous, null);
    assert.equal(a.change.captured, null);
    assert.ok(a.series.monthly.length >= 12);
  });

  it('an invalid custom range is a 400', async () => {
    await assert.rejects(new AdminService(fakePrisma()).getPaymentAnalytics({ from: '2026-12-10', to: '2026-12-01' }, NOW), BadRequestException);
  });
});
