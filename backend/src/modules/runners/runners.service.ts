import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { STAFF_ROLES } from '../../common/constants/roles';
import { ageOnRaceDay } from '../../common/constants/event';
import { PAYMENT_PENDING, isPaid } from '../../common/constants/payments';
import { IDENTITY_SELECT, UsersService, displayName, withIdentity } from '../users/users.service';
import { CreateRunnerDto, RegisterRunnerWithAccountDto } from './dto/create-runner.dto';
import { AllotBibDto, AutoAllotBibsDto, BulkAllotBibsDto, KitCollectedDto, UpdateMedicalDto, UpdateRunnerProfileDto, UpsertResultDto } from './dto/runner-ops.dto';
import { quoteCategory } from './pricing';
import { reserveCategoryPlaces } from './race-capacity';

const RACE_CATEGORY_SELECT = { id: true, distance: true, title: true, isTimed: true, startTime: true, cutoffMinutes: true, minAge: true } satisfies Prisma.EventCategoryConfigSelect;
type RaceCategorySummary = Prisma.EventCategoryConfigGetPayload<{ select: typeof RACE_CATEGORY_SELECT }>;

/** What runner self-service reads return: the published result, race category, and the identity from users. */
const RUNNER_READ_INCLUDE = {
  result: true,
  user: { select: IDENTITY_SELECT },
  raceCategory: { select: RACE_CATEGORY_SELECT },
} satisfies Prisma.RunnerRegistrationInclude;

function withRaceCategory<T extends { raceCategory: RaceCategorySummary }>(row: T): T & { distance: string; raceTitle: string } {
  return { ...row, distance: row.raceCategory.distance, raceTitle: row.raceCategory.title };
}

/** The QR / check-in token is only handed out once the registration is paid. */
function hideQrUntilPaid<T extends { paymentStatus: string | null; qrCodeToken: string | null }>(row: T): T {
  return isPaid(row.paymentStatus) ? row : { ...row, qrCodeToken: null };
}

@Injectable()
export class RunnersService {
  private readonly logger = new Logger(RunnersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  private async resolveCategory(distance: string) {
    const dbCat = await this.prisma.eventCategoryConfig.findUnique({ where: { distance: distance.trim() } });
    if (dbCat) {
      if (!dbCat.isActive) return null;
      return {
        id: dbCat.id,
        distance: dbCat.distance,
        title: dbCat.title,
        fee: dbCat.fee,
        minAge: dbCat.minAge,
        isTimed: dbCat.isTimed,
      };
    }
    return null;
  }

  private generateRegistrationNumber(distance: string): string {
    const cleanDist = distance.replace(/[^0-9]/g, '');
    const prefix = cleanDist ? `${cleanDist}K` : 'OPEN';
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    return `RJG-2027-${prefix}-${randomSuffix}`;
  }

  /** Atomically create account and runner registration in a single database transaction. */
  async registerRunnerWithAccount(dto: RegisterRunnerWithAccountDto) {
    const cat = await this.resolveCategory(dto.registration.categoryDistance);
    if (!cat) throw new BadRequestException('Invalid or inactive race category selected.');
    const quote = quoteCategory(cat, dto.registration.selectedAddons ?? [], dto.registration.couponCode);

    const parsedDob = new Date(dto.registration.dateOfBirth);
    if (isNaN(parsedDob.getTime())) throw new BadRequestException('Invalid date of birth');

    const age = ageOnRaceDay(parsedDob);
    if (age < quote.category.minAge) {
      throw new BadRequestException(
        `Participants for ${quote.category.distance} must be at least ${quote.category.minAge} years old on race day.`,
      );
    }
    if (!dto.registration.waiverAgreed) throw new BadRequestException('You must accept the event waiver to register.');

    for (let attempt = 0; attempt < 5; attempt++) {
      const registrationNumber = this.generateRegistrationNumber(quote.category.distance);
      try {
        const { user, profile: record, session } = await this.users.createAccountAndRoleProfile(
          { ...dto.account, role: Role.RUNNER },
          async (tx, user) => {
            await reserveCategoryPlaces(tx, cat.id);
            return tx.runnerRegistration.create({
              data: {
                userId: user.id,
                registrationNumber,
                raceCategoryId: cat.id,
                baseFee: quote.category.fee,
                dateOfBirth: parsedDob,
                ageOnRaceDay: age,
                gender: dto.registration.gender,
                bloodGroup: dto.registration.bloodGroup,
                tshirtSize: dto.registration.tshirtSize,
                bibName: dto.registration.bibName.toUpperCase().trim(),
                emergencyName: dto.registration.emergencyName.trim(),
                emergencyRelation: dto.registration.emergencyRelation,
                emergencyPhone: dto.registration.emergencyPhone.trim(),
                medicalNotes: dto.registration.medicalNotes?.trim() || null,
                city: dto.registration.city.trim(),
                state: dto.registration.state.trim(),
                pincode: dto.registration.pincode.trim(),
                country: dto.registration.country?.trim() || 'India',
                runningClub: dto.registration.runningClub?.trim() || null,
                estimatedFinishTime: cat.isTimed ? dto.registration.estimatedFinishTime || null : null,
                selectedAddons: quote.addons.map((a) => ({ id: a.id, title: a.title, price: a.price })),
                grossAmount: quote.gross,
                discountAmount: quote.discount,
                netAmount: quote.net,
                couponCode: quote.coupon,
                waiverAgreed: true,
                paymentStatus: PAYMENT_PENDING,
              },
            });
          },
        );

        this.logger.log(`Runner registered with account: ${record.registrationNumber} (user ${user.id})`);
        return {
          success: true,
          registrationNumber: record.registrationNumber,
          runnerName: displayName(user),
          bibName: record.bibName,
          distance: cat.distance,
          raceTitle: cat.title,
          email: user.email,
          paymentStatus: record.paymentStatus,
          qrToken: isPaid(record.paymentStatus) ? record.qrCodeToken : null,
          createdAt: record.createdAt,
          session,
        };
      } catch (error) {
        const clash = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!clash) throw error;
      }
    }
    throw new BadRequestException('Could not allocate a unique registration number. Please try again.');
  }

