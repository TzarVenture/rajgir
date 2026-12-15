import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, type User } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { STAFF_ROLES } from '../../common/constants/roles';
import { ageOnRaceDay } from '../../common/constants/event';
import { PAYMENT_PENDING, isPaid } from '../../common/constants/payments';
import { IDENTITY_SELECT, UsersService, displayName, withIdentity } from '../users/users.service';
import { ChooseRaceDto, CreateRunnerAppealDto, CreateRunnerDto, RegisterRunnerWithAccountDto } from './dto/create-runner.dto';
import { AllotBibDto, AutoAllotBibsDto, BulkAllotBibsDto, KitCollectedDto, UpdateMedicalDto, UpdateRunnerProfileDto, UpsertResultDto } from './dto/runner-ops.dto';
import { quoteCategory } from './pricing';
import { findApprovedLateAppeal, reserveCategoryPlaces, type AppealApplicant } from './race-capacity';
import { registrationClosedMessage } from './registration-window';

/** A race category that takes entries right now. */
interface OpenCategory {
  id: string;
  distance: string;
  title: string;
  fee: number;
  minAge: number;
  isTimed: boolean;
}

/** The race part of an entry: which race, plus the optional extras priced with it. */
interface RaceChoice {
  categoryDistance: string;
  selectedAddons?: string[];
  couponCode?: string;
  estimatedFinishTime?: string;
}

/** A runner's personal details, stored the same way on a draft and on a registration. */
type RunnerDetails = Pick<
  Prisma.RunnerDraftUncheckedCreateInput,
  'gender' | 'bloodGroup' | 'tshirtSize' | 'bibName' | 'emergencyName' | 'emergencyRelation' | 'emergencyPhone' | 'medicalNotes' | 'city' | 'state' | 'pincode' | 'country' | 'runningClub'
> & { dateOfBirth: Date };

const RACE_CATEGORY_SELECT = { id: true, distance: true, title: true, isTimed: true, startTime: true, cutoffMinutes: true, minAge: true } satisfies Prisma.EventCategoryConfigSelect;
type RaceCategorySummary = Prisma.EventCategoryConfigGetPayload<{ select: typeof RACE_CATEGORY_SELECT }>;

/** What runner self-service reads return: the result, race category, and the identity from users. */
const RUNNER_READ_INCLUDE = {
  result: true,
  user: { select: IDENTITY_SELECT },
  raceCategory: { select: { ...RACE_CATEGORY_SELECT, resultRelease: { select: { status: true } } } },
} satisfies Prisma.RunnerRegistrationInclude;

/**
 * Results are entered and imported as a draft; a runner sees theirs (and their certificate unlocks) only once
 * staff publish that race's results. The release flag itself is not part of the response.
 */
