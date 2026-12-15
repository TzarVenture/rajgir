import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PAYMENT_CONFIRMED, isPaid } from '../../common/constants/payments';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { auditContent, type ContentActor } from './content-audit';
import { RESULT_STATUSES, type ResultStatus, ageCategoryFor, computeRanks, parseRaceTime } from './content.util';
import type { ResultEntryDto, ResultImportDto, ResultImportRowDto, ResultListQueryDto, ResultReleaseDto } from './dto/content.dto';

const PAGE_SIZE = 50;
const WRITE_CHUNK = 500;

export interface ImportProblem {
  row: number;
  message: string;
}

export interface PreparedRow {
  registrationId: string;
  status: ResultStatus;
  gunTimeSeconds: number | null;
  netTimeSeconds: number | null;
  overallRank: number | null;
  genderRank: number | null;
  categoryRank: number | null;
  ageCategory: string | null;
}

/**
 * Race results from the admin console: import the timing company's sheet (checked first, then saved all or
 * nothing), correct single results, work out ranks, and publish a race. Nothing is public until a race is published.
 */
@Injectable()
export class ResultsService {
  private readonly logger = new Logger(ResultsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Every race with its publish state and how many results are in. */
  async races() {
    const races = await this.prisma.eventCategoryConfig.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, distance: true, title: true, isTimed: true, isActive: true, resultRelease: true },
    });
    const paid = await this.prisma.runnerRegistration.groupBy({ by: ['raceCategoryId'], _count: { _all: true }, where: { paymentStatus: PAYMENT_CONFIRMED } });
    // Result counts per race and status (Prisma groupBy cannot group by a relation field).
    const perRace = await this.prisma.$queryRaw<Array<{ race_category_id: string; status: string; n: bigint }>>`
      SELECT rr.race_category_id, r.status, COUNT(*)::bigint AS n
      FROM race_results r JOIN runner_registrations rr ON rr.id = r.registration_id
      GROUP BY rr.race_category_id, r.status`;
    return races.map((race) => {
      const mine = perRace.filter((p) => p.race_category_id === race.id);
      const by = (s: string) => Number(mine.find((m) => m.status === s)?.n ?? 0);
      return {
        id: race.id,
        distance: race.distance,
        title: race.title,
        isTimed: race.isTimed,
        isActive: race.isActive,
        paidRunners: paid.find((p) => p.raceCategoryId === race.id)?._count._all ?? 0,
        results: { total: mine.reduce((n, m) => n + Number(m.n), 0), finished: by('FINISHED'), dnf: by('DNF'), dns: by('DNS'), dsq: by('DSQ') },
        release: race.resultRelease
          ? { status: race.resultRelease.status, publishedAt: race.resultRelease.publishedAt, publishedByEmail: race.resultRelease.publishedByEmail, note: race.resultRelease.note }
          : { status: 'DRAFT' as const, publishedAt: null, publishedByEmail: null, note: null },
      };
    });
  }

  /** One race's results for staff: search by name, bib or registration number. */
  async list(raceCategoryId: string, query: ResultListQueryDto) {
    await this.findRace(raceCategoryId);
    const page = query.page ?? 1;
    const q = query.q?.trim();
    const where: Prisma.RaceResultWhereInput = {
      registration: {
        raceCategoryId,
        ...(q
          ? {
              OR: [
                { bibNumber: { equals: q, mode: 'insensitive' } },
                { registrationNumber: { equals: q, mode: 'insensitive' } },
                { user: { firstName: { contains: q, mode: 'insensitive' } } },
                { user: { lastName: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      ...(query.status ? { status: query.status } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.raceResult.count({ where }),
      this.prisma.raceResult.findMany({
        where,
        orderBy: [{ overallRank: { sort: 'asc', nulls: 'last' } }, { netTimeSeconds: { sort: 'asc', nulls: 'last' } }, { status: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          registration: {
            select: { registrationNumber: true, bibNumber: true, gender: true, ageOnRaceDay: true, user: { select: { firstName: true, lastName: true } } },
          },
        },
      }),
    ]);
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      results: rows.map(({ registration: reg, ...r }) => ({
        ...r,
        registrationNumber: reg.registrationNumber,
        bibNumber: reg.bibNumber,
        gender: reg.gender,
        age: reg.ageOnRaceDay,
        name: `${reg.user.firstName ?? ''} ${reg.user.lastName ?? ''}`.trim(),
      })),
    };
  }

  /**
   * Checks every row first. With dryRun, or when any row has a problem, nothing is saved and every problem is
   * listed (row numbers count the header as row 1, as in a spreadsheet). Otherwise all rows are saved together.
   */
  async import(raceCategoryId: string, dto: ResultImportDto, actor: ContentActor) {
    const race = await this.findRace(raceCategoryId);
    if (!race.isTimed) throw new BadRequestException(`${race.distance} is not a timed race, so it has no results.`);
    if (dto.rows.length === 0) throw new BadRequestException('The file has no result rows.');

    const regs = await this.prisma.runnerRegistration.findMany({
      where: { raceCategoryId },
      select: { id: true, registrationNumber: true, bibNumber: true, paymentStatus: true, gender: true, ageOnRaceDay: true, result: { select: { id: true } } },
    });
    const byNumber = new Map(regs.map((r) => [r.registrationNumber.toUpperCase(), r]));
    const byBib = new Map(regs.filter((r) => r.bibNumber).map((r) => [r.bibNumber!.toUpperCase(), r]));

    const problems: ImportProblem[] = [];
    const prepared: PreparedRow[] = [];
    const seen = new Map<string, number>();
    dto.rows.forEach((row, i) => {
      const line = i + 2;
      const fail = (message: string) => problems.push({ row: line, message });
      const reg = this.findRow(row, byNumber, byBib, race.distance, fail);
      if (!reg) return;
      if (!isPaid(reg.paymentStatus)) return fail(`${who(row)} has not paid, so cannot have a result.`);
      const earlier = seen.get(reg.id);
      if (earlier) return fail(`${who(row)} is also on row ${earlier}.`);
      seen.set(reg.id, line);

      const status = row.status.toUpperCase() as ResultStatus;
      if (!RESULT_STATUSES.includes(status)) return fail(`Status "${row.status}" is not one of ${RESULT_STATUSES.join(', ')}.`);
      const gun = parseRaceTime(row.gunTime);
      const net = parseRaceTime(row.netTime);
      if (Number.isNaN(gun)) return fail(`Gun time "${row.gunTime}" is not a time (use h:mm:ss).`);
      if (Number.isNaN(net)) return fail(`Net time "${row.netTime}" is not a time (use h:mm:ss).`);
      if (status === 'FINISHED' && gun === null && net === null) return fail('A finisher needs a gun time or a net time.');
      const ranks = [row.overallRank, row.genderRank, row.categoryRank].map(parseRank);
      if (ranks.some((r) => Number.isNaN(r))) return fail('Ranks must be whole numbers of 1 or more.');
      prepared.push({
        registrationId: reg.id,
        status,
        gunTimeSeconds: gun,
        netTimeSeconds: net,
        overallRank: dto.calculateRanks ? null : ranks[0],
        genderRank: dto.calculateRanks ? null : ranks[1],
        categoryRank: dto.calculateRanks ? null : ranks[2],
        ageCategory: row.ageCategory ?? ageCategoryFor(reg.gender, reg.ageOnRaceDay),
      });
    });

    const existing = new Set(regs.filter((r) => r.result).map((r) => r.id));
    const summary = {
      rows: dto.rows.length,
      valid: prepared.length,
      create: prepared.filter((p) => !existing.has(p.registrationId)).length,
      update: prepared.filter((p) => existing.has(p.registrationId)).length,
      problems: problems.length,
    };
    if (dto.dryRun || problems.length > 0) return { saved: false, summary, problems: problems.slice(0, 200) };

    const now = new Date();
    for (let i = 0; i < prepared.length; i += WRITE_CHUNK) {
      const chunk = prepared.slice(i, i + WRITE_CHUNK);
      await this.prisma.$transaction(
        chunk.map(({ registrationId, ...data }) =>
          this.prisma.raceResult.upsert({
            where: { registrationId },
            create: { registrationId, ...data, publishedAt: now },
            update: { ...data, publishedAt: now }, // splits already recorded are kept
          }),
        ),
      );
    }
    if (dto.calculateRanks) await this.recalculateRanks(raceCategoryId);
    await auditContent(this.prisma, actor, 'IMPORT_RESULTS', 'RACE_RESULTS', `Imported ${prepared.length} ${race.distance} results (${summary.create} new, ${summary.update} updated)`, raceCategoryId);
    return { saved: true, summary, problems: [] };
  }

  /** Overall, gender and age-group ranks from the times (chip time first). Fills missing age groups too. */
  async recalculateRanks(raceCategoryId: string, actor?: ContentActor) {
    const race = await this.findRace(raceCategoryId);
    const rows = await this.prisma.raceResult.findMany({
      where: { registration: { raceCategoryId } },
      select: { id: true, status: true, gunTimeSeconds: true, netTimeSeconds: true, ageCategory: true, overallRank: true, genderRank: true, categoryRank: true, registration: { select: { gender: true, ageOnRaceDay: true } } },
    });
    const withGroups = rows.map((r) => ({ ...r, ageCategory: r.ageCategory ?? ageCategoryFor(r.registration.gender, r.registration.ageOnRaceDay) }));
    const ranks = computeRanks(withGroups.map((r) => ({ id: r.id, status: r.status, gunTimeSeconds: r.gunTimeSeconds, netTimeSeconds: r.netTimeSeconds, gender: genderKey(r.registration.gender), ageCategory: r.ageCategory })));
    const changed = ranks.filter((rank, i) => {
      const r = withGroups[i];
      return r.overallRank !== rank.overallRank || r.genderRank !== rank.genderRank || r.categoryRank !== rank.categoryRank || rows[i].ageCategory !== r.ageCategory;
    });
    for (let i = 0; i < changed.length; i += WRITE_CHUNK) {
      await this.prisma.$transaction(
        changed.slice(i, i + WRITE_CHUNK).map((rank) => {
          const row = withGroups.find((r) => r.id === rank.id)!;
          return this.prisma.raceResult.update({
            where: { id: rank.id },
            data: { overallRank: rank.overallRank, genderRank: rank.genderRank, categoryRank: rank.categoryRank, ageCategory: row.ageCategory },
          });
        }),
      );
    }
    if (actor) await auditContent(this.prisma, actor, 'RECALCULATE_RANKS', 'RACE_RESULTS', `Recalculated ${race.distance} ranks (${changed.length} changed)`, raceCategoryId);
    return { updated: changed.length, ranked: ranks.filter((r) => r.overallRank !== null).length };
  }

  /** Add or correct one runner's result. */
  async upsertEntry(registrationNumber: string, dto: ResultEntryDto, actor: ContentActor) {
    const reg = await this.prisma.runnerRegistration.findUnique({
      where: { registrationNumber },
      select: { id: true, paymentStatus: true, gender: true, ageOnRaceDay: true, raceCategory: { select: { distance: true, isTimed: true } } },
    });
    if (!reg) throw new NotFoundException('Registration not found.');
    if (!reg.raceCategory.isTimed) throw new BadRequestException(`${reg.raceCategory.distance} is not a timed race, so it has no results.`);
    if (!isPaid(reg.paymentStatus)) throw new BadRequestException('This runner has not paid, so cannot have a result.');
    if (dto.status === 'FINISHED' && dto.gunTimeSeconds == null && dto.netTimeSeconds == null) throw new BadRequestException('A finisher needs a gun time or a net time.');
    const data = {
      status: dto.status,
      gunTimeSeconds: dto.gunTimeSeconds ?? null,
      netTimeSeconds: dto.netTimeSeconds ?? null,
      overallRank: dto.overallRank ?? null,
      genderRank: dto.genderRank ?? null,
      categoryRank: dto.categoryRank ?? null,
      ageCategory: dto.ageCategory ?? ageCategoryFor(reg.gender, reg.ageOnRaceDay),
      publishedAt: new Date(),
    };
    const saved = await this.prisma.raceResult.upsert({ where: { registrationId: reg.id }, create: { registrationId: reg.id, ...data }, update: data });
    await auditContent(this.prisma, actor, 'EDIT_RESULT', 'RACE_RESULT', `Saved result for ${registrationNumber} (${dto.status})`, saved.id);
    return saved;
  }

  async deleteEntry(registrationNumber: string, actor: ContentActor) {
    const reg = await this.prisma.runnerRegistration.findUnique({ where: { registrationNumber }, select: { id: true, result: { select: { id: true } } } });
    if (!reg?.result) throw new NotFoundException('This runner has no result.');
    await this.prisma.raceResult.delete({ where: { id: reg.result.id } });
    await auditContent(this.prisma, actor, 'DELETE_RESULT', 'RACE_RESULT', `Deleted result for ${registrationNumber}`, reg.result.id);
    return { success: true };
  }

  /** Publish (or take down) a race's results. The first publish can tell its runners their result is out. */
  async release(raceCategoryId: string, dto: ResultReleaseDto, actor: ContentActor) {
    const race = await this.findRace(raceCategoryId);
    const current = await this.prisma.resultRelease.findUnique({ where: { raceCategoryId } });
    if (dto.action === 'publish') {
      const count = await this.prisma.raceResult.count({ where: { registration: { raceCategoryId } } });
      if (count === 0) throw new BadRequestException('Import or enter results before publishing.');
    }
    const status = dto.action === 'publish' ? 'PUBLISHED' : 'HIDDEN';
    const firstPublish = dto.action === 'publish' && !current?.publishedAt;
    const release = await this.prisma.resultRelease.upsert({
      where: { raceCategoryId },
      create: { raceCategoryId, status, publishedAt: status === 'PUBLISHED' ? new Date() : null, publishedByEmail: actor.email, note: dto.note ?? null },
      update: {
        status,
        ...(status === 'PUBLISHED' ? { publishedAt: current?.publishedAt ?? new Date(), publishedByEmail: actor.email } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
      },
    });
    await auditContent(this.prisma, actor, dto.action === 'publish' ? 'PUBLISH_RESULTS' : 'UNPUBLISH_RESULTS', 'RACE_RESULTS', `${dto.action === 'publish' ? 'Published' : 'Took down'} ${race.distance} results`, raceCategoryId);

    if (firstPublish && dto.notifyRunners) {
      const runners = await this.prisma.runnerRegistration.findMany({ where: { raceCategoryId, result: { isNot: null } }, select: { userId: true } });
      const userIds = [...new Set(runners.map((r) => r.userId))];
      if (userIds.length > 0) {
        await this.notifications
          .notifyUsers({ userIds, category: 'RACE', title: `${race.title} results are out`, message: 'Your official time, ranks and finisher certificate are ready.', href: '/dashboard/runner/splits' })
          .catch((e) => this.logger.warn(`Could not notify runners about ${race.distance} results: ${(e as Error).message}`));
      }
    }
    return release;
  }

  private findRow(
    row: ResultImportRowDto,
    byNumber: Map<string, { id: string; registrationNumber: string; bibNumber: string | null; paymentStatus: string | null; gender: string; ageOnRaceDay: number }>,
    byBib: Map<string, { id: string; registrationNumber: string; bibNumber: string | null; paymentStatus: string | null; gender: string; ageOnRaceDay: number }>,
    distance: string,
    fail: (message: string) => void,
  ) {
    if (!row.registrationNumber && !row.bib) {
      fail('Give a bib number or a registration number.');
      return null;
    }
    const reg = (row.registrationNumber ? byNumber.get(row.registrationNumber.toUpperCase()) : undefined) ?? (row.bib ? byBib.get(row.bib.toUpperCase()) : undefined);
    if (!reg) fail(`${who(row)} is not registered for the ${distance} race.`);
    return reg ?? null;
  }

  private async findRace(id: string) {
    const race = await this.prisma.eventCategoryConfig.findUnique({ where: { id }, select: { id: true, distance: true, title: true, isTimed: true } });
    if (!race) throw new NotFoundException('Race not found.');
    return race;
  }
}

function who(row: ResultImportRowDto): string {
  return row.bib ? `Bib ${row.bib}` : `Registration ${row.registrationNumber}`;
}

function parseRank(v: string | undefined): number | null {
  if (v === undefined || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isInteger(n) && n >= 1 ? n : Number.NaN;
}

/** "Male" / "male" / "M" -> "M"; used only to group finishers for gender ranks. */
export function genderKey(gender: string | null | undefined): string | null {
  const g = (gender ?? '').trim().toUpperCase();
  return g.startsWith('M') ? 'M' : g.startsWith('F') ? 'F' : g ? 'X' : null;
}
