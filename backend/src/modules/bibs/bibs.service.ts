import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BibStatus, Prisma, Role } from '@prisma/client';
import { isPaid, PAYMENT_CONFIRMED } from '../../common/constants/payments';
import { PrismaService } from '../../prisma/prisma.service';
import { bibRangeKeyAliases, isBibInRange, normalizeDistanceKey, resolveBibRange } from './bib-ranges';
import { BIB_CODE_MESSAGE, BIB_CODE_REGEX, type BulkBibUploadDto, type CreateBibDto, type ListBibsQueryDto, type UpdateBibDto } from './dto/bibs.dto';

const ACTIVE_STATUSES: BibStatus[] = [BibStatus.ASSIGNED, BibStatus.ISSUED];
const SYSTEM_ACTOR: BibActor = { email: 'system:payment', role: 'SYSTEM' };

/** Valid bib status transitions — terminal states (VOID, LOST, DAMAGED) cannot be re-activated; issue a new bib instead. */
const ALLOWED_TRANSITIONS: Record<BibStatus, BibStatus[]> = {
  [BibStatus.AVAILABLE]: [BibStatus.AVAILABLE, BibStatus.ASSIGNED, BibStatus.VOID],
  [BibStatus.ASSIGNED]: [BibStatus.ASSIGNED, BibStatus.ISSUED, BibStatus.LOST, BibStatus.DAMAGED, BibStatus.VOID],
  [BibStatus.ISSUED]: [BibStatus.ISSUED, BibStatus.LOST, BibStatus.DAMAGED, BibStatus.VOID],
  [BibStatus.LOST]: [BibStatus.LOST],
  [BibStatus.DAMAGED]: [BibStatus.DAMAGED],
  [BibStatus.VOID]: [BibStatus.VOID],
};

function friendlyPrismaError(err: unknown, bibNumber?: string, rfidTag?: string | null): Error {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target ?? '');
    if (target.includes('rfid')) {
      return new ConflictException(`RFID tag ${rfidTag ?? ''} was just assigned by another admin. Please refresh and try again.`);
    }
    return new ConflictException(`Bib ${bibNumber ?? ''} was just assigned by another admin. Please choose another number or try again.`);
  }
  return err instanceof Error ? err : new Error(String(err));
}

function parseFinishTimeSeconds(value: string | null | undefined): number {
  const clean = value?.trim();
  if (!clean) return Number.POSITIVE_INFINITY;
  const parts = clean.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return Number.POSITIVE_INFINITY;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number.POSITIVE_INFINITY;
}

function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface BibActor {
  email: string;
  role: string;
}

type Db = PrismaService | Prisma.TransactionClient;

/**
 * Single source of truth for all bib & RFID chip operations.
 * Every assignment, replacement, or removal writes to the dedicated `bibs` table
 * and keeps `runner_registrations.bib_number` synced in the same database transaction.
 */
