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
import { isBibPrintCutoffPassed } from '../../common/constants/event-settings';
import { PAYMENT_CONFIRMED, isPaid } from '../../common/constants/payments';
import { IDENTITY_SELECT, UsersService, displayName, withIdentity } from '../users/users.service';
import { ChooseRaceDto, CreateRunnerAppealDto, CreateRunnerDto, RegisterRunnerWithAccountDto } from './dto/create-runner.dto';
import { AllotBibDto, BulkAllotBibsDto, KitCollectedDto, UpdateMedicalDto, UpdateRunnerProfileDto, UpsertResultDto } from './dto/runner-ops.dto';
import { quoteCategory } from './pricing';
import { assertCategoryOpen, type AppealApplicant } from './race-capacity';
import { registrationClosedMessage } from './registration-window';
import { BibsService } from '../bibs/bibs.service';

/** A race category that takes entries right now. */
interface OpenCategory {
  id: string;
  distance: string;
  title: string;
  fee: number;
  minAge: number;
  isTimed: boolean;
  /** The late-entry pass that lets this runner in after the deadline, if any. */
  lateAppealId: string | null;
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
    private readonly bibs: BibsService,
  ) {}

  /** A race category that takes entries right now, or a clear reason why not. */
  private async openCategory(distance: string, applicant?: AppealApplicant): Promise<OpenCategory> {
    const cat = await this.prisma.eventCategoryConfig.findUnique({ where: { distance: distance.trim() } });
    if (!cat) throw new BadRequestException('This race category does not exist. Please choose another one.');
    const { lateAppealId } = await assertCategoryOpen(this.prisma, cat, applicant);
    return { id: cat.id, distance: cat.distance, title: cat.title, fee: cat.fee, minAge: cat.minAge, isTimed: cat.isTimed, lateAppealId };
  }

  /** The runner's personal details from the form, cleaned. The same fields live on a draft and on a registration. */
  private runnerDetails(dto: CreateRunnerDto, firstName: string): RunnerDetails {
    const dateOfBirth = new Date(dto.dateOfBirth);
    if (isNaN(dateOfBirth.getTime())) throw new BadRequestException('Invalid date of birth');
    if (!dto.waiverAgreed) throw new BadRequestException('You must accept the event waiver to register.');
    return {
      dateOfBirth,
      gender: dto.gender,
      bloodGroup: dto.bloodGroup,
      tshirtSize: dto.tshirtSize,
      // The name printed on the bib is optional: without one the runner's first name is used.
      bibName: (dto.bibName?.trim() || firstName.trim()).toUpperCase().slice(0, 16) || 'RUNNER',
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
    };
    return { cat, entry };
  }

  /**
   * Saves what the runner is about to pay for. This is not a registration: it holds no place and
   * shows nowhere as registered until PaymentsService.markOrderPaid creates the entry from it.
   * One per runner and category, so choosing the same race again refreshes it.
   */
  private async openCheckout(
    db: Prisma.TransactionClient,
    userId: string,
    details: RunnerDetails,
    cat: OpenCategory,
    entry: Awaited<ReturnType<RunnersService['priceEntry']>>['entry'],
  ) {
    const { raceCategoryId, ...pricing } = entry;
    const data = {
      netAmount: entry.netAmount,
      lateAppealId: cat.lateAppealId,
      data: { ...details, ...pricing, dateOfBirth: details.dateOfBirth.toISOString() } as unknown as Prisma.InputJsonObject,
    };
    const save = () =>
      db.runnerCheckout.upsert({
        where: { userId_raceCategoryId: { userId, raceCategoryId } },
        create: { userId, raceCategoryId, ...data },
        update: data,
      });
    try {
      return await save();
    } catch (error) {
      // The same race was submitted twice at once: the other request created the row.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return save();
      throw error;
    }
  }

  /** The race saved and waiting for payment: no registration number until it is paid. */
  private checkoutResponse(user: User, checkout: { id: string; createdAt: Date }, bibName: string, cat: OpenCategory) {
    return {
      success: true,
      raceLater: false,
      checkoutId: checkout.id as string | null,
      runnerName: displayName(user),
      bibName,
      distance: cat.distance as string | null,
      raceTitle: cat.title as string | null,
      email: user.email,
      createdAt: checkout.createdAt,
    };
  }

  /** Details saved, race to be chosen later from the portal: nothing to pay. */
  private draftResponse(user: User, draft: { bibName: string; createdAt: Date }): ReturnType<RunnersService['checkoutResponse']> {
    return {
      success: true,
      raceLater: true,
      checkoutId: null,
      runnerName: displayName(user),
      bibName: draft.bibName,
      distance: null,
      raceTitle: null,
      email: user.email,
      createdAt: draft.createdAt,
    };
  }

  /**
   * Create the account and save the runner's details (as a draft) in one transaction, plus a
   * checkout when a race was chosen. Used by the staged sign-up flow, where the account does not
   * exist yet. The registration itself is created by the payment.
   */
  async registerRunnerWithAccount(dto: RegisterRunnerWithAccountDto) {
    this.assertRaceChoice(dto.registration);
    const details = this.runnerDetails(dto.registration, dto.account.firstName);
    const account = { ...dto.account, role: Role.RUNNER };
    const applicant: AppealApplicant = { email: dto.account.email };
    const priced = dto.registration.raceLater
      ? null
      : await this.priceEntry(dto.registration as RaceChoice, details.dateOfBirth, applicant);

    const { user, profile, session } = await this.users.createAccountAndRoleProfile(account, async (tx, user) => {
      const draft = await tx.runnerDraft.create({ data: { userId: user.id, ...details, waiverAgreed: true } });
      const checkout = priced ? await this.openCheckout(tx, user.id, details, priced.cat, priced.entry) : null;
      return { draft, checkout };
    });
    this.logger.log(`Runner account created (user ${user.id})`);
    const response = priced && profile.checkout
      ? this.checkoutResponse(user, profile.checkout, profile.draft.bibName, priced.cat)
      : this.draftResponse(user, profile.draft);
    return { ...response, session };
  }

  /**
   * Register the signed-in user as a runner: with a race (priced now; registered once paid), or with
   * raceLater (details saved as a draft; the race is chosen later from the portal). Identity (name,
   * email, mobile) is the account's; price, age and role are all decided here, on the server.
   */
  async registerRunner(userId: string, dto: CreateRunnerDto) {
    this.assertRaceChoice(dto);
    const owner = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, email: true, role: true, status: true },
    });
    const details = this.runnerDetails(dto, owner?.firstName ?? '');
    const applicant: AppealApplicant = { userId, email: owner?.email };
    const priced = dto.raceLater ? null : await this.priceEntry(dto as RaceChoice, details.dateOfBirth, applicant);

    // Someone who already has a paid race is adding another: nothing about their profile changes.
    const paid = await this.prisma.runnerRegistration.findMany({
      where: { userId, paymentStatus: PAYMENT_CONFIRMED },
      select: { raceCategoryId: true },
    });
    if (paid.length > 0) {
      if (!priced) throw new ConflictException('You are already registered. Choose your next race from your runner portal.');
      if (owner!.status === 'SUSPENDED') throw new ForbiddenException('This account is suspended. Please contact support.');
      this.assertNotRegistered(paid, priced.cat);
      const user = await this.users.getUserById(userId);
      const checkout = await this.openCheckout(this.prisma, userId, details, priced.cat, priced.entry);
      return this.checkoutResponse(user, checkout, details.bibName, priced.cat);
    }

    try {
      // Eligibility, the draft and the role change happen in one transaction (UsersService.createRoleProfile).
      const { profile, user } = await this.users.createRoleProfile(userId, Role.RUNNER, 'ACTIVE', async (tx) => {
        const draft = await tx.runnerDraft.create({ data: { userId, ...details, waiverAgreed: true } });
        const checkout = priced ? await this.openCheckout(tx, userId, details, priced.cat, priced.entry) : null;
        return { draft, checkout };
      });
      this.logger.log(`Runner details saved (user ${userId})`);
      return priced && profile.checkout
        ? this.checkoutResponse(user, profile.checkout, profile.draft.bibName, priced.cat)
        : this.draftResponse(user, profile.draft);
    } catch (error) {
      // Unique user_id: the same form was submitted twice at once.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('You have already submitted this registration.');
      }
      throw error;
    }
  }

  private assertNotRegistered(paid: Array<{ raceCategoryId: string }>, cat: OpenCategory) {
    if (paid.some((r) => r.raceCategoryId === cat.id)) {
      throw new ConflictException({ code: 'RACE_ALREADY_CHOSEN', message: `You are already registered for ${cat.distance}.` });
    }
  }

  /**
   * Enter a race from the portal (the first one after "choose later", or another one). Only a
   * checkout is saved; paying for it creates the registration.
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

    const source = user.runnerDraft ?? user.runnerRegistrations[0];
    if (!source) throw new NotFoundException('Complete your runner registration first.');
    const details: RunnerDetails = {
      dateOfBirth: source.dateOfBirth,
      gender: source.gender,
      bibName: source.bibName,
      bloodGroup: source.bloodGroup,
      tshirtSize: source.tshirtSize,
      emergencyName: source.emergencyName,
      emergencyRelation: source.emergencyRelation,
      emergencyPhone: source.emergencyPhone,
      medicalNotes: source.medicalNotes,
      city: source.city,
      state: source.state,
      pincode: source.pincode,
      country: source.country,
      runningClub: source.runningClub,
    };

    const applicant: AppealApplicant = { userId, email: user.email };
    const { cat, entry } = await this.priceEntry(dto, details.dateOfBirth, applicant);
    this.assertNotRegistered(user.runnerRegistrations.filter((r) => isPaid(r.paymentStatus)), cat);

    const checkout = await this.openCheckout(this.prisma, userId, details, cat, entry);
    this.logger.log(`Runner started checkout for ${cat.distance} (user ${userId})`);
    return this.checkoutResponse(user, checkout, details.bibName, cat);
  }

  /** What the pay page shows. `registrationNumber` is set once it has been paid. */
  async getCheckout(userId: string, checkoutId?: string) {
    const checkout = await this.prisma.runnerCheckout.findFirst({
      where: { userId, ...(checkoutId ? { id: checkoutId } : {}) },
      orderBy: { updatedAt: 'desc' },
      include: { raceCategory: { select: { distance: true, title: true } } },
    });
    if (!checkout) throw new NotFoundException('There is nothing waiting for payment. Choose a race first.');
    const registration = await this.prisma.runnerRegistration.findFirst({
      where: { userId, raceCategoryId: checkout.raceCategoryId, paymentStatus: PAYMENT_CONFIRMED },
      select: { registrationNumber: true },
    });
    const data = checkout.data as { baseFee: number; discountAmount?: number; couponCode?: string | null; selectedAddons?: unknown };
    return {
      checkoutId: checkout.id,
      distance: checkout.raceCategory.distance,
      raceTitle: checkout.raceCategory.title,
      baseFee: data.baseFee,
      selectedAddons: data.selectedAddons ?? [],
      discountAmount: data.discountAmount ?? 0,
      couponCode: data.couponCode ?? null,
      netAmount: checkout.netAmount,
      registrationNumber: registration?.registrationNumber ?? null,
    };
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
      // Void any active bib before deleting the registration so bib history stays intact.
      if (this.bibs && typeof this.bibs.voidForRegistration === 'function') {
        await this.bibs.voidForRegistration(tx, reg.id, `Runner revoked race entry ${reg.registrationNumber}`);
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
          runnerRegistrations: { where: { paymentStatus: PAYMENT_CONFIRMED }, select: { id: true, raceCategoryId: true } },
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
    let rows = await this.prisma.runnerRegistration.findMany({
      where: { userId, paymentStatus: PAYMENT_CONFIRMED },
      orderBy: { createdAt: 'desc' },
      include: RUNNER_READ_INCLUDE,
    });
    const userMeta = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { registeredByUserId: true },
    });
    const managedByOrg = Boolean(userMeta?.registeredByUserId);
    if (rows.length === 0) {
      // A runner created by a Team / School / Corporate IS registered even while payment is PENDING.
      if (managedByOrg) {
        rows = await this.prisma.runnerRegistration.findMany({
          where: { userId, paymentStatus: 'PENDING' },
          orderBy: { createdAt: 'desc' },
          include: RUNNER_READ_INCLUDE,
        });
      }
      if (rows.length === 0) {
        const draft = await this.prisma.runnerDraft.findUnique({ where: { userId }, select: { id: true } });
        if (draft) throw new NotFoundException({ code: 'RACE_NOT_CHOSEN', message: 'You have not chosen your race yet.' });
        throw new NotFoundException('You do not have a runner registration.');
      }
    }
    const active = (registrationNumber ? rows.find((r) => r.registrationNumber === registrationNumber) : undefined) ?? rows[0];
    const mapped = rows.map((r) => ({ ...withIdentity(withRaceCategory(hideQrUntilPaid(withReleasedResult(r)))), managedByOrg }));
    const primary = { ...withIdentity(withRaceCategory(hideQrUntilPaid(withReleasedResult(active)))), managedByOrg };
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

    // Address and club describe the person, so every entry gets them. Bib name can be updated
    // until the configured bib print cutoff date (or kit collection). T-shirt size stays editable
    // until kit collection.
    const { bibName, tshirtSize, ...personal } = profile;
    const cutoffSetting = await this.prisma.platformSetting.findUnique({
      where: { key: 'bib_print_cutoff_date' },
      select: { value: true },
    });
    const cutoffPassed = isBibPrintCutoffPassed(cutoffSetting?.value);
    if ((cutoffPassed || existing.kitCollectedAt) && bibName !== existing.bibName) {
      throw new BadRequestException(
        cutoffPassed && cutoffSetting?.value
          ? `The bib print cutoff (${cutoffSetting.value}) has passed, so the bib name is locked for printing.`
          : 'Your race kit has been collected, so the bib name can no longer change.',
      );
    }
    if (existing.kitCollectedAt && tshirtSize !== existing.tshirtSize) {
      throw new BadRequestException('Your race kit has been collected, so the T-shirt size can no longer change.');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.users.updateIdentity(userId, identity, tx);
      await tx.runnerRegistration.updateMany({ where: { userId }, data: personal });
      if (!cutoffPassed) {
        await tx.runnerRegistration.updateMany({ where: { userId, kitCollectedAt: null }, data: { bibName } });
      }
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

  async allotBib(registrationNumber: string, dto: AllotBibDto, actor: { email: string; role: string }) {
    this.assertPaid(await this.findByNumberOrThrow(registrationNumber));
    const bibNumber = dto.bibNumber.toUpperCase().trim();
    const res = await this.bibs.bulkUpload(
      { items: [{ registrationNumber, bibNumber }] },
      actor,
    );
    if (res.skippedCount > 0) {
      throw new ConflictException(res.skipped[0]?.reason ?? 'Could not allot bib number.');
    }
    return this.findByNumberOrThrow(registrationNumber);
  }

  async bulkAllotBibs(dto: BulkAllotBibsDto, actor: { email: string; role: string }) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('No bib rows provided.');
    }

    const normalized = dto.items.map((item) => ({
      registrationNumber: item.registrationNumber.trim().toUpperCase(),
      bibNumber: item.bibNumber.toUpperCase().trim(),
    }));

    const regNumbers = normalized.map((i) => i.registrationNumber);
    const matchingRunners = await this.prisma.runnerRegistration.findMany({
      where: { registrationNumber: { in: regNumbers } },
      select: { registrationNumber: true, paymentStatus: true, user: { select: { firstName: true, lastName: true, email: true } } },
    });
    const byReg = new Map(matchingRunners.map((r) => [r.registrationNumber, r]));

    const paidItems: Array<{ registrationNumber: string; bibNumber: string }> = [];
    const preSkipped: Array<{ row: number; registrationNumber: string; runnerName: string; bibNumber: string; reason: string }> = [];

    for (let idx = 0; idx < normalized.length; idx++) {
      const item = normalized[idx];
      const runner = byReg.get(item.registrationNumber);
      if (!runner) {
        preSkipped.push({ row: idx + 1, registrationNumber: item.registrationNumber, runnerName: '—', bibNumber: item.bibNumber, reason: 'Registration not found' });
        continue;
      }
      const runnerName = `${runner.user.firstName} ${runner.user.lastName}`.trim() || runner.user.email;
      if (!isPaid(runner.paymentStatus)) {
        preSkipped.push({ row: idx + 1, registrationNumber: item.registrationNumber, runnerName, bibNumber: item.bibNumber, reason: 'Payment pending' });
        continue;
      }
      paidItems.push(item);
    }

    const res =
      paidItems.length > 0
        ? await this.bibs.bulkUpload({ items: paidItems }, actor)
        : { assignedCount: 0, skippedCount: 0, assigned: [], skipped: [] };

    const skipped = [
      ...preSkipped,
      ...res.skipped.map(({ row, registrationNumber, runnerName, bibNumber, reason }) => ({
        row,
        registrationNumber,
        runnerName,
        bibNumber,
        reason,
      })),
    ];

    this.logger.log(`Bulk allotted ${res.assignedCount} bibs via BibsService (${skipped.length} skipped).`);
    return {
      updatedCount: res.assignedCount,
      skippedCount: skipped.length,
      assignments: res.assigned.map(({ registrationNumber, bibNumber }) => ({
        registrationNumber,
        bibNumber,
      })),
      skipped,
    };
  }

  async markKitCollected(registrationNumber: string, dto: KitCollectedDto, actor?: { email: string; role: string }) {
    const record = await this.findByNumberOrThrow(registrationNumber);
    this.assertPaid(record);
    if (record.kitCollectedAt) throw new ConflictException('Kit was already collected for this registration.');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.runnerRegistration.update({
        where: { registrationNumber },
        data: { kitCollectedAt: new Date(), kitCollectedBy: dto.collectedBy?.trim() || 'SELF' },
      });
      await this.bibs.syncKitStatusForRegistration(tx, updated.id, true, actor);
      return updated;
    });
  }

  async undoKitCollected(registrationNumber: string, actor?: { email: string; role: string }) {
    await this.findByNumberOrThrow(registrationNumber);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.runnerRegistration.update({
        where: { registrationNumber },
        data: { kitCollectedAt: null, kitCollectedBy: null },
      });
      await this.bibs.syncKitStatusForRegistration(tx, updated.id, false, actor);
      return updated;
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
