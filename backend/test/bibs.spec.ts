import { BadRequestException, ConflictException } from '@nestjs/common';
import { BibStatus } from '@prisma/client';
import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isBibInRange, resolveBibRange } from '../src/modules/bibs/bib-ranges';
import { BibsService } from '../src/modules/bibs/bibs.service';

const ADMIN = { email: 'admin@rajgirmarathon.com', role: 'SUPER_ADMIN' };

function makeDb(initial: {
  races?: Array<{ id: string; distance: string }>;
  settings?: Record<string, string>;
  regs?: Array<{
    id: string;
    registrationNumber: string;
    raceCategoryId: string;
    bibNumber: string | null;
    paymentStatus: string;
    kitCollectedAt?: Date | null;
  }>;
  bibs?: Array<{
    id: string;
    bibNumber: string;
    rfidTag?: string | null;
    status: BibStatus;
    registrationId: string | null;
    raceCategoryId: string | null;
    notes?: string | null;
    voidedAt?: Date | null;
    issuedAt?: Date | null;
    issuedBy?: string | null;
  }>;
}) {
  const races = [...(initial.races ?? [])];
  const settings = new Map(Object.entries(initial.settings ?? {}));
  const regs = (initial.regs ?? []).map((r) => ({ kitCollectedAt: null, ...r }));
  const bibs: Array<any> = [...(initial.bibs ?? [])];
  const audits: Array<any> = [];
  let seq = 1;

  const db: any = {
    $queryRaw: async () => [],
    $transaction: (fn: any) => fn(db),
    auditLog: { create: async ({ data }: any) => (audits.push(data), data) },
    eventCategoryConfig: {
      findUnique: async ({ where }: any) => races.find((r) => r.id === where.id) ?? null,
    },
    platformSetting: {
      findUnique: async ({ where }: any) => (settings.has(where.key) ? { value: settings.get(where.key) } : null),
    },
    runnerRegistration: {
      findUnique: async ({ where }: any) =>
        regs.find((r) => (where.id ? r.id === where.id : r.registrationNumber === where.registrationNumber)) ?? null,
      update: async ({ where, data }: any) => {
        const row = regs.find((r) => r.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const r of regs) {
          if (where.id && r.id !== where.id) continue;
          if (where.bibNumber?.not === null && r.bibNumber === null) continue;
          Object.assign(r, data);
          count++;
        }
        return { count };
      },
      findMany: async ({ where }: any = {}) =>
        regs.filter((r) => {
          if (where?.bibNumber?.not === null && r.bibNumber === null) return false;
          if (where?.bibNumber === null && r.bibNumber !== null) return false;
          if (where?.paymentStatus && r.paymentStatus !== where.paymentStatus) return false;
          return true;
        }),
    },
    bib: {
      findMany: async ({ where }: any = {}) =>
        bibs.filter((b) => {
          if (where?.registrationId && b.registrationId !== where.registrationId) return false;
          if (where?.status?.in && !where.status.in.includes(b.status)) return false;
          if (where?.status && typeof where.status === 'string' && b.status !== where.status) return false;
          return true;
        }),
      findUnique: async ({ where }: any) =>
        bibs.find((b) => (where.id ? b.id === where.id : where.bibNumber ? b.bibNumber === where.bibNumber : b.rfidTag === where.rfidTag)) ?? null,
      create: async ({ data }: any) => {
        const row = { id: `bib-${seq++}`, rfidTag: null, voidedAt: null, issuedAt: null, ...data };
        bibs.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = bibs.find((b) => b.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const b of bibs) {
          if (where?.id?.in && !where.id.in.includes(b.id)) continue;
          if (where?.registrationId && b.registrationId !== where.registrationId) continue;
          if (where?.status?.in && !where.status.in.includes(b.status)) continue;
          if (where?.status && typeof where.status === 'string' && b.status !== where.status) continue;
          Object.assign(b, data);
          count++;
        }
        return { count };
      },
    },
  };

  return { db, races, regs, bibs, audits, service: new BibsService(db) };
}