function withReleasedResult<T extends { result: unknown; raceCategory: RaceCategorySummary & { resultRelease: { status: string } | null } }>(row: T) {
  const { resultRelease, ...raceCategory } = row.raceCategory;
  return { ...row, raceCategory, result: resultRelease?.status === 'PUBLISHED' ? row.result : null };
}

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
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * A race category that takes entries right now, or a clear reason why not. Final say is
   * reserveCategoryPlaces (inside the transaction, under the row lock); this check gives the runner
   * a precise message before anything is written.
   */
  private async openCategory(distance: string, applicant?: AppealApplicant): Promise<OpenCategory> {
    const cat = await this.prisma.eventCategoryConfig.findUnique({ where: { distance: distance.trim() } });
    if (!cat) throw new BadRequestException('This race category does not exist. Please choose another one.');
    const closedMsg = !cat.isActive
      ? `Registrations for ${cat.distance} are closed.`
      : registrationClosedMessage(cat.distance, cat);
    if (closedMsg) {
      const appealId = await findApprovedLateAppeal(this.prisma, cat.id, applicant);
      if (!appealId) throw new BadRequestException({ code: 'REGISTRATION_CLOSED', message: closedMsg });
    }
    return { id: cat.id, distance: cat.distance, title: cat.title, fee: cat.fee, minAge: cat.minAge, isTimed: cat.isTimed };
  }

  private generateRegistrationNumber(distance: string): string {
    const cleanDist = distance.replace(/[^0-9]/g, '');
    const prefix = cleanDist ? `${cleanDist}K` : 'OPEN';
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    return `RJG-2027-${prefix}-${randomSuffix}`;
  }

  /** The runner's personal details from the form, cleaned. The same fields live on a draft and on a registration. */
  private runnerDetails(dto: CreateRunnerDto): RunnerDetails {
    const dateOfBirth = new Date(dto.dateOfBirth);
    if (isNaN(dateOfBirth.getTime())) throw new BadRequestException('Invalid date of birth');
    if (!dto.waiverAgreed) throw new BadRequestException('You must accept the event waiver to register.');
    return {
      dateOfBirth,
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
    };
  }

  /** Either a race now (categoryDistance) or later (raceLater): never both, never neither. */
  private assertRaceChoice(dto: CreateRunnerDto) {
    if (dto.raceLater && dto.categoryDistance) {
      throw new BadRequestException('Choose a race now or choose it later, not both.');
    }
    if (!dto.raceLater && !dto.categoryDistance?.trim()) {
      throw new BadRequestException('Choose a race category, or choose to pick your race later.');
    }
  }

  /**
   * Everything a race entry needs besides the runner's details: the open category, the server-side
   * price and the minimum-age check against the date of birth. Used by every way of entering a race.
   */
  private async priceEntry(choice: RaceChoice, dateOfBirth: Date, applicant?: AppealApplicant) {
    const cat = await this.openCategory(choice.categoryDistance, applicant);
    const quote = quoteCategory(cat, choice.selectedAddons ?? [], choice.couponCode);
    const age = ageOnRaceDay(dateOfBirth);
    if (age < cat.minAge) {
      throw new BadRequestException(`Participants for ${cat.distance} must be at least ${cat.minAge} years old on race day.`);
    }
    const entry = {
      raceCategoryId: cat.id,
      baseFee: cat.fee,
      ageOnRaceDay: age,
      estimatedFinishTime: cat.isTimed ? choice.estimatedFinishTime || null : null,
      selectedAddons: quote.addons.map((a) => ({ id: a.id, title: a.title, price: a.price })),
      grossAmount: quote.gross,
      discountAmount: quote.discount,
      netAmount: quote.net,
      couponCode: quote.coupon,
      waiverAgreed: true,
      // Confirmed only after the gateway reports the payment (see PaymentsService.markOrderPaid).
      paymentStatus: PAYMENT_PENDING,
    };
    return { cat, entry };
  }

  /**
   * Runs `create` with a fresh random registration number, retrying when that number is already
   * taken. Any other unique clash goes to `onOtherClash` (or is rethrown).
   */
  private async withRegistrationNumber<T>(distance: string, create: (registrationNumber: string) => Promise<T>, onOtherClash?: () => never): Promise<T> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await create(this.generateRegistrationNumber(distance));
      } catch (error) {
        const clash = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!clash) throw error;
        if (!JSON.stringify(error.meta?.target ?? '').includes('registration_number')) {
          if (onOtherClash) onOtherClash();
          throw error;
        }
      }
    }
    throw new BadRequestException('We could not generate a registration number. Please try again.');
  }

  private entryResponse(
    user: User,
    record: { registrationNumber: string; bibName: string; paymentStatus: string | null; qrCodeToken: string | null; createdAt: Date },
    cat: OpenCategory,
  ) {
    return {
      success: true,
      raceLater: false,
      registrationNumber: record.registrationNumber as string | null,
      runnerName: displayName(user),
      bibName: record.bibName,
      distance: cat.distance as string | null,
      raceTitle: cat.title as string | null,
      email: user.email,
      paymentStatus: record.paymentStatus,
      qrToken: isPaid(record.paymentStatus) ? record.qrCodeToken : null,
      createdAt: record.createdAt,
    };
  }

  /** Details saved, race to be chosen later from the portal: no registration number, nothing to pay. */
  private draftResponse(user: User, draft: { bibName: string; createdAt: Date }): ReturnType<RunnersService['entryResponse']> {
    return {
      success: true,
      raceLater: true,
      registrationNumber: null,
      runnerName: displayName(user),
      bibName: draft.bibName,
      distance: null,
      raceTitle: null,
      email: user.email,
      paymentStatus: null,
      qrToken: null,
      createdAt: draft.createdAt,
    };
  }

  /**
   * Create the account and the runner registration (or, with raceLater, the runner draft) in one
   * transaction. Used by the staged sign-up flow, where the account does not exist yet.
   */
  async registerRunnerWithAccount(dto: RegisterRunnerWithAccountDto) {
    this.assertRaceChoice(dto.registration);
    const details = this.runnerDetails(dto.registration);
    const account = { ...dto.account, role: Role.RUNNER };

    if (dto.registration.raceLater) {
      const { user, profile: draft, session } = await this.users.createAccountAndRoleProfile(account, (tx, user) =>
        tx.runnerDraft.create({ data: { userId: user.id, ...details, waiverAgreed: true } }),
      );
      this.logger.log(`Runner saved details to choose a race later (user ${user.id})`);
      return { ...this.draftResponse(user, draft), session };
    }

    const applicant: AppealApplicant = { email: dto.account.email };
    const { cat, entry } = await this.priceEntry(dto.registration as RaceChoice, details.dateOfBirth, applicant);
    const { user, profile: record, session } = await this.withRegistrationNumber(cat.distance, (registrationNumber) =>
      this.users.createAccountAndRoleProfile(account, async (tx, user) => {
        await reserveCategoryPlaces(tx, cat.id, 1, new Date(), applicant);
        return tx.runnerRegistration.create({ data: { userId: user.id, registrationNumber, ...details, ...entry } });
      }),
    );
    this.logger.log(`Runner registered with account: ${record.registrationNumber} (user ${user.id})`);
    return { ...this.entryResponse(user, record, cat), session };
  }

  /**
   * Register the signed-in user as a runner: with a race (priced and placed now, then paid), or with
   * raceLater (details saved as a draft; the race is chosen later from the portal). Identity (name,
   * email, mobile) is the account's; price, age and role are all decided here, on the server.
   */
  async registerRunner(userId: string, dto: CreateRunnerDto) {
    this.assertRaceChoice(dto);
    const details = this.runnerDetails(dto);
    const alreadySubmitted = (): never => {
      throw new BadRequestException('You have already submitted this registration.');
    };

    if (dto.raceLater) {
      try {
        // Eligibility, the draft and the role change happen in one transaction (UsersService.createRoleProfile).
        const { profile: draft, user } = await this.users.createRoleProfile(userId, Role.RUNNER, 'ACTIVE', (tx) =>
          tx.runnerDraft.create({ data: { userId, ...details, waiverAgreed: true } }),
        );
        this.logger.log(`Runner saved details to choose a race later (user ${userId})`);
        return this.draftResponse(user, draft);
      } catch (error) {
        // Unique user_id: the same form was submitted twice at once.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') alreadySubmitted();
        throw error;
      }
    }

    const accountRow = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    const applicant: AppealApplicant = { userId, email: accountRow?.email };
    const { cat, entry } = await this.priceEntry(dto as RaceChoice, details.dateOfBirth, applicant);
    const { profile: record, user } = await this.withRegistrationNumber(
      cat.distance,
      (registrationNumber) =>
        this.users.createRoleProfile(userId, Role.RUNNER, 'ACTIVE', async (tx) => {
          await reserveCategoryPlaces(tx, cat.id, 1, new Date(), applicant);
          return tx.runnerRegistration.create({ data: { userId, registrationNumber, ...details, ...entry } });
        }),
      // Unique clash on user_id: a registration was saved in the meantime.
      alreadySubmitted,
    );
    this.logger.log(`Runner registered: ${record.registrationNumber} (user ${userId})`);
    await Promise.all([
      this.notifications.notifyUser({
        userId,
        category: 'RACE',
        title: `Race registered: ${cat.distance} ${cat.title}`,
        message: `Registration ${record.registrationNumber} created. Complete payment to confirm your spot.`,
        href: `/dashboard/runner?reg=${encodeURIComponent(record.registrationNumber)}`,
      }),
      this.notifications.notifyAdmins({
        category: 'RACE',
        title: `New runner registration: ${cat.distance}`,
        message: `${displayName(user)} registered for ${cat.distance} ${cat.title} (${record.registrationNumber}).`,
        href: '/admin/registrations',
      }),
    ]);
    return this.entryResponse(user, record, cat);
  }

  /**
   * A runner who chose to pick their race later enters a race from the portal. In one transaction:
   * the draft is removed (only one request can do that, so a double submit cannot create two
   * entries), a place is reserved under the category lock, and the registration is created from the
   * saved details. Payment then follows exactly as for any other registration.
   */
  async chooseRace(userId: string, dto: ChooseRaceDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        runnerDraft: true,
        runnerRegistrations: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.status === 'SUSPENDED') throw new ForbiddenException('This account is suspended. Please contact support.');

    const draft = user.runnerDraft;
    const latestReg = user.runnerRegistrations[0];
    if (!draft && !latestReg) throw new NotFoundException('Complete your runner registration first.');

    const sourceDetails = draft
      ? (() => {
          const { id: _id, userId: _owner, createdAt: _created, updatedAt: _updated, waiverAgreed: _waiver, ...rest } = draft;
          return rest;
        })()
      : {
          dateOfBirth: latestReg!.dateOfBirth,
          ageOnRaceDay: latestReg!.ageOnRaceDay,
          gender: latestReg!.gender,
          bibName: latestReg!.bibName,
          bloodGroup: latestReg!.bloodGroup,
          tshirtSize: latestReg!.tshirtSize,
          emergencyName: latestReg!.emergencyName,
          emergencyRelation: latestReg!.emergencyRelation,
          emergencyPhone: latestReg!.emergencyPhone,
          medicalNotes: latestReg!.medicalNotes,
          city: latestReg!.city,
          state: latestReg!.state,
          pincode: latestReg!.pincode,
          country: latestReg!.country,
          runningClub: latestReg!.runningClub,
        };

    const applicant: AppealApplicant = { userId, email: user.email };
    const { cat, entry } = await this.priceEntry(dto, sourceDetails.dateOfBirth, applicant);
    if (user.runnerRegistrations.some((r) => r.raceCategoryId === cat.id)) {
      throw new ConflictException({
        code: 'RACE_ALREADY_CHOSEN',
        message: `You are already registered for ${cat.distance}.`,
      });
    }

    const raceAlreadyChosen = (): never => {
      throw new ConflictException({ code: 'RACE_ALREADY_CHOSEN', message: `You are already registered for ${cat.distance}.` });
    };

    const record = await this.withRegistrationNumber(
      cat.distance,
      (registrationNumber) =>
        this.prisma.$transaction(async (tx) => {
          if (draft) {
            await tx.runnerDraft.deleteMany({ where: { userId } });
          }
          await reserveCategoryPlaces(tx, cat.id, 1, new Date(), applicant);
          return tx.runnerRegistration.create({
            data: { userId, registrationNumber, ...sourceDetails, ...entry },
          });
        }),
      raceAlreadyChosen,
    );
    this.logger.log(`Runner chose a race from the portal: ${record.registrationNumber} (user ${userId})`);
    await Promise.all([
      this.notifications.notifyUser({
        userId,
        category: 'RACE',
        title: `Race booked: ${cat.distance} ${cat.title}`,
        message: `Registration ${record.registrationNumber} is saved. Complete payment to confirm your entry.`,
        href: `/dashboard/runner?reg=${encodeURIComponent(record.registrationNumber)}`,
      }),
      this.notifications.notifyAdmins({
        category: 'RACE',
        title: `Runner booked race: ${cat.distance}`,
        message: `${displayName(user)} booked ${cat.distance} ${cat.title} (${record.registrationNumber}).`,
        href: '/admin/registrations',
      }),
    ]);
    return this.entryResponse(user, record, cat);
  }

  async revokeRace(userId: string, registrationNumber?: string) {
    // With several race entries, guessing "the newest" could revoke the wrong
    // (possibly paid) one, so the caller must say which entry it means.
    if (!registrationNumber && (await this.prisma.runnerRegistration.count({ where: { userId } })) > 1) {
      throw new BadRequestException('You have more than one race entry. Choose which one to revoke.');
    }
    const reg = registrationNumber
      ? await this.prisma.runnerRegistration.findFirst({
          where: { userId, registrationNumber },
          include: { result: { select: { id: true } } },
        })
      : await this.prisma.runnerRegistration.findFirst({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          include: { result: { select: { id: true } } },
        });
    if (!reg) {
      throw new NotFoundException('No active race registration found to revoke.');
    }
    if (reg.kitCollectedAt) {
      throw new BadRequestException('Cannot revoke your race category after the race kit has been collected.');
    }
    if (reg.result) {
      throw new BadRequestException('Cannot revoke your race category after an official result has been recorded.');
    }

    const totalCount = await this.prisma.runnerRegistration.count({ where: { userId } });
    const draftData = {
      dateOfBirth: reg.dateOfBirth,
      gender: reg.gender,
      bibName: reg.bibName,
      bloodGroup: reg.bloodGroup,
      tshirtSize: reg.tshirtSize,
      emergencyName: reg.emergencyName,
      emergencyRelation: reg.emergencyRelation,
      emergencyPhone: reg.emergencyPhone,
      medicalNotes: reg.medicalNotes,
      city: reg.city,
      state: reg.state,
      pincode: reg.pincode,
      country: reg.country,
      runningClub: reg.runningClub,
      waiverAgreed: reg.waiverAgreed,
    };

    await this.prisma.$transaction(async (tx) => {
      if (totalCount <= 1) {
        await tx.runnerDraft.upsert({
          where: { userId },
          create: { userId, ...draftData },
          update: draftData,
        });
      }
      await tx.runnerRegistration.delete({ where: { id: reg.id } });
    });

    this.logger.log(`Runner revoked race registration ${reg.registrationNumber} (user ${userId})`);
    await Promise.all([
      this.notifications.notifyUser({
        userId,
        category: 'RACE',
        title: `Race entry revoked (${reg.registrationNumber})`,
        message: 'Your race entry was revoked. You can select another race category from your dashboard.',
        href: '/dashboard/runner/race',
      }),
      this.notifications.notifyAdmins({
        category: 'RACE',
        title: `Runner revoked race: ${reg.registrationNumber}`,
        message: `Registration ${reg.registrationNumber} was revoked by the runner.`,
        href: '/admin/registrations',
      }),
    ]);
    return { success: true };
  }

  /** Submit a late-entry appeal for a closed race category (signed-in runner or staged applicant). */
  async submitLateAppeal(dto: CreateRunnerAppealDto, signedInUserId?: string) {
    const category = await this.prisma.eventCategoryConfig.findUnique({ where: { id: dto.categoryId } });
    if (!category) throw new NotFoundException('Race category not found.');

    const closedMsg = !category.isActive
      ? `Registrations for ${category.distance} are closed.`
      : registrationClosedMessage(category.distance, category);
    if (!closedMsg) {
      throw new BadRequestException(`${category.distance} is currently open for registration—no appeal is needed.`);
    }

    let email = dto.email?.trim().toLowerCase() ?? '';
    let fullName = dto.fullName?.trim() ?? '';
    let phone = dto.phone?.trim() || null;

    if (signedInUserId) {
      const u = await this.prisma.user.findUnique({
        where: { id: signedInUserId },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          runnerRegistrations: { select: { id: true, raceCategoryId: true } },
        },
      });
      if (!u) throw new NotFoundException('User not found.');
      if (u.runnerRegistrations.some((r) => r.raceCategoryId === category.id)) {
        throw new ConflictException(`You are already registered for ${category.distance}.`);
      }
      email = u.email.toLowerCase();
      fullName = `${u.firstName} ${u.lastName}`.trim();
      phone = u.phone ?? phone;
    }

    if (!email || !fullName) {
      throw new BadRequestException('Name and email address are required to submit a late-entry appeal.');
    }

    const existing = await this.prisma.runnerLateAppeal.findFirst({
      where: {
        categoryId: category.id,
        OR: [...(signedInUserId ? [{ userId: signedInUserId }] : []), { email }],
        status: { in: ['PENDING', 'APPROVED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing?.status === 'PENDING') {
      throw new ConflictException(`You already have a pending appeal for ${category.distance}.`);
    }
    if (existing?.status === 'APPROVED' && existing.expiresAt && existing.expiresAt > new Date()) {
      throw new ConflictException(`Your late-entry appeal for ${category.distance} is already approved.`);
    }

    const appeal = await this.prisma.runnerLateAppeal.create({
      data: {
        userId: signedInUserId ?? null,
        email,
        fullName,
        phone,
        categoryId: category.id,
        reason: dto.reason.trim(),
        status: 'PENDING',
      },
      include: { category: { select: { id: true, distance: true, title: true } } },
    });

    this.logger.log(`Runner late appeal submitted for ${category.distance} by ${email}`);
    return appeal;
  }

  async getLateAppeals(params: { userId?: string; email?: string }) {
    const filters: Prisma.RunnerLateAppealWhereInput[] = [];
    if (params.userId) filters.push({ userId: params.userId });
    const email = params.email?.trim().toLowerCase();
    if (email) filters.push({ email });
    if (filters.length === 0) return [];

    return this.prisma.runnerLateAppeal.findMany({
      where: { OR: filters },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        categoryId: true,
        reason: true,
        status: true,
        adminNote: true,
        expiresAt: true,
        createdAt: true,
        category: { select: { id: true, distance: true, title: true } },
      },
    });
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

  /** The signed-in runner's own registration(s) with result (if published) and identity. */
  async getMine(userId: string, registrationNumber?: string) {
    const rows = await this.prisma.runnerRegistration.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: RUNNER_READ_INCLUDE,
    });
    if (rows.length === 0) {
      const draft = await this.prisma.runnerDraft.findUnique({ where: { userId }, select: { id: true } });
      if (draft) throw new NotFoundException({ code: 'RACE_NOT_CHOSEN', message: 'You have not chosen your race yet.' });
      throw new NotFoundException('You do not have a runner registration.');
    }
    const active = (registrationNumber ? rows.find((r) => r.registrationNumber === registrationNumber) : undefined) ?? rows[0];
    const mapped = rows.map((r) => withIdentity(withRaceCategory(hideQrUntilPaid(withReleasedResult(r)))));
    const primary = withIdentity(withRaceCategory(hideQrUntilPaid(withReleasedResult(active))));
    return { ...primary, registrations: mapped };
  }

  /** The signed-in runner's saved details while their race is not chosen yet (see RunnerDraft). */
  private async findDraftOrThrow(userId: string) {
    const draft = await this.prisma.runnerDraft.findUnique({ where: { userId } });
    if (!draft) throw new NotFoundException('You do not have a runner registration.');
    return draft;
  }

  private draftView(draft: Prisma.RunnerDraftGetPayload<{ include: { user: { select: typeof IDENTITY_SELECT } } }>) {
    return { ...withIdentity(draft), raceChosen: false as const };
  }

  /** Runner updates their emergency contact and medical details (shown to race medical staff). */
  async updateMedical(userId: string, dto: UpdateMedicalDto) {
    const medical = {
      emergencyName: dto.emergencyName.trim(),
      emergencyRelation: dto.emergencyRelation.trim(),
      emergencyPhone: dto.emergencyPhone.trim(),
      bloodGroup: dto.bloodGroup,
      medicalNotes: dto.medicalNotes?.trim() || null,
    };
    const existing = await this.prisma.runnerRegistration.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
    if (!existing) {
      // Race not chosen yet: the details live on the draft and move to the registration later.
      await this.findDraftOrThrow(userId);
      const draft = await this.prisma.runnerDraft.update({ where: { userId }, data: medical, include: { user: { select: IDENTITY_SELECT } } });
      return this.draftView(draft);
    }

    await this.prisma.runnerRegistration.updateMany({
      where: { userId },
      data: { ...medical, medicalUpdatedAt: new Date() },
    });
    this.logger.log(`Medical profile updated for runner user ${userId}`);
    return this.getMine(userId);
  }

  /**
   * Runner updates their athlete profile. Name and mobile are identity, so they are written to the
   * users row (the single source of truth); bib name, T-shirt and address stay on the registration.
   * Both writes are one transaction.
   */
  async updateProfile(userId: string, dto: UpdateRunnerProfileDto) {
    const profile = {
      bibName: dto.bibName.toUpperCase().trim(),
      tshirtSize: dto.tshirtSize,
      city: dto.city.trim(),
      state: dto.state.trim(),
      pincode: dto.pincode.trim(),
      country: dto.country?.trim() || 'India',
      runningClub: dto.runningClub?.trim() || null,
    };
    const identity = { firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone };
    const existing = await this.prisma.runnerRegistration.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
    if (!existing) {
      // Race not chosen yet: update the saved details on the draft.
      await this.findDraftOrThrow(userId);
      const draft = await this.prisma.$transaction(async (tx) => {
        await this.users.updateIdentity(userId, identity, tx);
        return tx.runnerDraft.update({ where: { userId }, data: profile, include: { user: { select: IDENTITY_SELECT } } });
      });
      return this.draftView(draft);
    }

    // Address and club describe the person, so every entry gets them. The bib name is printed
    // once a bib number is allotted, and the T-shirt is handed over with the kit: those entries
    // keep what they had. Asking to change the printed name of the shown entry is an error,
    // not a silent no-op.
    const { bibName, tshirtSize, ...personal } = profile;
    if (existing.bibNumber && bibName !== existing.bibName) {
      throw new BadRequestException('Your bib is already printed, so the bib name can no longer change.');
    }
    if (existing.kitCollectedAt && tshirtSize !== existing.tshirtSize) {
      throw new BadRequestException('Your race kit has been collected, so the T-shirt size can no longer change.');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.users.updateIdentity(userId, identity, tx);
      await tx.runnerRegistration.updateMany({ where: { userId }, data: personal });
      await tx.runnerRegistration.updateMany({ where: { userId, bibNumber: null, kitCollectedAt: null }, data: { bibName } });
      await tx.runnerRegistration.updateMany({ where: { userId, kitCollectedAt: null }, data: { tshirtSize } });
    });

    this.logger.log(`Runner profile updated for user ${userId}`);
    return this.getMine(userId);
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