@Injectable()
export class BibsService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly include = {
    registration: {
      select: {
        id: true,
        registrationNumber: true,
        bibName: true,
        bibNumber: true,
        paymentStatus: true,
        kitCollectedAt: true,
        user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      },
    },
    raceCategory: { select: { id: true, distance: true, title: true } },
  } satisfies Prisma.BibInclude;

  private async audit(db: Db, actor: BibActor | undefined, action: string, summary: string, targetId?: string) {
    if (!actor) return;
    try {
      await db.auditLog.create({
        data: {
          actorEmail: actor.email,
          actorRole: actor.role,
          action,
          targetType: 'BIB',
          targetId: targetId ?? null,
          summary: summary.slice(0, 400),
        },
      });
    } catch {
      /* audit is best effort */
    }
  }

  /** Resolves the configured or default numeric bib range for a race category (accepting rounded aliases like `bib_range_21K`). */
  private async getRangeForCategory(db: Db, raceCategoryId?: string | null) {
    let distance: string | null = null;
    if (raceCategoryId) {
      const cat = await db.eventCategoryConfig.findUnique({ where: { id: raceCategoryId }, select: { distance: true } });
      distance = cat?.distance ?? null;
    }
    const aliases = bibRangeKeyAliases(distance);
    const settingKey = aliases[0] ?? null;
    let override: string | null = null;
    for (const key of aliases) {
      const found = await db.platformSetting.findUnique({ where: { key }, select: { value: true } });
      if (found?.value) {
        override = found.value;
        break;
      }
    }
    return { range: resolveBibRange(distance, override), settingKey, distance };
  }

  /** Ensures a manually entered bib falls inside the runner's race category numeric range. */
  private async assertBibInRaceRange(db: Db, bibNumber: string, raceCategoryId?: string | null) {
    if (!raceCategoryId) return;
    const { range } = await this.getRangeForCategory(db, raceCategoryId);
    if (!isBibInRange(bibNumber, range)) {
      throw new BadRequestException(
        `Bib ${bibNumber} is outside the ${range.label} number block (${range.start}–${range.end}).`,
      );
    }
  }

  /**
   * Generates the next sequential numeric bib number inside the race category's configured range.
   * Uses a single SQL MAX() aggregate inside Postgres (no full-table JS scan); falls back cleanly
   * for in-memory unit-test mocks.
   */
  async generateUniqueBibNumber(db: Db, raceCategoryId?: string | null): Promise<string> {
    if (raceCategoryId && '$queryRaw' in db && typeof db.$queryRaw === 'function') {
      try {
        await db.$queryRaw`SELECT id FROM race_categories WHERE id = ${raceCategoryId}::uuid FOR UPDATE`;
      } catch {
        /* ignore lock failure outside tx */
      }
    }

    const { range, settingKey } = await this.getRangeForCategory(db, raceCategoryId);

    // Fast path: ask Postgres for the highest numeric bib in this range in one query.
    if ('$queryRaw' in db && typeof db.$queryRaw === 'function') {
      try {
        const rows = await db.$queryRaw<Array<{ max_num: number | null }>>`
          SELECT GREATEST(
            COALESCE((SELECT MAX(bib_number::int) FROM bibs WHERE bib_number ~ '^[0-9]{4,6}$' AND bib_number::int BETWEEN ${range.start} AND ${range.end}), ${range.start - 1}),
            COALESCE((SELECT MAX(bib_number::int) FROM runner_registrations WHERE bib_number ~ '^[0-9]{4,6}$' AND bib_number::int BETWEEN ${range.start} AND ${range.end}), ${range.start - 1})
          ) AS max_num
        `;
        if (Array.isArray(rows) && rows.length > 0 && rows[0]?.max_num != null) {
          const maxNum = Number(rows[0].max_num);
          if (maxNum + 1 <= range.end) {
            return String(maxNum + 1);
          }
          // Upper bound reached: find the first unused gap in range using a single query.
          const gapRows = await db.$queryRaw<Array<{ gap: number | null }>>`
            SELECT MIN(g) AS gap
            FROM generate_series(${range.start}::int, ${range.end}::int) AS g
            WHERE NOT EXISTS (SELECT 1 FROM bibs b WHERE b.bib_number = g::text)
              AND NOT EXISTS (SELECT 1 FROM runner_registrations r WHERE r.bib_number = g::text)
          `;
          if (gapRows[0]?.gap != null) return String(gapRows[0].gap);
          throw new ConflictException(
            `All bib numbers in the ${range.label} range (${range.start}–${range.end}) are used. Widen ${settingKey ?? 'the range'} in Settings.`,
          );
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
        /* fall through to Prisma fallback for mock DBs */
      }
    }

    const [bibRows, regRows] = await Promise.all([
      db.bib.findMany({ select: { bibNumber: true } }),
      db.runnerRegistration.findMany({ where: { bibNumber: { not: null } }, select: { bibNumber: true } }),
    ]);

    const usedInRange = new Set<number>();
    let maxInRange = range.start - 1;
    for (const row of bibRows) {
      if (/^\d{4,6}$/.test(row.bibNumber)) {
        const n = Number.parseInt(row.bibNumber, 10);
        if (n >= range.start && n <= range.end) {
          usedInRange.add(n);
          if (n > maxInRange) maxInRange = n;
        }
      }
    }
    for (const row of regRows) {
      if (row.bibNumber && /^\d{4,6}$/.test(row.bibNumber)) {
        const n = Number.parseInt(row.bibNumber, 10);
        if (n >= range.start && n <= range.end) {
          usedInRange.add(n);
          if (n > maxInRange) maxInRange = n;
        }
      }
    }

    if (maxInRange + 1 <= range.end && !usedInRange.has(maxInRange + 1)) {
      return String(maxInRange + 1);
    }
    for (let candidate = range.start; candidate <= range.end; candidate++) {
      if (!usedInRange.has(candidate)) return String(candidate);
    }

    throw new ConflictException(
      `All bib numbers in the ${range.label} range (${range.start}–${range.end}) are used. Widen ${settingKey ?? 'the range'} in Settings.`,
    );
  }

  /**
   * Auto-assigns a sequential 4–6 digit numeric bib (grouped by race) inside an existing transaction.
   * If the runner already has an active bib, returns it untouched unless `replace` is true.
   */
  async autoAssignForRegistration(
    tx: Db,
    registrationId: string,
    opts?: { actor?: BibActor; replace?: boolean; note?: string },
  ) {
    const actor = opts?.actor ?? SYSTEM_ACTOR;
    const reg = await tx.runnerRegistration.findUnique({
      where: { id: registrationId },
      select: { id: true, registrationNumber: true, bibNumber: true, raceCategoryId: true, kitCollectedAt: true, paymentStatus: true },
    });
    if (!reg) throw new NotFoundException('Runner registration not found.');
    if (!isPaid(reg.paymentStatus)) {
      throw new BadRequestException(`Cannot assign a bib to ${reg.registrationNumber} because payment is not confirmed.`);
    }

    if (reg.bibNumber && !opts?.replace) {
      const existing = await tx.bib.findUnique({ where: { bibNumber: reg.bibNumber } });
      if (existing) return existing;
    }

    const now = new Date();
    // Void any previously active bib for this runner when replacing.
    if (opts?.replace) {
      await tx.bib.updateMany({
        where: { registrationId: reg.id, status: { in: ACTIVE_STATUSES } },
        data: { status: BibStatus.VOID, voidedAt: now, notes: opts.note ?? 'Replaced with new auto-assigned bib' },
      });
    }

    const bibNumber = await this.generateUniqueBibNumber(tx, reg.raceCategoryId);
    const created = await tx.bib.create({
      data: {
        bibNumber,
        status: reg.kitCollectedAt ? BibStatus.ISSUED : BibStatus.ASSIGNED,
        registrationId: reg.id,
        raceCategoryId: reg.raceCategoryId,
        assignedAt: now,
        issuedAt: reg.kitCollectedAt ?? null,
        issuedBy: actor.email,
        notes: opts?.note ?? (opts?.replace ? 'Re-issued automatically' : 'Auto-assigned on payment confirmation'),
      },
      include: this.include,
    });
    await tx.runnerRegistration.update({ where: { id: reg.id }, data: { bibNumber } });
    await this.audit(
      tx,
      actor,
      opts?.replace ? 'BIB_REISSUED' : 'BIB_AUTO_ASSIGNED',
      `${opts?.replace ? 'Re-issued' : 'Auto-assigned'} bib ${bibNumber} to ${reg.registrationNumber}`,
      created.id,
    );
    return created;
  }

  /** Voids any active bib(s) for a registration (used on cancellation, refund, or account deletion). */
  async voidForRegistration(tx: Db, registrationId: string, reason: string, actor?: BibActor) {
    const active = await tx.bib.findMany({
      where: { registrationId, status: { in: ACTIVE_STATUSES } },
      select: { id: true, bibNumber: true },
    });
    if (active.length > 0) {
      await tx.bib.updateMany({
        where: { id: { in: active.map((b) => b.id) } },
        data: { status: BibStatus.VOID, voidedAt: new Date(), notes: reason.slice(0, 300) },
      });
      await this.audit(
        tx,
        actor ?? SYSTEM_ACTOR,
        'BIB_VOIDED',
        `Voided bib(s) ${active.map((b) => b.bibNumber).join(', ')}: ${reason}`,
        active[0].id,
      );
    }
    await tx.runnerRegistration.updateMany({
      where: { id: registrationId, bibNumber: { not: null } },
      data: { bibNumber: null },
    });
    return active.length;
  }

  /** Keeps active bib synced when a runner changes race category; re-issues into the new race's numeric range if needed. */
  async syncRaceCategoryForRegistration(tx: Db, registrationId: string, raceCategoryId: string, actor?: BibActor) {
    const resolvedActor = actor ?? SYSTEM_ACTOR;
    const cat = await tx.eventCategoryConfig.findUnique({ where: { id: raceCategoryId }, select: { distance: true } });
    const distance = cat?.distance ?? null;
    const settingKey = distance ? `bib_range_${normalizeDistanceKey(distance)}` : null;
    const override = settingKey
      ? (await tx.platformSetting.findUnique({ where: { key: settingKey }, select: { value: true } }))?.value
      : null;
    const range = resolveBibRange(distance, override);

    const active = await tx.bib.findMany({
      where: { registrationId, status: { in: ACTIVE_STATUSES } },
      select: { id: true, bibNumber: true },
    });
    if (active.length === 0) return 0;

    const alreadyInRange = active.every((b) => isBibInRange(b.bibNumber, range));
    if (alreadyInRange) {
      const res = await tx.bib.updateMany({
        where: { id: { in: active.map((b) => b.id) } },
        data: { raceCategoryId },
      });
      if (res.count > 0) {
        await this.audit(tx, resolvedActor, 'BIB_CATEGORY_SYNCED', `Synced ${res.count} active bib(s) to race ${distance ?? raceCategoryId}`);
      }
      return res.count;
    }

    // Old bib is outside the new race's numeric range: void it and issue the next sequential bib for the new race.
    await this.autoAssignForRegistration(tx, registrationId, {
      actor: resolvedActor,
      replace: true,
      note: `Moved to ${distance ?? 'new race'} range (${range.start}–${range.end})`,
    });
    return 1;
  }

  /** Moves the runner's active bib to ISSUED on kit collection, or back to ASSIGNED when undone. */
  async syncKitStatusForRegistration(tx: Db, registrationId: string, collected: boolean, actor?: BibActor) {
    const resolvedActor = actor ?? SYSTEM_ACTOR;
    if (collected) {
      const now = new Date();
      const res = await tx.bib.updateMany({
        where: { registrationId, status: BibStatus.ASSIGNED },
        data: { status: BibStatus.ISSUED, issuedAt: now, issuedBy: resolvedActor.email },
      });
      if (res.count > 0) {
        await this.audit(tx, resolvedActor, 'BIB_ISSUED', `Marked ${res.count} bib(s) ISSUED on kit collection`, registrationId);
      }
      return res.count;
    }

    const res = await tx.bib.updateMany({
      where: { registrationId, status: BibStatus.ISSUED },
      data: { status: BibStatus.ASSIGNED, issuedAt: null },
    });
    if (res.count > 0) {
      await this.audit(tx, resolvedActor, 'BIB_UNISSUED', `Moved ${res.count} bib(s) back to ASSIGNED after undoing kit collection`, registrationId);
    }
    return res.count;
  }

  /** Lists all bibs with search, status/race filters, paging, and summary counts. */
  async list(query: ListBibsQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));
    const q = query.q?.trim();

    const where: Prisma.BibWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.raceCategoryId) where.raceCategoryId = query.raceCategoryId;
    if (q) {
      where.OR = [
        { bibNumber: { contains: q.toUpperCase(), mode: 'insensitive' } },
        { rfidTag: { contains: q, mode: 'insensitive' } },
        { registration: { registrationNumber: { contains: q, mode: 'insensitive' } } },
        { registration: { bibName: { contains: q, mode: 'insensitive' } } },
        { registration: { user: { firstName: { contains: q, mode: 'insensitive' } } } },
        { registration: { user: { lastName: { contains: q, mode: 'insensitive' } } } },
        { registration: { user: { email: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [total, rows, grouped, missingCount, races] = await Promise.all([
      this.prisma.bib.count({ where }),
      this.prisma.bib.findMany({
        where,
        include: this.include,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.bib.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.runnerRegistration.count({ where: { bibNumber: null, paymentStatus: PAYMENT_CONFIRMED } }),
      this.prisma.eventCategoryConfig.findMany({
        select: { id: true, distance: true, title: true },
        orderBy: { fee: 'desc' },
      }),
    ]);

    const statusCount = (s: BibStatus) => grouped.find((g) => g.status === s)?._count._all ?? 0;
    return {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: {
        total: grouped.reduce((sum, g) => sum + g._count._all, 0),
        available: statusCount(BibStatus.AVAILABLE),
        assigned: statusCount(BibStatus.ASSIGNED),
        issued: statusCount(BibStatus.ISSUED),
        lostOrDamaged: statusCount(BibStatus.LOST) + statusCount(BibStatus.DAMAGED),
        voided: statusCount(BibStatus.VOID),
        runnersMissingBib: missingCount,
      },
      races,
      bibs: rows,
    };
  }

  /** Lists runners grouped for admin bib oversight: paid, unpaid, registered, and unregistered accounts. */
  async listRunnersByStatus(params: { bucket?: string; q?: string }) {
    const q = params.q?.trim().toLowerCase() ?? '';
    const [registrations, unregisteredUsers] = await Promise.all([
      this.prisma.runnerRegistration.findMany({
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, status: true, createdAt: true } },
          raceCategory: { select: { id: true, distance: true, title: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      this.prisma.user.findMany({
        where: { role: Role.RUNNER, runnerRegistrations: { none: {} } },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true, status: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);

    const matchesText = (fields: Array<string | null | undefined>) =>
      !q || fields.some((f) => (f ?? '').toLowerCase().includes(q));

    const mapReg = (r: (typeof registrations)[number]) => ({
      userId: r.user.id,
      registrationId: r.id,
      registrationNumber: r.registrationNumber,
      name: `${r.user.firstName} ${r.user.lastName}`.trim() || r.user.email,
      email: r.user.email,
      phone: r.user.phone,
      accountStatus: r.user.status,
      raceDistance: r.raceCategory.distance,
      raceTitle: r.raceCategory.title,
      paymentStatus: r.paymentStatus,
      bibNumber: r.bibNumber,
      kitCollectedAt: r.kitCollectedAt,
      createdAt: r.createdAt,
    });

    const allRegs = registrations.map(mapReg).filter((r) => matchesText([r.name, r.email, r.phone, r.registrationNumber, r.bibNumber, r.raceDistance]));
    const paid = allRegs.filter((r) => isPaid(r.paymentStatus));
    const unpaid = allRegs.filter((r) => !isPaid(r.paymentStatus));
    const unregistered = unregisteredUsers
      .map((u) => ({
        userId: u.id,
        registrationId: null as string | null,
        registrationNumber: null as string | null,
        name: `${u.firstName} ${u.lastName}`.trim() || u.email,
        email: u.email,
        phone: u.phone,
        accountStatus: u.status,
        raceDistance: null as string | null,
        raceTitle: null as string | null,
        paymentStatus: 'NONE',
        bibNumber: null as string | null,
        kitCollectedAt: null as Date | null,
        createdAt: u.createdAt,
      }))
      .filter((u) => matchesText([u.name, u.email, u.phone]));

    const counts = {
      paid: paid.length,
      paidMissingBib: paid.filter((r) => !r.bibNumber).length,
      unpaid: unpaid.length,
      registered: allRegs.length,
      unregistered: unregistered.length,
    };

    const bucket = params.bucket ?? 'paid';
    const items = bucket === 'unpaid' ? unpaid : bucket === 'registered' ? allRegs : bucket === 'unregistered' ? unregistered : paid;
    return { bucket, counts, items };
  }

  /** Manually creates a bib record and optionally assigns it to a paid runner registration. */
  async create(dto: CreateBibDto, actor: BibActor) {
    const bibNumber = dto.bibNumber.trim().toUpperCase();
    const rfidTag = dto.rfidTag?.trim() || null;
    const regNo = dto.registrationNumber?.trim().toUpperCase() || null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const taken = await tx.bib.findUnique({ where: { bibNumber }, select: { id: true } });
        if (taken) throw new ConflictException(`Bib ${bibNumber} already exists.`);
        if (rfidTag) {
          const chipTaken = await tx.bib.findUnique({ where: { rfidTag }, select: { id: true } });
          if (chipTaken) throw new ConflictException(`RFID tag ${rfidTag} is already linked to another bib.`);
        }

        let registrationId: string | null = null;
        let raceCategoryId: string | null = dto.raceCategoryId ?? null;
        if (regNo) {
          const reg = await tx.runnerRegistration.findUnique({
            where: { registrationNumber: regNo },
            select: { id: true, raceCategoryId: true, paymentStatus: true },
          });
          if (!reg) throw new NotFoundException(`Registration ${regNo} not found.`);
          if (!isPaid(reg.paymentStatus)) {
            throw new BadRequestException(`Cannot assign a bib to ${regNo} because payment is not confirmed.`);
          }
          registrationId = reg.id;
          raceCategoryId = raceCategoryId ?? reg.raceCategoryId;
          await this.assertBibInRaceRange(tx, bibNumber, raceCategoryId);

          // Void any previous active bib on this runner so only one bib is active.
          await tx.bib.updateMany({
            where: { registrationId: reg.id, status: { in: ACTIVE_STATUSES } },
            data: { status: BibStatus.VOID, voidedAt: new Date(), notes: `Replaced by bib ${bibNumber}` },
          });
        }

        const status = dto.status ?? (registrationId ? BibStatus.ASSIGNED : BibStatus.AVAILABLE);
        const now = new Date();
        const created = await tx.bib.create({
          data: {
            bibNumber,
            rfidTag,
            status,
            registrationId,
            raceCategoryId,
            assignedAt: registrationId ? now : null,
            issuedAt: status === BibStatus.ISSUED ? now : null,
            issuedBy: actor.email,
            notes: dto.notes?.trim() || null,
          },
          include: this.include,
        });

        if (registrationId && ACTIVE_STATUSES.includes(status)) {
          await tx.runnerRegistration.update({ where: { id: registrationId }, data: { bibNumber } });
        }
        await this.audit(
          tx,
          actor,
          'BIB_CREATED',
          `Created bib ${bibNumber}${regNo ? ` for ${regNo}` : ' (in stock)'}`,
          created.id,
        );
        return created;
      });
    } catch (err) {
      throw friendlyPrismaError(err, bibNumber, rfidTag);
    }
  }

  /** Updates a bib's code, RFID tag, status, notes, or assigned runner (enforcing lifecycle & payment rules). */
  async update(id: string, dto: UpdateBibDto, actor: BibActor) {
    const requestedBib = dto.bibNumber?.trim().toUpperCase();
    const requestedRfid = dto.rfidTag?.trim() || null;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.bib.findUnique({
          where: { id },
          include: { registration: { select: { id: true, registrationNumber: true, bibNumber: true } } },
        });
        if (!existing) throw new NotFoundException('Bib not found.');

        const bibNumber = requestedBib !== undefined ? requestedBib : existing.bibNumber;
        const rfidTag = dto.rfidTag !== undefined ? requestedRfid : existing.rfidTag;
        const nextStatus = dto.status ?? existing.status;

        if (!ALLOWED_TRANSITIONS[existing.status].includes(nextStatus)) {
          throw new BadRequestException(
            `Cannot change bib status from ${existing.status} to ${nextStatus}. Issue a new bib instead.`,
          );
        }

        if (bibNumber !== existing.bibNumber) {
          const clash = await tx.bib.findUnique({ where: { bibNumber }, select: { id: true } });
          if (clash) throw new ConflictException(`Bib ${bibNumber} already exists.`);
        }
        if (rfidTag && rfidTag !== existing.rfidTag) {
          const clash = await tx.bib.findUnique({ where: { rfidTag }, select: { id: true } });
          if (clash) throw new ConflictException(`RFID tag ${rfidTag} is already linked to another bib.`);
        }

        let registrationId = existing.registrationId;
        let raceCategoryId = existing.raceCategoryId;
        if (dto.registrationNumber !== undefined) {
          const cleanReg = dto.registrationNumber?.trim().toUpperCase() || null;
          if (!cleanReg) {
            registrationId = null;
          } else {
            const reg = await tx.runnerRegistration.findUnique({
              where: { registrationNumber: cleanReg },
              select: { id: true, raceCategoryId: true, paymentStatus: true },
            });
            if (!reg) throw new NotFoundException(`Registration ${cleanReg} not found.`);
            if (!isPaid(reg.paymentStatus)) {
              throw new BadRequestException(`Cannot assign a bib to ${cleanReg} because payment is not confirmed.`);
            }
            registrationId = reg.id;
            raceCategoryId = reg.raceCategoryId;
            await this.assertBibInRaceRange(tx, bibNumber, raceCategoryId);
            if (ACTIVE_STATUSES.includes(nextStatus)) {
              await tx.bib.updateMany({
                where: { registrationId: reg.id, id: { not: id }, status: { in: ACTIVE_STATUSES } },
                data: { status: BibStatus.VOID, voidedAt: new Date(), notes: `Replaced by bib ${bibNumber}` },
              });
            }
          }
        }

        const now = new Date();
        const updated = await tx.bib.update({
          where: { id },
          data: {
            bibNumber,
            rfidTag,
            status: nextStatus,
            registrationId,
            raceCategoryId,
            assignedAt: registrationId ? (existing.assignedAt ?? now) : null,
            issuedAt: nextStatus === BibStatus.ISSUED ? (existing.issuedAt ?? now) : existing.issuedAt,
            issuedBy: nextStatus === BibStatus.ISSUED ? actor.email : existing.issuedBy,
            voidedAt: ([BibStatus.VOID, BibStatus.LOST, BibStatus.DAMAGED] as BibStatus[]).includes(nextStatus) ? (existing.voidedAt ?? now) : null,
            notes: dto.notes !== undefined ? (dto.notes?.trim() || null) : existing.notes,
          },
          include: this.include,
        });

        // Clear previous runner's synced bibNumber if unassigned or voided.
        if (existing.registrationId && (existing.registrationId !== registrationId || !ACTIVE_STATUSES.includes(nextStatus))) {
          if (existing.registration?.bibNumber === existing.bibNumber) {
            await tx.runnerRegistration.update({ where: { id: existing.registrationId }, data: { bibNumber: null } });
          }
        }
        // Set new runner's synced bibNumber if active.
        if (registrationId && ACTIVE_STATUSES.includes(nextStatus)) {
          await tx.runnerRegistration.update({ where: { id: registrationId }, data: { bibNumber } });
        }

        await this.audit(tx, actor, 'BIB_UPDATED', `Updated bib ${bibNumber} (${existing.status} → ${nextStatus})`, id);
        return updated;
      });
    } catch (err) {
      throw friendlyPrismaError(err, requestedBib, requestedRfid);
    }
  }

  /** Soft-voids a bib record (preserving audit history) and clears `runner_registrations.bib_number` if active. */
  async remove(id: string, actor: BibActor) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.bib.findUnique({
        where: { id },
        include: { registration: { select: { id: true, registrationNumber: true, bibNumber: true } } },
      });
      if (!existing) throw new NotFoundException('Bib not found.');
      await tx.bib.update({
        where: { id },
        data: { status: BibStatus.VOID, voidedAt: existing.voidedAt ?? new Date(), notes: `Removed (voided) by ${actor.email}` },
      });
      if (existing.registration && existing.registration.bibNumber === existing.bibNumber) {
        await tx.runnerRegistration.update({ where: { id: existing.registration.id }, data: { bibNumber: null } });
      }
      await this.audit(
        tx,
        actor,
        'BIB_VOIDED',
        `Voided bib ${existing.bibNumber}${existing.registration ? ` (unassigned from ${existing.registration.registrationNumber})` : ''}`,
        id,
      );
      return { deleted: true, bibNumber: existing.bibNumber };
    });
  }

  /** Soft-voids a runner's active bib(s) by registration number (preserving history) and clears `runner_registrations.bib_number`. */
  async removeByRegistration(registrationNumber: string, actor: BibActor) {
    const clean = registrationNumber.trim().toUpperCase();
    return this.prisma.$transaction(async (tx) => {
      const reg = await tx.runnerRegistration.findUnique({
        where: { registrationNumber: clean },
        select: { id: true, registrationNumber: true, bibNumber: true },
      });
      if (!reg) throw new NotFoundException(`Registration ${clean} not found.`);

      const activeBibs = await tx.bib.findMany({
        where: { registrationId: reg.id, status: { in: ACTIVE_STATUSES } },
        select: { id: true, bibNumber: true },
      });
      if (activeBibs.length === 0 && !reg.bibNumber) {
        return { deleted: false, bibNumber: null };
      }

      if (activeBibs.length > 0) {
        await tx.bib.updateMany({
          where: { id: { in: activeBibs.map((b) => b.id) } },
          data: { status: BibStatus.VOID, voidedAt: new Date(), notes: `Removed by ${actor.email}` },
        });
      }
      await tx.runnerRegistration.update({
        where: { id: reg.id },
        data: { bibNumber: null },
      });

      const removedCode = activeBibs[0]?.bibNumber ?? reg.bibNumber;
      await this.audit(
        tx,
        actor,
        'BIB_VOIDED',
        `Voided bib ${removedCode ?? ''} from ${reg.registrationNumber}`,
        activeBibs[0]?.id,
      );
      return { deleted: true, bibNumber: removedCode ?? null };
    });
  }

  /** Auto-generates and assigns a sequential 4–6 digit numeric bib (grouped by race) for one paid runner. */
  async autoAllocateOne(registrationNumber: string, actor: BibActor) {
    const clean = registrationNumber.trim().toUpperCase();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const reg = await tx.runnerRegistration.findUnique({
          where: { registrationNumber: clean },
          select: { id: true, bibNumber: true, paymentStatus: true },
        });
        if (!reg) throw new NotFoundException(`Registration ${clean} not found.`);
        if (!isPaid(reg.paymentStatus)) {
          throw new BadRequestException(`Cannot auto-allocate a bib for ${clean} because payment is not confirmed.`);
        }
        return this.autoAssignForRegistration(tx, reg.id, {
          actor,
          replace: Boolean(reg.bibNumber),
          note: reg.bibNumber ? 'Auto re-allocated by admin' : 'Auto-allocated by admin',
        });
      });
    } catch (err) {
      throw friendlyPrismaError(err);
    }
  }

  /** Returns paid runners missing bibs sorted by race & expected finish time (fastest first) with proposed bib numbers. */
  async previewAutoAllocate() {
    const missing = await this.prisma.runnerRegistration.findMany({
      where: { bibNumber: null, paymentStatus: PAYMENT_CONFIRMED },
      select: {
        id: true,
        registrationNumber: true,
        raceCategoryId: true,
        estimatedFinishTime: true,
        createdAt: true,
        raceCategory: { select: { distance: true, title: true } },
        user: { select: { firstName: true, lastName: true, email: true } },
      },
    });

    missing.sort((a, b) => {
      if (a.raceCategoryId !== b.raceCategoryId) return a.raceCategory.distance.localeCompare(b.raceCategory.distance);
      const tDiff = parseFinishTimeSeconds(a.estimatedFinishTime) - parseFinishTimeSeconds(b.estimatedFinishTime);
      if (tDiff !== 0) return tDiff;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    const nextCursor = new Map<string, { next: number; end: number }>();
    const items: Array<{
      registrationNumber: string;
      runnerName: string;
      raceDistance: string;
      estimatedFinishTime: string | null;
      proposedBib: string | null;
    }> = [];

    for (const reg of missing) {
      let cur = nextCursor.get(reg.raceCategoryId);
      if (!cur) {
        const { range } = await this.getRangeForCategory(this.prisma, reg.raceCategoryId);
        let startNum = range.start;
        try {
          startNum = Number.parseInt(await this.generateUniqueBibNumber(this.prisma, reg.raceCategoryId), 10);
        } catch {
          startNum = range.end + 1;
        }
        cur = { next: startNum, end: range.end };
        nextCursor.set(reg.raceCategoryId, cur);
      }
      const proposedBib = cur.next <= cur.end ? String(cur.next++) : null;
      items.push({
        registrationNumber: reg.registrationNumber,
        runnerName: `${reg.user.firstName} ${reg.user.lastName}`.trim() || reg.user.email,
        raceDistance: reg.raceCategory.distance,
        estimatedFinishTime: reg.estimatedFinishTime,
        proposedBib,
      });
    }

    return { total: items.length, items };
  }

  /** Auto-generates and assigns sequential numeric bibs to all PAID runners missing one (ordered by race & expected finish time). */
  async autoAllocateAllMissing(actor: BibActor) {
    const missing = await this.prisma.runnerRegistration.findMany({
      where: { bibNumber: null, paymentStatus: PAYMENT_CONFIRMED },
      select: {
        id: true,
        registrationNumber: true,
        raceCategoryId: true,
        estimatedFinishTime: true,
        createdAt: true,
        raceCategory: { select: { distance: true } },
        user: { select: { firstName: true, lastName: true, email: true } },
      },
    });

    missing.sort((a, b) => {
      if (a.raceCategoryId !== b.raceCategoryId) return a.raceCategory.distance.localeCompare(b.raceCategory.distance);
      const tDiff = parseFinishTimeSeconds(a.estimatedFinishTime) - parseFinishTimeSeconds(b.estimatedFinishTime);
      if (tDiff !== 0) return tDiff;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    if (missing.length === 0) {
      return {
        assigned: 0,
        skipped: 0,
        failures: [] as Array<{ row: number; registrationNumber: string; runnerName: string; reason: string }>,
        message: 'Every paid runner already has a bib number.',
      };
    }

    // Track one sequential cursor per race category so allocating thousands of runners does 1 lookup per race.
    const cursors = new Map<string, { next: number; end: number; label: string; settingKey: string | null }>();
    let assigned = 0;
    const failures: Array<{ row: number; registrationNumber: string; runnerName: string; reason: string }> = [];

    for (let idx = 0; idx < missing.length; idx++) {
      const reg = missing[idx];
      const runnerName = `${reg.user.firstName} ${reg.user.lastName}`.trim() || reg.user.email;
      try {
        await this.prisma.$transaction(async (tx) => {
          let cur = cursors.get(reg.raceCategoryId);
          if (!cur) {
            const { range, settingKey } = await this.getRangeForCategory(tx, reg.raceCategoryId);
            const firstFree = Number.parseInt(await this.generateUniqueBibNumber(tx, reg.raceCategoryId), 10);
            cur = { next: firstFree, end: range.end, label: range.label, settingKey };
            cursors.set(reg.raceCategoryId, cur);
          }
          if (cur.next > cur.end) {
            throw new ConflictException(
              `All bib numbers in the ${cur.label} range are used. Widen ${cur.settingKey ?? 'the range'} in Settings.`,
            );
          }
          const bibNumber = String(cur.next++);
          const now = new Date();
          await tx.bib.create({
            data: {
              bibNumber,
              status: BibStatus.ASSIGNED,
              registrationId: reg.id,
              raceCategoryId: reg.raceCategoryId,
              assignedAt: now,
              issuedBy: actor.email,
              notes: 'Bulk auto-allocated by finish time',
            },
          });
          await tx.runnerRegistration.update({ where: { id: reg.id }, data: { bibNumber } });
          await this.audit(tx, actor, 'BIB_AUTO_ASSIGNED', `Auto-assigned bib ${bibNumber} to ${reg.registrationNumber}`);
        });
        assigned++;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          // Concurrent live payment took this number; refresh cursor from DB lock and retry once.
          try {
            cursors.delete(reg.raceCategoryId);
            await this.prisma.$transaction(async (tx) => {
              await this.autoAssignForRegistration(tx, reg.id, {
                actor,
                replace: false,
                note: 'Bulk auto-allocated by finish time',
              });
            });
            assigned++;
            continue;
          } catch (retryErr) {
            failures.push({
              row: idx + 1,
              registrationNumber: reg.registrationNumber,
              runnerName,
              reason: friendlyPrismaError(retryErr).message,
            });
            continue;
          }
        }
        failures.push({
          row: idx + 1,
          registrationNumber: reg.registrationNumber,
          runnerName,
          reason: friendlyPrismaError(err).message,
        });
      }
    }

    await this.audit(
      this.prisma,
      actor,
      'BIB_BULK_AUTO_ALLOCATE',
      `Auto-allocated ${assigned} paid runner bib(s) by finish time; ${failures.length} failed`,
    );

    return {
      assigned,
      skipped: failures.length,
      failures,
      message: `Auto-allocated ${assigned} bib number${assigned === 1 ? '' : 's'}${failures.length ? ` (${failures.length} failed — see details below)` : ''}.`,
    };
  }

  /** Generates a CSV export for either the bib printing vendor or the RFID timing company. */
  async exportCsv(format: 'printer' | 'timing') {
    const rows = await this.prisma.bib.findMany({
      where: { status: { in: ACTIVE_STATUSES }, registrationId: { not: null } },
      include: {
        raceCategory: { select: { distance: true } },
        registration: {
          select: {
            registrationNumber: true,
            bibName: true,
            tshirtSize: true,
            gender: true,
            ageOnRaceDay: true,
            user: { select: { firstName: true, lastName: true, email: true, phone: true } },
          },
        },
      },
      orderBy: [{ raceCategory: { distance: 'asc' } }, { bibNumber: 'asc' }],
    });

    // Sort numerically within each race so 20001 always precedes 100001.
    rows.sort((a, b) => {
      const distCmp = (a.raceCategory?.distance ?? '').localeCompare(b.raceCategory?.distance ?? '');
      if (distCmp !== 0) return distCmp;
      return (Number.parseInt(a.bibNumber, 10) || 0) - (Number.parseInt(b.bibNumber, 10) || 0);
    });

    const lines: string[] = [];
    if (format === 'printer') {
      lines.push(['BibNumber', 'BibName', 'FullName', 'Race', 'TShirtSize', 'RegistrationNumber'].join(','));
      for (const b of rows) {
        const reg = b.registration;
        if (!reg) continue;
        const fullName = `${reg.user.firstName} ${reg.user.lastName}`.trim();
        lines.push([b.bibNumber, reg.bibName, fullName, b.raceCategory?.distance ?? '', reg.tshirtSize, reg.registrationNumber].map(csvCell).join(','));
      }
      return { filename: 'rajgir_bibs_printer.csv', csv: lines.join('\n') };
    }

    lines.push(['BibNumber', 'RfidTag', 'RegistrationNumber', 'FullName', 'Gender', 'AgeOnRaceDay', 'Race', 'Email', 'Phone'].join(','));
    for (const b of rows) {
      const reg = b.registration;
      if (!reg) continue;
      const fullName = `${reg.user.firstName} ${reg.user.lastName}`.trim();
      lines.push(
        [b.bibNumber, b.rfidTag ?? '', reg.registrationNumber, fullName, reg.gender, reg.ageOnRaceDay, b.raceCategory?.distance ?? '', reg.user.email, reg.user.phone ?? '']
          .map(csvCell)
          .join(','),
      );
    }
    return { filename: 'rajgir_bibs_timing.csv', csv: lines.join('\n') };
  }

  /** Bulk manual CSV/JSON upload: validates 4–6 char codes, paid status, duplicates, and saves atomically per row. */
  async bulkUpload(dto: BulkBibUploadDto, actor: BibActor) {
    const skipped: Array<{ row: number; registrationNumber: string; runnerName: string; bibNumber: string; reason: string }> = [];
    const assigned: Array<{ registrationNumber: string; bibNumber: string; rfidTag: string | null }> = [];
    const seenBibs = new Set<string>();
    const seenRegs = new Set<string>();

    for (let idx = 0; idx < dto.items.length; idx++) {
      const row = idx + 1;
      const raw = dto.items[idx];
      const regNo = raw.registrationNumber.trim().toUpperCase();
      const bibNumber = raw.bibNumber.trim().toUpperCase();
      const rfidTag = raw.rfidTag?.trim() || null;

      if (!BIB_CODE_REGEX.test(bibNumber)) {
        skipped.push({ row, registrationNumber: regNo, runnerName: '—', bibNumber, reason: BIB_CODE_MESSAGE });
        continue;
      }
      if (seenBibs.has(bibNumber)) {
        skipped.push({ row, registrationNumber: regNo, runnerName: '—', bibNumber, reason: `Duplicate bib ${bibNumber} in upload.` });
        continue;
      }
      if (seenRegs.has(regNo)) {
        skipped.push({ row, registrationNumber: regNo, runnerName: '—', bibNumber, reason: `Duplicate registration ${regNo} in upload.` });
        continue;
      }
      seenBibs.add(bibNumber);
      seenRegs.add(regNo);

      let runnerName = '—';
      try {
        await this.prisma.$transaction(async (tx) => {
          const reg = await tx.runnerRegistration.findUnique({
            where: { registrationNumber: regNo },
            select: {
              id: true,
              raceCategoryId: true,
              kitCollectedAt: true,
              paymentStatus: true,
              user: { select: { firstName: true, lastName: true, email: true } },
            },
          });
          if (!reg) throw new BadRequestException(`Registration ${regNo} not found.`);
          runnerName = `${reg.user.firstName} ${reg.user.lastName}`.trim() || reg.user.email;
          if (!isPaid(reg.paymentStatus)) {
            throw new BadRequestException('Payment is not confirmed.');
          }
          await this.assertBibInRaceRange(tx, bibNumber, reg.raceCategoryId);

          const bibTaken = await tx.bib.findUnique({
            where: { bibNumber },
            select: { id: true, registrationId: true, registration: { select: { registrationNumber: true } } },
          });
          if (bibTaken && bibTaken.registrationId !== reg.id) {
            const owner = bibTaken.registration?.registrationNumber;
            throw new ConflictException(
              owner
                ? `Bib ${bibNumber} is already assigned to ${owner}. Choose a different number.`
                : `Bib ${bibNumber} already exists in the bibs table. Choose a different number.`,
            );
          }
          if (rfidTag) {
            const chipTaken = await tx.bib.findUnique({ where: { rfidTag }, select: { id: true, bibNumber: true } });
            if (chipTaken && chipTaken.bibNumber !== bibNumber) {
              throw new ConflictException(`RFID tag ${rfidTag} is already used on bib ${chipTaken.bibNumber}.`);
            }
          }

          const now = new Date();
          // Void any other active bib on this runner so manual upload cleanly overrides.
          await tx.bib.updateMany({
            where: { registrationId: reg.id, bibNumber: { not: bibNumber }, status: { in: ACTIVE_STATUSES } },
            data: { status: BibStatus.VOID, voidedAt: now, notes: `Replaced by bulk upload bib ${bibNumber}` },
          });

          const status = reg.kitCollectedAt ? BibStatus.ISSUED : BibStatus.ASSIGNED;
          if (bibTaken) {
            await tx.bib.update({
              where: { id: bibTaken.id },
              data: { rfidTag, status, registrationId: reg.id, raceCategoryId: reg.raceCategoryId, assignedAt: now, issuedBy: actor.email },
            });
          } else {
            await tx.bib.create({
              data: {
                bibNumber,
                rfidTag,
                status,
                registrationId: reg.id,
                raceCategoryId: reg.raceCategoryId,
                assignedAt: now,
                issuedAt: reg.kitCollectedAt ?? null,
                issuedBy: actor.email,
                notes: 'Assigned via bulk upload',
              },
            });
          }
          await tx.runnerRegistration.update({ where: { id: reg.id }, data: { bibNumber } });
        });
        assigned.push({ registrationNumber: regNo, bibNumber, rfidTag });
      } catch (err) {
        skipped.push({
          row,
          registrationNumber: regNo,
          runnerName,
          bibNumber,
          reason: friendlyPrismaError(err, bibNumber, rfidTag).message,
        });
      }
    }

    await this.audit(
      this.prisma,
      actor,
      'BIB_BULK_UPLOAD',
      `Bulk uploaded bibs: ${assigned.length} assigned, ${skipped.length} failed`,
    );
    return {
      assignedCount: assigned.length,
      skippedCount: skipped.length,
      assigned,
      skipped,
    };
  }
}