  /** Register the signed-in user as a runner. Price, age and role are all decided here, on the server. */
  async registerRunner(userId: string, dto: CreateRunnerDto) {
    // Identity (name, email, mobile) is the signed-in user's; eligibility, the profile and the role
    // change happen in one transaction (UsersService.createRoleProfile).
    const cat = await this.resolveCategory(dto.categoryDistance);
    if (!cat) throw new BadRequestException('Invalid or inactive race category selected.');
    const quote = quoteCategory(cat, dto.selectedAddons ?? [], dto.couponCode);

    const parsedDob = new Date(dto.dateOfBirth);
    if (isNaN(parsedDob.getTime())) throw new BadRequestException('Invalid date of birth');

    const age = ageOnRaceDay(parsedDob);
    if (age < quote.category.minAge) {
      throw new BadRequestException(
        `Participants for ${quote.category.distance} must be at least ${quote.category.minAge} years old on race day.`,
      );
    }
    if (!dto.waiverAgreed) throw new BadRequestException('You must accept the event waiver to register.');

    // Registration numbers are random; retry on the (rare) clash.
    for (let attempt = 0; attempt < 5; attempt++) {
      const registrationNumber = this.generateRegistrationNumber(quote.category.distance);
      try {
        const { profile: record, user } = await this.users.createRoleProfile(userId, Role.RUNNER, 'ACTIVE', async (tx) => {
          await reserveCategoryPlaces(tx, cat.id);
          return tx.runnerRegistration.create({
            data: {
              userId,
              registrationNumber,
              raceCategoryId: cat.id,
              baseFee: quote.category.fee,
              dateOfBirth: parsedDob,
              ageOnRaceDay: age,
              gender: dto.gender,
              bloodGroup: dto.bloodGroup,
              tshirtSize: dto.tshirtSize,
              bibName: dto.bibName.toUpperCase().trim(),
              emergencyName: dto.emergencyName.trim(),
              emergencyRelation: dto.emergencyRelation,
              emergencyPhone: dto.emergencyPhone.trim(),
              medicalNotes: dto.medicalNotes?.trim() || null,
              city: dto.city.trim(),
              state: dto.state.trim(),
              pincode: dto.pincode.trim(),
              country: dto.country?.trim() || 'India',
              runningClub: dto.runningClub?.trim() || null,
              estimatedFinishTime: cat.isTimed ? dto.estimatedFinishTime || null : null,
              selectedAddons: quote.addons.map((a) => ({ id: a.id, title: a.title, price: a.price })),
              grossAmount: quote.gross,
              discountAmount: quote.discount,
              netAmount: quote.net,
              couponCode: quote.coupon,
              waiverAgreed: true,
              // Confirmed only after the gateway reports the payment (see PaymentsService.markOrderPaid).
              paymentStatus: PAYMENT_PENDING,
            },
          });
        });

        this.logger.log(`Runner registered: ${record.registrationNumber} (user ${userId})`);
        return {
          success: true,
          registrationNumber: record.registrationNumber,
          runnerName: displayName(user),
          bibName: record.bibName,
          distance: cat.distance,
          raceTitle: cat.title,
          email: user.email,
          paymentStatus: record.paymentStatus,
          qrToken: isPaid(record.paymentStatus) ? record.qrCodeToken : null,
          createdAt: record.createdAt,
        };
      } catch (error) {
        const clash = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!clash) throw error;
        const target = JSON.stringify(error.meta?.target ?? '');
        if (!target.includes('registration_number')) {
          // Unique clash on user_id: a registration was saved in the meantime.
          throw new BadRequestException('You have already submitted this registration.');
        }
      }
    }
    throw new BadRequestException('We could not generate a registration number. Please try again.');
  }

  /**
   * A registration can be read by its owner or by staff. Responses are read models: the registration's
   * own fields plus the runner's identity (firstName, lastName, fullName, email, phone) joined from users.
   */
  async getRegistrationByNumber(registrationNumber: string, requester: { id: string; role: Role | null }) {
    const record = await this.prisma.runnerRegistration.findUnique({
      where: { registrationNumber },
      include: { user: { select: IDENTITY_SELECT }, raceCategory: { select: RACE_CATEGORY_SELECT } },
    });
    if (!record) throw new NotFoundException('Registration not found');

    const isOwner = record.userId === requester.id;
    const isStaff = requester.role ? STAFF_ROLES.includes(requester.role) : false;
    if (!isOwner && !isStaff) throw new ForbiddenException('You do not have access to this registration.');
    return withIdentity(withRaceCategory(hideQrUntilPaid(record)));
  }

  /** The signed-in runner's own registration with its result (if published) and identity. */
  async getMine(userId: string) {
    const record = await this.prisma.runnerRegistration.findUnique({ where: { userId }, include: RUNNER_READ_INCLUDE });
    if (!record) throw new NotFoundException('You do not have a runner registration.');
    return withIdentity(withRaceCategory(hideQrUntilPaid(record)));
  }

  /** Runner updates their emergency contact and medical details (shown to race medical staff). */
  async updateMedical(userId: string, dto: UpdateMedicalDto) {
    const existing = await this.prisma.runnerRegistration.findUnique({ where: { userId } });
    if (!existing) throw new NotFoundException('You do not have a runner registration.');

    const updated = await this.prisma.runnerRegistration.update({
      where: { userId },
      data: {
        emergencyName: dto.emergencyName.trim(),
        emergencyRelation: dto.emergencyRelation.trim(),
        emergencyPhone: dto.emergencyPhone.trim(),
        bloodGroup: dto.bloodGroup,
        medicalNotes: dto.medicalNotes?.trim() || null,
        medicalUpdatedAt: new Date(),
      },
      include: RUNNER_READ_INCLUDE,
    });
    this.logger.log(`Medical profile updated: ${updated.registrationNumber}`);
    return withIdentity(withRaceCategory(hideQrUntilPaid(updated)));
  }

  /**
   * Runner updates their athlete profile. Name and mobile are identity, so they are written to the
   * users row (the single source of truth); bib name, T-shirt and address stay on the registration.
   * Both writes are one transaction.
   */
  async updateProfile(userId: string, dto: UpdateRunnerProfileDto) {
    const existing = await this.prisma.runnerRegistration.findUnique({ where: { userId } });
    if (!existing) throw new NotFoundException('You do not have a runner registration.');

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.users.updateIdentity(userId, { firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone }, tx);
      return tx.runnerRegistration.update({
        where: { userId },
        data: {
          bibName: dto.bibName.toUpperCase().trim(),
          tshirtSize: dto.tshirtSize,
          city: dto.city.trim(),
          state: dto.state.trim(),
          pincode: dto.pincode.trim(),
          country: dto.country?.trim() || 'India',
          runningClub: dto.runningClub?.trim() || null,
        },
        include: RUNNER_READ_INCLUDE,
      });
    });

    this.logger.log(`Runner profile updated: ${updated.registrationNumber}`);
    return withIdentity(withRaceCategory(hideQrUntilPaid(updated)));
  }

  // ---------- Staff operations ----------

  private async findByNumberOrThrow(registrationNumber: string) {
    const record = await this.prisma.runnerRegistration.findUnique({
      where: { registrationNumber },
      include: { raceCategory: { select: RACE_CATEGORY_SELECT } },
    });
    if (!record) throw new NotFoundException('Registration not found');
    return record;
  }

  /** Bibs and kits only go to registrations whose payment is confirmed. */
  private assertPaid(record: { paymentStatus: string | null }) {
    if (!isPaid(record.paymentStatus)) throw new BadRequestException('Payment is pending for this registration.');
  }

  async allotBib(registrationNumber: string, dto: AllotBibDto) {
    this.assertPaid(await this.findByNumberOrThrow(registrationNumber));
    try {
      return await this.prisma.runnerRegistration.update({
        where: { registrationNumber },
        data: { bibNumber: dto.bibNumber.toUpperCase().trim() },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This bib number is already allotted to another runner.');
      }
      throw error;
    }
  }

  private defaultBibStart(distance: string): number {
    const d = distance.toUpperCase();
    if (d.includes('42')) return 42001;
    if (d.includes('21')) return 21001;
    if (d.includes('10')) return 10001;
    if (d.includes('5')) return 5001;
    if (d.includes('3')) return 3001;
    return 1001;
  }

  async autoAllotBibs(dto: AutoAllotBibsDto) {
    const distanceFilter = dto.distance?.trim() || undefined;
    const unassigned = await this.prisma.runnerRegistration.findMany({
      where: {
        bibNumber: null,
        paymentStatus: 'CONFIRMED',
        ...(distanceFilter ? { raceCategory: { distance: distanceFilter } } : {}),
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, registrationNumber: true, raceCategory: { select: { distance: true } } },
    });

    if (unassigned.length === 0) {
      return { assignedCount: 0, assignments: [] as Array<{ registrationNumber: string; bibNumber: string }> };
    }

    const existingRows = await this.prisma.runnerRegistration.findMany({
      where: { bibNumber: { not: null } },
      select: { bibNumber: true },
    });
    const usedBibs = new Set(existingRows.map((r) => (r.bibNumber ?? '').toUpperCase()));

    const nextCursorByDistance = new Map<string, number>();
    const assignments: Array<{ id: string; registrationNumber: string; bibNumber: string }> = [];

    for (const runner of unassigned) {
      const dist = runner.raceCategory.distance;
      const defaultStart = this.defaultBibStart(dist);
      let cursor = nextCursorByDistance.get(dist) ?? (dto.startFrom && distanceFilter ? dto.startFrom : defaultStart);
      while (usedBibs.has(String(cursor))) {
        cursor += 1;
      }
      const bibNumber = String(cursor);
      usedBibs.add(bibNumber);
      nextCursorByDistance.set(dist, cursor + 1);
      assignments.push({
        id: runner.id,
        registrationNumber: runner.registrationNumber,
        bibNumber,
      });
    }

    await this.prisma.$transaction(
      assignments.map((a) =>
        this.prisma.runnerRegistration.update({
          where: { id: a.id },
          data: { bibNumber: a.bibNumber },
        }),
      ),
    );

    this.logger.log(`Auto-allotted ${assignments.length} bib numbers.`);
    return {
      assignedCount: assignments.length,
      assignments: assignments.map(({ registrationNumber, bibNumber }) => ({
        registrationNumber,
        bibNumber,
      })),
    };
  }

  async bulkAllotBibs(dto: BulkAllotBibsDto) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('No bib rows provided.');
    }

    const normalized = dto.items.map((item) => ({
      registrationNumber: item.registrationNumber.trim(),
      bibNumber: item.bibNumber.toUpperCase().trim(),
    }));

    const regNumbers = normalized.map((i) => i.registrationNumber);
    const matchingRunners = await this.prisma.runnerRegistration.findMany({
      where: { registrationNumber: { in: regNumbers } },
      select: { id: true, registrationNumber: true, bibNumber: true, paymentStatus: true },
    });
    const byReg = new Map(matchingRunners.map((r) => [r.registrationNumber, r]));

    const existingBibOwners = await this.prisma.runnerRegistration.findMany({
      where: { bibNumber: { not: null } },
      select: { registrationNumber: true, bibNumber: true },
    });
    const bibOwnerMap = new Map(existingBibOwners.map((r) => [(r.bibNumber ?? '').toUpperCase(), r.registrationNumber]));
    const payloadBibSeen = new Set<string>();

    const updates: Array<{ id: string; registrationNumber: string; bibNumber: string }> = [];
    const skipped: Array<{ registrationNumber: string; reason: string }> = [];

    for (const item of normalized) {
      const runner = byReg.get(item.registrationNumber);
      if (!runner) {
        skipped.push({ registrationNumber: item.registrationNumber, reason: 'Registration not found' });
        continue;
      }
      if (!isPaid(runner.paymentStatus)) {
        skipped.push({ registrationNumber: item.registrationNumber, reason: 'Payment pending' });
        continue;
      }
      if (payloadBibSeen.has(item.bibNumber)) {
        skipped.push({ registrationNumber: item.registrationNumber, reason: `Duplicate bib #${item.bibNumber} in upload` });
        continue;
      }
      const currentOwner = bibOwnerMap.get(item.bibNumber);
      if (currentOwner && currentOwner !== item.registrationNumber) {
        skipped.push({ registrationNumber: item.registrationNumber, reason: `Bib #${item.bibNumber} already assigned to ${currentOwner}` });
        continue;
      }
      payloadBibSeen.add(item.bibNumber);
      updates.push({
        id: runner.id,
        registrationNumber: item.registrationNumber,
        bibNumber: item.bibNumber,
      });
    }

    if (updates.length > 0) {
      await this.prisma.$transaction(
        updates.map((u) =>
          this.prisma.runnerRegistration.update({
            where: { id: u.id },
            data: { bibNumber: u.bibNumber },
          }),
        ),
      );
    }

    this.logger.log(`Bulk allotted ${updates.length} bibs (${skipped.length} skipped).`);
    return {
      updatedCount: updates.length,
      skippedCount: skipped.length,
      assignments: updates.map(({ registrationNumber, bibNumber }) => ({
        registrationNumber,
        bibNumber,
      })),
      skipped,
    };
  }

  async markKitCollected(registrationNumber: string, dto: KitCollectedDto) {
    const record = await this.findByNumberOrThrow(registrationNumber);
    this.assertPaid(record);
    if (record.kitCollectedAt) throw new ConflictException('Kit was already collected for this registration.');
    return this.prisma.runnerRegistration.update({
      where: { registrationNumber },
      data: { kitCollectedAt: new Date(), kitCollectedBy: dto.collectedBy?.trim() || 'SELF' },
    });
  }

  async undoKitCollected(registrationNumber: string) {
    await this.findByNumberOrThrow(registrationNumber);
    return this.prisma.runnerRegistration.update({
      where: { registrationNumber },
      data: { kitCollectedAt: null, kitCollectedBy: null },
    });
  }

  async upsertResult(registrationNumber: string, dto: UpsertResultDto) {
    const record = await this.findByNumberOrThrow(registrationNumber);
    if (!record.raceCategory.isTimed) {
      throw new BadRequestException(`${record.raceCategory.distance} is a non-timed category; results are not published.`);
    }
    const splits = [...(dto.splits ?? [])].sort((a, b) => a.distanceKm - b.distanceKm);
    const data = {
      status: dto.status,
      gunTimeSeconds: dto.gunTimeSeconds ?? null,
      netTimeSeconds: dto.netTimeSeconds ?? null,
      overallRank: dto.overallRank ?? null,
      genderRank: dto.genderRank ?? null,
      categoryRank: dto.categoryRank ?? null,
      ageCategory: dto.ageCategory ?? null,
      splits: splits.map((s) => ({ label: s.label, distanceKm: s.distanceKm, elapsedSeconds: s.elapsedSeconds })),
      publishedAt: new Date(),
    };
    return this.prisma.raceResult.upsert({
      where: { registrationId: record.id },
      create: { registrationId: record.id, ...data },
      update: data,
    });
  }

  async listRunners(limit = 50, offset = 0) {
    const [total, rows] = await Promise.all([
      this.prisma.runnerRegistration.count(),
      this.prisma.runnerRegistration.findMany({
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: IDENTITY_SELECT }, raceCategory: { select: RACE_CATEGORY_SELECT } },
      }),
    ]);
    const runners = rows.map((r) => withIdentity(withRaceCategory(r)));
    return { total, count: runners.length, runners };
  }
}