describe('BibsModule', () => {
  it('assigns sequential numeric bibs inside each race range and errors when full', async () => {
    const { db, service } = makeDb({
      races: [
        { id: 'r10', distance: '10K' },
        { id: 'r21', distance: '21.1K' },
      ],
      bibs: [{ id: 'b1', bibNumber: '20001', status: BibStatus.ASSIGNED, registrationId: null, raceCategoryId: 'r10' }],
    });

    assert.equal(await service.generateUniqueBibNumber(db, 'r10'), '20002');
    assert.equal(await service.generateUniqueBibNumber(db, 'r21'), '30001');
    assert.ok(isBibInRange('20002', resolveBibRange('10K')));

    const full = makeDb({
      races: [{ id: 'r10', distance: '10K' }],
      settings: { bib_range_10K: '20001-20002' },
      bibs: [
        { id: 'b1', bibNumber: '20001', status: BibStatus.ASSIGNED, registrationId: null, raceCategoryId: 'r10' },
        { id: 'b2', bibNumber: '20002', status: BibStatus.ISSUED, registrationId: null, raceCategoryId: 'r10' },
      ],
    });
    await assert.rejects(full.service.generateUniqueBibNumber(full.db, 'r10'), ConflictException);
  });

  it('rejects assigning bibs to unpaid runners', async () => {
    const { db, service } = makeDb({
      races: [{ id: 'r10', distance: '10K' }],
      regs: [{ id: 'reg1', registrationNumber: 'RJG-10K-1', raceCategoryId: 'r10', bibNumber: null, paymentStatus: 'PENDING' }],
    });

    await assert.rejects(service.autoAssignForRegistration(db, 'reg1', { actor: ADMIN }), BadRequestException);
    await assert.rejects(service.create({ bibNumber: '20005', registrationNumber: 'RJG-10K-1' } as any, ADMIN), BadRequestException);
  });

  it('re-issues a new sequential bib when a runner changes race category', async () => {
    const { db, regs, bibs, service } = makeDb({
      races: [
        { id: 'r10', distance: '10K' },
        { id: 'r21', distance: '21.1K' },
      ],
      regs: [{ id: 'reg1', registrationNumber: 'RJG-10K-1', raceCategoryId: 'r21', bibNumber: '20001', paymentStatus: 'CONFIRMED' }],
      bibs: [{ id: 'b1', bibNumber: '20001', status: BibStatus.ASSIGNED, registrationId: 'reg1', raceCategoryId: 'r10' }],
    });

    await service.syncRaceCategoryForRegistration(db, 'reg1', 'r21', ADMIN);
    assert.equal(bibs.find((b) => b.id === 'b1').status, BibStatus.VOID);
    assert.equal(regs[0].bibNumber, '30001');
    const newest = bibs.find((b) => b.bibNumber === '30001');
    assert.equal(newest.status, BibStatus.ASSIGNED);
    assert.equal(newest.raceCategoryId, 'r21');
  });

  it('syncs bib status ISSUED on kit collection and back to ASSIGNED on undo', async () => {
    const { db, bibs, audits, service } = makeDb({
      races: [{ id: 'r10', distance: '10K' }],
      bibs: [{ id: 'b1', bibNumber: '20001', status: BibStatus.ASSIGNED, registrationId: 'reg1', raceCategoryId: 'r10' }],
    });

    await service.syncKitStatusForRegistration(db, 'reg1', true, ADMIN);
    assert.equal(bibs[0].status, BibStatus.ISSUED);
    assert.ok(bibs[0].issuedAt instanceof Date);

    await service.syncKitStatusForRegistration(db, 'reg1', false, ADMIN);
    assert.equal(bibs[0].status, BibStatus.ASSIGNED);
    assert.equal(bibs[0].issuedAt, null);
    assert.ok(audits.some((a) => a.action === 'BIB_ISSUED'));
    assert.ok(audits.some((a) => a.action === 'BIB_UNISSUED'));
  });

  it('soft-voids active bib on cancellation and clears runner_registrations.bib_number', async () => {
    const { db, regs, bibs, audits, service } = makeDb({
      races: [{ id: 'r10', distance: '10K' }],
      regs: [{ id: 'reg1', registrationNumber: 'RJG-10K-1', raceCategoryId: 'r10', bibNumber: '20001', paymentStatus: 'CONFIRMED' }],
      bibs: [{ id: 'b1', bibNumber: '20001', status: BibStatus.ASSIGNED, registrationId: 'reg1', raceCategoryId: 'r10' }],
    });

    const voided = await service.voidForRegistration(db, 'reg1', 'Runner cancelled', ADMIN);
    assert.equal(voided, 1);
    assert.equal(bibs[0].status, BibStatus.VOID);
    assert.equal(regs[0].bibNumber, null);
    assert.ok(audits.some((a) => a.action === 'BIB_VOIDED'));
  });
});
