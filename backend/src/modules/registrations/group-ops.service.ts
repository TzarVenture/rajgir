import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, RegistrationSource, Role } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { BibsService } from '../bibs/bibs.service';
import { OTHER_VENDOR_CATEGORY, isFoodVendor } from '../../common/constants/vendors';
import { ageOnRaceDay } from '../../common/constants/event';
import { isBibPrintCutoffPassed } from '../../common/constants/event-settings';
import { PrismaService } from '../../prisma/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';
import { reserveCategoryPlaces } from '../runners/race-capacity';
import { registrationClosedMessage, registrationState } from '../runners/registration-window';
import { quoteCategory } from '../runners/pricing';
import { ADMIN_DEAL_HREF, logSponsorEvent } from '../sponsors/sponsors.rules';
import {
  IDENTITY_SELECT,
  cleanNamePart,
  identityOf,
  normalizeEmail,
  normalizeMobile,
} from '../users/users.service';
import {
  AddManagedRunnerDto,
  CreateSponsorGiveawayDto,
  CreateSponsorOfferDto,
  SubmitQuotaAppealDto,
  UpdateGroupProfileDto,
  UpdateManagedRunnerDto,
  UpdatePartnerProfileDto,
  UpdateSponsorGiveawayDto,
  UpdateSponsorOfferDto,
} from './dto/group-ops.dto';

const GROUP_ROLES: Role[] = [Role.TEAM_CAPTAIN, Role.CORPORATE_MANAGER, Role.SCHOOL_COORDINATOR];
const PARTNER_ROLES: Role[] = [Role.SPONSOR, Role.VENDOR, Role.TOURISM_PARTNER];

const SOURCE_BY_ROLE: Record<string, RegistrationSource> = {
  TEAM_CAPTAIN: RegistrationSource.TEAM_REGISTERED,
  CORPORATE_MANAGER: RegistrationSource.CORPORATE_REGISTERED,
  SCHOOL_COORDINATOR: RegistrationSource.SCHOOL_REGISTERED,
};

type VendorRow = Prisma.VendorProfileGetPayload<object>;
type SponsorRow = Prisma.SponsorProfileGetPayload<object>;

@Injectable()
export class GroupOpsService {
  private readonly logger = new Logger(GroupOpsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly supabase: SupabaseService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly bibs?: BibsService,
  ) {}

  private generateRegNumber(distance: string): string {
    const cleanDist = distance.replace(/[^0-9]/g, '');
    const prefix = cleanDist ? `${cleanDist}K` : 'OPEN';
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `RJG-2027-${prefix}-${rand}`;
  }

  /**
   * A registration number not used yet (in the database or earlier in this batch). Numbers are
   * random, so a clash only means trying again; one clash no longer rolls back a whole import.
   */
  private async freeRegNumber(tx: Prisma.TransactionClient, distance: string, taken: Set<string>): Promise<string> {
    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate = this.generateRegNumber(distance);
      if (taken.has(candidate)) continue;
      const existing = await tx.runnerRegistration.findUnique({ where: { registrationNumber: candidate }, select: { id: true } });
      if (!existing) {
        taken.add(candidate);
        return candidate;
      }
    }
    throw new ConflictException(`Could not allocate a registration number for ${distance}. Please try again.`);
  }

  private async resolveGroupContext(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        teamProfile: true,
        corporateProfile: true,
        schoolProfile: true,
      },
    });
    if (!user || !user.role || !GROUP_ROLES.includes(user.role)) {
      throw new ForbiddenException('Only Team Captains, Corporate Managers, and School Coordinators can access group operations.');
    }

    if (user.role === Role.TEAM_CAPTAIN && user.teamProfile) {
      return {
        user,
        role: user.role,
        source: SOURCE_BY_ROLE[user.role],
        orgName: user.teamProfile.teamName,
        city: user.teamProfile.city,
        profile: user.teamProfile,
        modelKey: 'teamProfile' as const,
      };
    }
    if (user.role === Role.CORPORATE_MANAGER && user.corporateProfile) {
      return {
        user,
        role: user.role,
        source: SOURCE_BY_ROLE[user.role],
        orgName: user.corporateProfile.companyName,
        city: 'Rajgir',
        profile: user.corporateProfile,
        modelKey: 'corporateProfile' as const,
      };
    }
    if (user.role === Role.SCHOOL_COORDINATOR && user.schoolProfile) {
      return {
        user,
        role: user.role,
        source: SOURCE_BY_ROLE[user.role],
        orgName: user.schoolProfile.schoolName,
        city: user.schoolProfile.city,
        profile: user.schoolProfile,
        modelKey: 'schoolProfile' as const,
      };
    }

    throw new NotFoundException('Group profile not found.');
  }

  /** Fetch group profile, 50-runner quota usage, appeal state, and all managed runners. */
  async getGroupDashboard(userId: string) {
    const ctx = await this.resolveGroupContext(userId);
    const managedUsers = await this.prisma.user.findMany({
      where: { registeredByUserId: userId, role: Role.RUNNER },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        avatarKey: true,
        initialTempPassword: true,
        passwordChangedAt: true,
        registrationSource: true,
        createdAt: true,
        runnerDraft: {
          select: {
            id: true,
            dateOfBirth: true,
            gender: true,
            bibName: true,
            bloodGroup: true,
            tshirtSize: true,
            emergencyName: true,
            emergencyRelation: true,
            emergencyPhone: true,
            medicalNotes: true,
            city: true,
            state: true,
            pincode: true,
            createdAt: true,
          },
        },
        runnerRegistrations: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            registrationNumber: true,
            raceCategory: { select: { distance: true, title: true, fee: true } },
            dateOfBirth: true,
            ageOnRaceDay: true,
            gender: true,
            bibName: true,
            bibNumber: true,
            bloodGroup: true,
            tshirtSize: true,
            emergencyName: true,
            emergencyRelation: true,
            emergencyPhone: true,
            medicalNotes: true,
            city: true,
            state: true,
            pincode: true,
            estimatedFinishTime: true,
            kitCollectedAt: true,
            paymentStatus: true,
            netAmount: true,
            qrCodeToken: true,
            createdAt: true,
          },
        },
      },
    });

    const runners = managedUsers
      .filter((u) => u.runnerRegistrations.length > 0 || Boolean(u.runnerDraft))
      .map((u) => {
        if (u.runnerRegistrations.length > 0) {
          const { raceCategory, ...regRest } = u.runnerRegistrations[0];
          const paid = regRest.paymentStatus === 'CONFIRMED';
          return {
            userId: u.id,
            ...identityOf(u),
            initialTempPassword: u.passwordChangedAt ? null : u.initialTempPassword,
            passwordChangedAt: u.passwordChangedAt,
            registrationSource: u.registrationSource,
            entryStatus: paid ? ('PAID' as const) : ('PAYMENT_PENDING' as const),
            ...regRest,
            distance: raceCategory.distance,
            raceTitle: raceCategory.title,
            netAmount: regRest.netAmount || raceCategory.fee || 0,
          };
        }
        const d = u.runnerDraft!;
        return {
          userId: u.id,
          id: d.id,
          ...identityOf(u),
          initialTempPassword: u.passwordChangedAt ? null : u.initialTempPassword,
          passwordChangedAt: u.passwordChangedAt,
          registrationSource: u.registrationSource,
          entryStatus: 'NOT_ENTERED' as const,
          registrationNumber: '',
          distance: '',
          raceTitle: '',
          dateOfBirth: d.dateOfBirth,
          ageOnRaceDay: ageOnRaceDay(d.dateOfBirth),
          gender: d.gender,
          bibName: d.bibName,
          bibNumber: null,
          bloodGroup: d.bloodGroup,
          tshirtSize: d.tshirtSize,
          emergencyName: d.emergencyName,
          emergencyRelation: d.emergencyRelation,
          emergencyPhone: d.emergencyPhone,
          medicalNotes: d.medicalNotes,
          city: d.city,
          state: d.state,
          pincode: d.pincode,
          estimatedFinishTime: null,
          kitCollectedAt: null,
          paymentStatus: null,
          netAmount: 0,
          qrCodeToken: null,
          createdAt: d.createdAt,
        };
      });

    const used = runners.length;
    const maxRunnerQuota = ctx.profile.maxRunnerQuota;

    return {
      role: ctx.role,
      accountStatus: ctx.user.status,
      identity: identityOf(ctx.user),
      profile: ctx.profile,
      quota: {
        used,
        maxRunnerQuota,
        remaining: Math.max(0, maxRunnerQuota - used),
        appealStatus: ctx.profile.appealStatus,
        appealRequestedQuota: ctx.profile.appealRequestedQuota,
        appealReason: ctx.profile.appealReason,
      },
      runners,
    };
  }

  /** Add 1 or more managed runners (skips Supabase Auth, enforces 50-runner quota). */
  async addManagedRunners(userId: string, inputs: AddManagedRunnerDto[]) {
    const ctx = await this.resolveGroupContext(userId);

    if (ctx.user.status !== 'ACTIVE' && ctx.role !== Role.TEAM_CAPTAIN) {
      throw new ForbiddenException('Your organization must be approved before adding runners.');
    }

    const currentCount = await this.prisma.user.count({
      where: { registeredByUserId: userId, role: Role.RUNNER },
    });

    const maxQuota = ctx.profile.maxRunnerQuota;
    if (currentCount + inputs.length > maxQuota) {
      throw new ForbiddenException({
        code: 'QUOTA_EXCEEDED',
        message: `Quota limit reached (${currentCount}/${maxQuota} runners). Submit an appeal to Admin to add more than ${maxQuota} runners.`,
        used: currentCount,
        maxRunnerQuota: maxQuota,
      });
    }

    const isBulk = inputs.length > 1;
    const rowErrors: Array<{ row: number; email: string; reason: string }> = [];
    const seenEmails = new Set<string>();
    const seenPhones = new Set<string>();

    const prepared: Array<{
      rowNum: number;
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      password: string;
      dob: Date;
      age: number;
      gender: string;
      bloodGroup: string;
      tshirtSize: string;
      bibName: string;
      emergencyName: string;
      emergencyRelation: string;
      emergencyPhone: string;
      medicalNotes: string | null;
      city: string;
      state: string;
      pincode: string;
    }> = [];

    for (let index = 0; index < inputs.length; index++) {
      const dto = inputs[index];
      const rowNum = index + 1;
      const firstName = cleanNamePart(dto.firstName);
      const lastName = cleanNamePart(dto.lastName);
      const rawEmail = String(dto.email ?? '').trim();
      const fail = (reason: string) => {
        if (!isBulk) throw new BadRequestException(reason);
        rowErrors.push({ row: rowNum, email: rawEmail || '—', reason });
      };

      if (!firstName || !lastName) {
        fail(`Row ${rowNum}: First name and last name are required.`);
        continue;
      }

      const dob = new Date(dto.dateOfBirth);
      if (isNaN(dob.getTime())) {
        fail(`Row ${rowNum} (${firstName} ${lastName}): Invalid date of birth "${dto.dateOfBirth}". Use YYYY-MM-DD.`);
        continue;
      }

      const age = ageOnRaceDay(dob);

      const email = normalizeEmail(dto.email ?? '');
      if (!email) {
        fail(`Row ${rowNum} (${firstName} ${lastName}): Email is required for runner login.`);
        continue;
      }
      if (seenEmails.has(email)) {
        fail(`Row ${rowNum}: Duplicate email "${email}" in upload.`);
        continue;
      }

      const phone = normalizeMobile(dto.phone ?? '');
      if (!phone) {
        fail(`Row ${rowNum} (${firstName} ${lastName}): Valid 10-digit mobile is required.`);
        continue;
      }
      if (seenPhones.has(phone)) {
        fail(`Row ${rowNum}: Duplicate mobile "${phone}" in upload.`);
        continue;
      }

      const password = dto.password?.trim() ?? '';
      if (password.length < 8) {
        fail(`Row ${rowNum} (${firstName} ${lastName}): Password must be at least 8 characters.`);
        continue;
      }

      const emergencyPhone = normalizeMobile(dto.emergencyPhone);
      if (!emergencyPhone) {
        fail(`Row ${rowNum} (${firstName} ${lastName}): Emergency phone must be 10 digits.`);
        continue;
      }

      seenEmails.add(email);
      seenPhones.add(phone);
      prepared.push({
        rowNum,
        firstName,
        lastName,
        email,
        phone,
        password,
        dob,
        age,
        gender: dto.gender.trim(),
        bloodGroup: dto.bloodGroup.trim(),
        tshirtSize: dto.tshirtSize.trim().toUpperCase(),
        bibName: (dto.bibName?.trim() || firstName).toUpperCase().slice(0, 20),
        emergencyName: dto.emergencyName.trim(),
        emergencyRelation: dto.emergencyRelation?.trim() || (ctx.role === Role.SCHOOL_COORDINATOR ? 'Parent / Guardian' : 'Colleague / Family'),
        emergencyPhone,
        medicalNotes: dto.medicalNotes?.trim() || null,
        city: dto.city?.trim() || ctx.city || 'Rajgir',
        state: dto.state?.trim() || 'Bihar',
        pincode: dto.pincode?.trim() || '803116',
      });
    }

    // Check existing email/phone collisions in DB before creating auth users.
    const [takenEmailRows, takenPhoneRows] = await Promise.all([
      prepared.length > 0
        ? this.prisma.user.findMany({ where: { email: { in: prepared.map((p) => p.email) } }, select: { email: true } })
        : Promise.resolve([]),
      prepared.length > 0
        ? this.prisma.user.findMany({ where: { phone: { in: prepared.map((p) => p.phone) } }, select: { phone: true } })
        : Promise.resolve([]),
    ]);
    const takenEmails = new Set(takenEmailRows.map((u) => u.email.toLowerCase()));
    const takenPhones = new Set(takenPhoneRows.map((u) => u.phone ?? ''));

    const validPrepared = prepared.filter((item) => {
      if (takenEmails.has(item.email)) {
        const msg = `Email "${item.email}" is already registered on the platform.`;
        if (!isBulk) throw new ConflictException(msg);
        rowErrors.push({ row: item.rowNum, email: item.email, reason: msg });
        return false;
      }
      if (takenPhones.has(item.phone)) {
        const msg = `Mobile "${item.phone}" is already linked to an existing account.`;
        if (!isBulk) throw new ConflictException(msg);
        rowErrors.push({ row: item.rowNum, email: item.email, reason: msg });
        return false;
      }
      return true;
    });

    if (validPrepared.length === 0) {
      if (!isBulk) {
        throw new BadRequestException(rowErrors[0]?.reason ?? 'No valid rows to import.');
      }
      return { success: true, count: 0, runners: [], skipped: rowErrors.length, errors: rowErrors };
    }

    // Create Supabase Auth users via the Admin API (bypasses public signUp/SMTP rate limits and
    // marks emails confirmed immediately so managed runners can log in with their temporary password).
    const createdAuthIds: string[] = [];
    const authIdByEmail = new Map<string, string>();
    const authSucceeded: typeof validPrepared = [];
    try {
      for (let i = 0; i < validPrepared.length; i += 5) {
        const chunk = validPrepared.slice(i, i + 5);
        await Promise.all(
          chunk.map(async (item) => {
            const { data, error } = await this.supabase.admin.auth.admin.createUser({
              email: item.email,
              password: item.password,
              email_confirm: true,
              user_metadata: {
                first_name: item.firstName,
                last_name: item.lastName,
                full_name: `${item.firstName} ${item.lastName}`,
                phone: item.phone,
              },
            });
            if (error) {
              const msg = error.message ?? 'Could not create auth account.';
              const friendly = /already (registered|exists|been registered)/i.test(msg)
                ? `An account with email "${item.email}" already exists.`
                : `${item.email}: ${msg}`;
              if (!isBulk) {
                throw /already (registered|exists|been registered)/i.test(msg)
                  ? new ConflictException(friendly)
                  : new BadRequestException(friendly);
              }
              rowErrors.push({ row: item.rowNum, email: item.email, reason: friendly });
              return;
            }
            if (!data.user) {
              const friendly = `${item.email}: Could not create auth account.`;
              if (!isBulk) throw new BadRequestException(friendly);
              rowErrors.push({ row: item.rowNum, email: item.email, reason: friendly });
              return;
            }
            createdAuthIds.push(data.user.id);
            authIdByEmail.set(item.email, data.user.id);
            authSucceeded.push(item);
          }),
        );
      }

      if (authSucceeded.length === 0) {
        return { success: true, count: 0, runners: [], skipped: rowErrors.length, errors: rowErrors };
      }

      const created = await this.prisma.$transaction(async (tx) => {
        // Quota, re-checked under a lock on the organisation's own row: two imports running at the
        // same time queue here, so together they can never go past the quota.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        const usedNow = await tx.user.count({ where: { registeredByUserId: userId, role: Role.RUNNER } });
        if (usedNow + authSucceeded.length > maxQuota) {
          throw new ForbiddenException({
            code: 'QUOTA_EXCEEDED',
            message: `Quota limit reached (${usedNow}/${maxQuota} runners). Submit an appeal to Admin to add more than ${maxQuota} runners.`,
            used: usedNow,
            maxRunnerQuota: maxQuota,
          });
        }

        const results = [];
        for (const item of authSucceeded) {
          const runnerUser = await tx.user.create({
            data: {
              firstName: item.firstName,
              lastName: item.lastName,
              email: item.email,
              phone: item.phone,
              role: Role.RUNNER,
              status: 'ACTIVE',
              supabaseAuthId: authIdByEmail.get(item.email) ?? null,
              initialTempPassword: item.password,
              passwordChangedAt: null,
              registrationSource: ctx.source,
              registeredByUserId: userId,
            },
          });

          // Managed runners start as RunnerDraft (same state as self-registered "Skip for now").
          // Race category & payment are handled by the organiser in Races & Payments.
          const draft = await tx.runnerDraft.create({
            data: {
              userId: runnerUser.id,
              dateOfBirth: item.dob,
              gender: item.gender,
              bibName: item.bibName,
              bloodGroup: item.bloodGroup,
              tshirtSize: item.tshirtSize,
              emergencyName: item.emergencyName,
              emergencyRelation: item.emergencyRelation,
              emergencyPhone: item.emergencyPhone,
              medicalNotes: item.medicalNotes,
              city: item.city,
              state: item.state,
              pincode: item.pincode,
              country: 'India',
              runningClub: ctx.orgName,
              waiverAgreed: true,
            },
          });
          results.push({
            userId: runnerUser.id,
            id: draft.id,
            ...identityOf(runnerUser),
            initialTempPassword: runnerUser.initialTempPassword,
            passwordChangedAt: runnerUser.passwordChangedAt,
            registrationSource: runnerUser.registrationSource,
            entryStatus: 'NOT_ENTERED' as const,
            registrationNumber: '',
            distance: '',
            raceTitle: '',
            dateOfBirth: draft.dateOfBirth,
            ageOnRaceDay: item.age,
            gender: draft.gender,
            bibName: draft.bibName,
            bibNumber: null,
            bloodGroup: draft.bloodGroup,
            tshirtSize: draft.tshirtSize,
            emergencyName: draft.emergencyName,
            emergencyRelation: draft.emergencyRelation,
            emergencyPhone: draft.emergencyPhone,
            medicalNotes: draft.medicalNotes,
            city: draft.city,
            state: draft.state,
            pincode: draft.pincode,
            estimatedFinishTime: null,
            kitCollectedAt: null,
            paymentStatus: null,
            netAmount: 0,
            qrCodeToken: null,
            createdAt: draft.createdAt,
          });
        }
        return results;
      });

      this.logger.log(`${ctx.role} (${userId}) registered ${created.length} managed runner(s)`);
      // Organisers own several communities, so new runners are not added to any automatically: the organiser
      // picks them from the roster picker on the community page.
      return {
        success: true,
        count: created.length,
        runners: created,
        skipped: rowErrors.length,
        errors: rowErrors,
      };
    } catch (err) {
      // Roll back any Supabase Auth accounts created before the error
      await Promise.all(
        createdAuthIds.map((aid) => this.supabase.admin.auth.admin.deleteUser(aid).catch(() => undefined)),
      );
      throw err;
    }
  }

  /** Update a managed runner owned by this organization. */
  async updateManagedRunner(orgUserId: string, runnerUserId: string, dto: UpdateManagedRunnerDto) {
    await this.resolveGroupContext(orgUserId);
    const runnerUser = await this.prisma.user.findUnique({
      where: { id: runnerUserId },
      include: {
        runnerDraft: true,
        runnerRegistrations: { take: 1, orderBy: { createdAt: 'desc' }, include: { raceCategory: { select: { id: true, distance: true, title: true, isTimed: true, minAge: true } } } },
      },
    });
    if (!runnerUser || runnerUser.registeredByUserId !== orgUserId) {
      throw new NotFoundException('Runner not found in your organization roster.');
    }

    // Draft runner (no race selected yet): update RunnerDraft directly.
    if (runnerUser.runnerRegistrations.length === 0) {
      if (!runnerUser.runnerDraft) throw new NotFoundException('Runner not found in your organization roster.');
      const d = runnerUser.runnerDraft;
      let nextPhoneDraft: string | undefined;
      if (dto.phone !== undefined) {
        const normalized = normalizeMobile(dto.phone);
        if (!normalized) throw new BadRequestException('Enter a valid 10-digit mobile number.');
        if (normalized !== runnerUser.phone) {
          const clash = await this.prisma.user.findUnique({ where: { phone: normalized }, select: { id: true } });
          if (clash && clash.id !== runnerUserId) throw new ConflictException(`Mobile "${normalized}" is already linked to another account.`);
        }
        nextPhoneDraft = normalized;
      }
      let nextDobDraft = d.dateOfBirth;
      if (dto.dateOfBirth) {
        const parsed = new Date(dto.dateOfBirth);
        if (isNaN(parsed.getTime())) throw new BadRequestException('Invalid date of birth.');
        nextDobDraft = parsed;
      }
      const updatedDraft = await this.prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: runnerUserId },
          data: {
            ...(dto.firstName ? { firstName: cleanNamePart(dto.firstName) } : {}),
            ...(dto.lastName ? { lastName: cleanNamePart(dto.lastName) } : {}),
            ...(nextPhoneDraft ? { phone: nextPhoneDraft } : {}),
          },
        });
        const dr = await tx.runnerDraft.update({
          where: { id: d.id },
          data: {
            dateOfBirth: nextDobDraft,
            ...(dto.gender ? { gender: dto.gender.trim() } : {}),
            ...(dto.bloodGroup ? { bloodGroup: dto.bloodGroup.trim() } : {}),
            ...(dto.tshirtSize ? { tshirtSize: dto.tshirtSize.trim().toUpperCase() } : {}),
            ...(dto.bibName ? { bibName: dto.bibName.trim().toUpperCase().slice(0, 20) } : {}),
            ...(dto.emergencyName ? { emergencyName: dto.emergencyName.trim() } : {}),
            ...(dto.emergencyRelation ? { emergencyRelation: dto.emergencyRelation.trim() } : {}),
            ...(dto.emergencyPhone ? { emergencyPhone: normalizeMobile(dto.emergencyPhone) ?? dto.emergencyPhone.trim() } : {}),
            ...(dto.medicalNotes !== undefined ? { medicalNotes: dto.medicalNotes.trim() || null } : {}),
            ...(dto.city ? { city: dto.city.trim() } : {}),
            ...(dto.state ? { state: dto.state.trim() } : {}),
            ...(dto.pincode ? { pincode: dto.pincode.trim() } : {}),
          },
        });
        return {
          userId: u.id,
          id: dr.id,
          ...identityOf(u),
          initialTempPassword: u.passwordChangedAt ? null : u.initialTempPassword,
          passwordChangedAt: u.passwordChangedAt,
          registrationSource: u.registrationSource,
          entryStatus: 'NOT_ENTERED' as const,
          registrationNumber: '',
          distance: '',
          raceTitle: '',
          dateOfBirth: dr.dateOfBirth,
          ageOnRaceDay: ageOnRaceDay(dr.dateOfBirth),
          gender: dr.gender,
          bibName: dr.bibName,
          bibNumber: null,
          bloodGroup: dr.bloodGroup,
          tshirtSize: dr.tshirtSize,
          emergencyName: dr.emergencyName,
          emergencyRelation: dr.emergencyRelation,
          emergencyPhone: dr.emergencyPhone,
          medicalNotes: dr.medicalNotes,
          city: dr.city,
          state: dr.state,
          pincode: dr.pincode,
          estimatedFinishTime: null,
          kitCollectedAt: null,
          paymentStatus: null,
          netAmount: 0,
          qrCodeToken: null,
          createdAt: dr.createdAt,
        };
      });
      return { success: true, runner: updatedDraft };
    }

    const reg = runnerUser.runnerRegistrations[0];
    if (dto.categoryDistance && dto.categoryDistance !== reg.raceCategory.distance) {
      const cutoffSetting = await this.prisma.platformSetting.findUnique({
        where: { key: 'bib_print_cutoff_date' },
        select: { value: true },
      });
      const cutoffPassed = isBibPrintCutoffPassed(cutoffSetting?.value);
      if (reg.kitCollectedAt) {
        throw new ForbiddenException('Cannot change race category after kit collection.');
      }
      if (cutoffPassed) {
        throw new ForbiddenException(
          `Cannot change race category after the bib print cutoff (${cutoffSetting?.value}). The batch is locked for printing.`,
        );
      }
    }

    let nextPhone: string | undefined;
    if (dto.phone !== undefined) {
      const normalized = normalizeMobile(dto.phone);
      if (!normalized) throw new BadRequestException('Enter a valid 10-digit mobile number.');
      if (normalized !== runnerUser.phone) {
        const clash = await this.prisma.user.findUnique({ where: { phone: normalized }, select: { id: true } });
        if (clash && clash.id !== runnerUserId) {
          throw new ConflictException(`Mobile "${normalized}" is already linked to another account.`);
        }
      }
      nextPhone = normalized;
    }

    let nextCategoryId = reg.raceCategoryId;
    let nextDistance = reg.raceCategory.distance;
    let nextRaceTitle = reg.raceCategory.title;
    let nextIsTimed = reg.raceCategory.isTimed;
    let nextFee = reg.baseFee;
    let nextMinAge = reg.raceCategory.minAge;
    const categoryChanged = Boolean(dto.categoryDistance && dto.categoryDistance !== reg.raceCategory.distance);
    if (categoryChanged) {
      const cat = await this.prisma.eventCategoryConfig.findUnique({ where: { distance: dto.categoryDistance!.trim() } });
      if (!cat || !cat.isActive) throw new BadRequestException('Invalid or inactive race category.');
      const closed = registrationClosedMessage(cat.distance, cat);
      if (closed) throw new BadRequestException(closed);
      nextCategoryId = cat.id;
      nextDistance = cat.distance;
      nextRaceTitle = cat.title;
      nextIsTimed = cat.isTimed;
      nextFee = cat.fee;
      nextMinAge = cat.minAge;
    }

    let nextDob = reg.dateOfBirth;
    let nextAge = reg.ageOnRaceDay;
    if (dto.dateOfBirth) {
      const parsed = new Date(dto.dateOfBirth);
      if (isNaN(parsed.getTime())) throw new BadRequestException('Invalid date of birth.');
      nextDob = parsed;
      nextAge = ageOnRaceDay(parsed);
    }
    // The minimum age applies to the final category and date of birth, not only at creation.
    if (nextAge < nextMinAge) {
      throw new BadRequestException(`Runners in ${nextDistance} must be at least ${nextMinAge} years old on race day (this runner will be ${nextAge}).`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (categoryChanged) await reserveCategoryPlaces(tx, nextCategoryId, 1);
      const u = await tx.user.update({
        where: { id: runnerUserId },
        data: {
          ...(dto.firstName ? { firstName: cleanNamePart(dto.firstName) } : {}),
          ...(dto.lastName ? { lastName: cleanNamePart(dto.lastName) } : {}),
          ...(nextPhone ? { phone: nextPhone } : {}),
        },
      });
      const r = await tx.runnerRegistration.update({
        where: { id: reg.id },
        data: {
          raceCategoryId: nextCategoryId,
          baseFee: nextFee,
          grossAmount: nextFee,
          netAmount: nextFee,
          dateOfBirth: nextDob,
          ageOnRaceDay: nextAge,
          ...(dto.gender ? { gender: dto.gender.trim() } : {}),
          ...(dto.bloodGroup ? { bloodGroup: dto.bloodGroup.trim() } : {}),
          ...(dto.tshirtSize ? { tshirtSize: dto.tshirtSize.trim().toUpperCase() } : {}),
          ...(dto.bibName ? { bibName: dto.bibName.trim().toUpperCase().slice(0, 20) } : {}),
          ...(dto.emergencyName ? { emergencyName: dto.emergencyName.trim() } : {}),
          ...(dto.emergencyRelation ? { emergencyRelation: dto.emergencyRelation.trim() } : {}),
          ...(dto.emergencyPhone ? { emergencyPhone: normalizeMobile(dto.emergencyPhone) ?? dto.emergencyPhone.trim() } : {}),
          ...(dto.medicalNotes !== undefined ? { medicalNotes: dto.medicalNotes.trim() || null } : {}),
          ...(dto.city ? { city: dto.city.trim() } : {}),
          ...(dto.state ? { state: dto.state.trim() } : {}),
          ...(dto.pincode ? { pincode: dto.pincode.trim() } : {}),
          ...(dto.estimatedFinishTime !== undefined
            ? { estimatedFinishTime: nextIsTimed ? dto.estimatedFinishTime.trim() || null : null }
            : {}),
        },
      });
      if (categoryChanged && this.bibs) {
        await this.bibs.syncRaceCategoryForRegistration(tx, reg.id, nextCategoryId);
      }
      return {
        userId: u.id,
        ...identityOf(u),
        initialTempPassword: u.passwordChangedAt ? null : u.initialTempPassword,
        passwordChangedAt: u.passwordChangedAt,
        registrationSource: u.registrationSource,
        ...r,
        distance: nextDistance,
        raceTitle: nextRaceTitle,
      };
    });

    return { success: true, runner: updated };
  }

  /** Delete a managed runner owned by this organization (supports drafts; blocked after payment/bib/kit or open order). */
  async deleteManagedRunner(orgUserId: string, runnerUserId: string) {
    await this.resolveGroupContext(orgUserId);
    const runnerUser = await this.prisma.user.findUnique({
      where: { id: runnerUserId },
      include: {
        runnerDraft: { select: { id: true } },
        runnerRegistrations: { include: { _count: { select: { paymentOrders: { where: { status: 'PAID' } } } } } },
      },
    });
    if (!runnerUser || runnerUser.registeredByUserId !== orgUserId || (runnerUser.runnerRegistrations.length === 0 && !runnerUser.runnerDraft)) {
      throw new NotFoundException('Runner not found in your organization roster.');
    }

    // Auto-expire abandoned group payment orders older than 30 minutes before checking delete locks.
    await this.prisma.groupPaymentOrder.updateMany({
      where: { orgUserId, status: 'CREATED', createdAt: { lt: new Date(Date.now() - 30 * 60_000) } },
      data: { status: 'EXPIRED', failureReason: 'Payment checkout expired after 30 minutes without completion.' },
    });

    // Block deleting if this runner is part of an open or paid bulk group payment order.
    const activeOrder = await this.prisma.groupPaymentOrder.findFirst({
      where: {
        orgUserId,
        status: { in: ['CREATED', 'PAID'] },
        OR: [
          { draftUserIds: { has: runnerUserId } },
          ...(runnerUser.runnerRegistrations[0] ? [{ registrationIds: { has: runnerUser.runnerRegistrations[0].id } }] : []),
        ],
      },
      select: { receipt: true, status: true },
    });
    if (activeOrder) {
      throw new ConflictException(
        activeOrder.status === 'PAID'
          ? `This runner is part of a paid group order (${activeOrder.receipt}) and cannot be deleted. Contact the organisers.`
          : `This runner is part of an open payment order (${activeOrder.receipt}). Complete or cancel that payment before deleting.`,
      );
    }

    // Draft runner (no race selected yet): safe to remove cleanly.
    if (runnerUser.runnerRegistrations.length === 0) {
      await this.prisma.$transaction(async (tx) => {
        if (runnerUser.runnerDraft) {
          await tx.runnerDraft.delete({ where: { id: runnerUser.runnerDraft.id } });
        }
        await tx.user.delete({ where: { id: runnerUserId } });
      });

      if (runnerUser.supabaseAuthId) {
        await this.supabase.admin.auth.admin.deleteUser(runnerUser.supabaseAuthId).catch((e) => {
          this.logger.warn(`Failed to delete Supabase auth user ${runnerUser.supabaseAuthId}: ${String(e)}`);
        });
      }
      return { success: true, deletedUserId: runnerUserId };
    }

    // Only an untouched roster entry can be removed: deleting the account would also take any
    // race entry the runner booked for themselves, and any payment history (orders cascade).
    if (runnerUser.runnerRegistrations.length > 1) {
      throw new ForbiddenException('This runner has other race entries on their account, so it cannot be removed from here. Contact the organisers.');
    }
    const targetReg = runnerUser.runnerRegistrations[0];
    if (targetReg.bibNumber || targetReg.kitCollectedAt) {
      throw new ForbiddenException('Cannot delete a runner after bib allotment or kit collection.');
    }
    if (targetReg.paymentStatus === 'CONFIRMED' || targetReg._count.paymentOrders > 0) {
      throw new ForbiddenException('This runner has a payment on record, so the entry cannot be deleted. Contact the organisers.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.raceResult.deleteMany({ where: { registrationId: targetReg.id } });
      await tx.runnerRegistration.delete({ where: { id: targetReg.id } });
      await tx.user.delete({ where: { id: runnerUserId } });
    });

    if (runnerUser.supabaseAuthId) {
      await this.supabase.admin.auth.admin.deleteUser(runnerUser.supabaseAuthId).catch((e) => {
        this.logger.warn(`Failed to delete Supabase auth user ${runnerUser.supabaseAuthId}: ${String(e)}`);
      });
    }

    return { success: true, deletedUserId: runnerUserId };
  }

  /** Submit an appeal to Admin to raise the 50-runner cap. */
  async submitQuotaAppeal(userId: string, dto: SubmitQuotaAppealDto) {
    const ctx = await this.resolveGroupContext(userId);
    if (dto.requestedQuota <= ctx.profile.maxRunnerQuota) {
      throw new BadRequestException(`Requested quota must be greater than your current limit (${ctx.profile.maxRunnerQuota}).`);
    }

    const data = {
      appealRequestedQuota: dto.requestedQuota,
      appealReason: dto.reason.trim(),
      appealStatus: 'PENDING' as const,
      appealSubmittedAt: new Date(),
    };

    if (ctx.modelKey === 'teamProfile') {
      await this.prisma.teamProfile.update({ where: { userId }, data });
    } else if (ctx.modelKey === 'corporateProfile') {
      await this.prisma.corporateProfile.update({ where: { userId }, data });
    } else {
      await this.prisma.schoolProfile.update({ where: { userId }, data });
    }

    this.logger.log(`Quota appeal submitted by ${ctx.role} (${userId}): requested ${dto.requestedQuota}`);
    return { success: true, appealStatus: 'PENDING', appealRequestedQuota: dto.requestedQuota };
  }

  /** Update Group Profile & Coordinator Contact Info (SSOT on User). */
  async updateGroupProfile(userId: string, dto: UpdateGroupProfileDto) {
    const ctx = await this.resolveGroupContext(userId);
    const firstName = cleanNamePart(dto.firstName);
    const lastName = cleanNamePart(dto.lastName);
    const phone = dto.phone?.trim() ? normalizeMobile(dto.phone) : ctx.user.phone;
    if (dto.phone?.trim() && !phone) {
      throw new BadRequestException('Enter a valid 10-digit mobile number.');
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
          where: { id: userId },
          data: { firstName, lastName, phone },
          select: IDENTITY_SELECT,
        });

        let profile: unknown;
        if (ctx.modelKey === 'teamProfile') {
          profile = await tx.teamProfile.update({
            where: { userId },
            data: {
              teamName: dto.organizationName?.trim() || ctx.profile.teamName,
              city: dto.city?.trim() || ctx.profile.city,
              notes: dto.notes !== undefined ? dto.notes.trim() || null : ctx.profile.notes,
            },
          });
        } else if (ctx.modelKey === 'corporateProfile') {
          profile = await tx.corporateProfile.update({
            where: { userId },
            data: {
              companyName: dto.organizationName?.trim() || ctx.profile.companyName,
              gstin: dto.gstin !== undefined ? dto.gstin.trim() || null : ctx.profile.gstin,
              billingAddress: dto.billingAddress !== undefined ? dto.billingAddress.trim() || null : ctx.profile.billingAddress,
              csrFocus: dto.notes !== undefined ? dto.notes.trim() || null : ctx.profile.csrFocus,
            },
          });
        } else {
          profile = await tx.schoolProfile.update({
            where: { userId },
            data: {
              schoolName: dto.organizationName?.trim() || ctx.profile.schoolName,
              city: dto.city?.trim() || ctx.profile.city,
              teacherInCharge: dto.teacherInCharge?.trim() || ctx.profile.teacherInCharge,
              teacherDesignation: dto.teacherDesignation?.trim() || ctx.profile.teacherDesignation,
            },
          });
        }

        return { identity: user, profile };
      });

      return { success: true, ...updated };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('That mobile number is already linked to another account.');
      }
      throw err;
    }
  }

  /**
   * What a sponsor's profile edit changes. The proposal (deliverables) is what the organisers approved, so it
   * cannot be rewritten after approval; brand name or website changes on an approved sponsor are flagged to admins.
   */
  private sponsorProfileChange(p: SponsorRow, dto: UpdatePartnerProfileDto) {
    const proposal = dto.proposalDeliverables !== undefined ? dto.proposalDeliverables.trim() || null : undefined;
    const approved = p.status === 'approved';
    if (approved && proposal !== undefined && proposal !== (p.proposalDeliverables ?? null)) {
      throw new BadRequestException('Your proposal was approved and is now locked. Contact the partnerships desk to change the agreed deliverables.');
    }
    const brandName = dto.businessName?.trim() || p.brandName;
    const website = dto.brandWebsite !== undefined ? dto.brandWebsite.trim() || null : p.brandWebsite;
    return { brandName, brandChanged: approved && (brandName !== p.brandName || website !== p.brandWebsite) };
  }

  /** Fetch Partner Dashboard (Sponsor, Vendor, Tourism). */
  async getPartnerDashboard(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        sponsorProfile: true,
        vendorProfile: true,
        tourismProfile: true,
      },
    });
    if (!user || !user.role || !PARTNER_ROLES.includes(user.role)) {
      throw new ForbiddenException('Only Sponsors, Vendors, and Tourism Partners can access partner operations.');
    }

    const profile =
      user.role === Role.SPONSOR
        ? user.sponsorProfile
        : user.role === Role.VENDOR
          ? user.vendorProfile
          : user.tourismProfile;
    if (!profile) throw new NotFoundException('Partner profile not found.');

    // The private storage key of a vendor's certificate never leaves the API; the portal only needs to know it exists.
    let shown: typeof profile | (Omit<VendorRow, 'fssaiDocKey'> & { hasFssaiDocument: boolean }) = profile;
    if (user.role === Role.VENDOR && user.vendorProfile) {
      const { fssaiDocKey, ...rest } = user.vendorProfile;
      shown = { ...rest, hasFssaiDocument: Boolean(fssaiDocKey) };
    }

    return {
      role: user.role,
      accountStatus: user.status,
      identity: identityOf(user),
      profile: shown,
    };
  }

  /** Update Partner Profile & Contact Info (SSOT on User). */
  async updatePartnerProfile(userId: string, dto: UpdatePartnerProfileDto) {
    const current = await this.getPartnerDashboard(userId);
    const firstName = cleanNamePart(dto.firstName);
    const lastName = cleanNamePart(dto.lastName);
    const phone = dto.phone?.trim() ? normalizeMobile(dto.phone) : current.identity.phone;
    if (dto.phone?.trim() && !phone) {
      throw new BadRequestException('Enter a valid 10-digit mobile number.');
    }
    const vendorChange = current.role === Role.VENDOR ? this.vendorProfileChange(current.profile as VendorRow, dto) : null;
    const sponsorChange = current.role === Role.SPONSOR ? this.sponsorProfileChange(current.profile as SponsorRow, dto) : null;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
          where: { id: userId },
          data: { firstName, lastName, phone },
          select: IDENTITY_SELECT,
        });

        let profile: unknown;
        if (current.role === Role.SPONSOR) {
          profile = await tx.sponsorProfile.update({
            where: { userId },
            data: {
              brandName: dto.businessName?.trim() || undefined,
              brandWebsite: dto.brandWebsite !== undefined ? dto.brandWebsite.trim() || null : undefined,
              proposalDeliverables: dto.proposalDeliverables !== undefined ? dto.proposalDeliverables.trim() || null : undefined,
            },
          });
        } else if (current.role === Role.VENDOR && vendorChange) {
          profile = await tx.vendorProfile.update({ where: { userId }, data: vendorChange.data });
        } else {
          profile = await tx.tourismProfile.update({
            where: { userId },
            data: {
              businessName: dto.businessName?.trim() || undefined,
              location: dto.location?.trim() || undefined,
              distanceFromStartLine: dto.distanceFromStartLine !== undefined ? dto.distanceFromStartLine.trim() || null : undefined,
              inventoryCapacity: dto.inventoryCapacity?.trim() || undefined,
              discountOffering: dto.discountOffering !== undefined ? dto.discountOffering.trim() || null : undefined,
            },
          });
        }

        return { identity: user, profile };
      });

      if (sponsorChange?.brandChanged) {
        await this.notifications?.notifyAdmins({
          category: 'APPROVAL',
          title: `Sponsor brand details changed: ${sponsorChange.brandName}`,
          message: 'An approved sponsor changed their brand name or website. Check it before it is used on event material.',
          href: ADMIN_DEAL_HREF((current.profile as SponsorRow).id),
        });
      }
      if (vendorChange?.complianceChanged) {
        const p = current.profile as VendorRow;
        await this.notifications?.notifyAdmins({
          category: 'APPROVAL',
          title: `Vendor compliance changed: ${String(dto.businessName?.trim() || p.businessName)}`,
          message: 'The vendor changed their FSSAI number, category or stall size. Please re-check their compliance.',
          href: '/admin/vendors',
        });
      }
      return { success: true, ...updated };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('That mobile number is already linked to another account.');
      }
      throw err;
    }
  }

  /**
   * Vendor rules for a profile edit: category/size are locked once a stall is allocated (it was sold for that
   * category and size), food vendors must keep a valid FSSAI number, and any compliance-relevant change clears the
   * admin's "verified" mark so the admin is asked to check again.
   */
  private vendorProfileChange(p: VendorRow, dto: UpdatePartnerProfileDto) {
    const category = dto.stallCategory ?? p.stallCategory;
    const size = dto.stallSize ?? p.stallSize;
    const fssai = dto.fssaiNumber !== undefined ? dto.fssaiNumber.trim() || null : p.fssaiNumber;
    const categoryOther =
      category === OTHER_VENDOR_CATEGORY ? (dto.categoryOther !== undefined ? dto.categoryOther.trim() || null : p.categoryOther) : null;

    const hasStall = Boolean(p.stallNumber) || p.status === 'stall_allocated';
    if (hasStall && (category !== p.stallCategory || size !== p.stallSize)) {
      throw new BadRequestException('Your stall is already allocated, so the category and size are locked. Contact the expo desk to change them.');
    }
    if (category === OTHER_VENDOR_CATEGORY && !categoryOther) {
      throw new BadRequestException('Tell us what you will sell when you choose "Other".');
    }
    if (isFoodVendor(category, size) && !fssai) {
      throw new BadRequestException('Food and drink vendors must keep a valid 14-digit FSSAI number on file.');
    }

    const complianceChanged = fssai !== p.fssaiNumber || category !== p.stallCategory || size !== p.stallSize || categoryOther !== p.categoryOther;
    return {
      complianceChanged,
      data: {
        businessName: dto.businessName?.trim() || undefined,
        fssaiNumber: fssai,
        electricPowerRequired: dto.electricPowerRequired,
        stallCategory: category,
        categoryOther,
        stallSize: size,
        ...(complianceChanged ? { complianceVerifiedAt: null } : {}),
      },
    };
  }

  // -------------------------------------------------------------------------
  // Sponsor Offers & Giveaways (Full CRUD for Sponsors)
  // -------------------------------------------------------------------------

  private async resolveSponsorProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { sponsorProfile: true },
    });
    if (!user || user.role !== Role.SPONSOR || !user.sponsorProfile) {
      throw new ForbiddenException('Only Sponsor accounts can manage offers and giveaways.');
    }
    if (user.status === 'SUSPENDED') {
      throw new ForbiddenException('Your account is suspended. Please contact support.');
    }
    if (user.sponsorProfile.status === 'rejected') {
      throw new ForbiddenException('Your sponsor application was rejected.');
    }
    return user.sponsorProfile;
  }

  /**
   * Tells the partnerships team about a sponsor's new or changed submission (linking to that sponsor's deal) and keeps
   * it in the deal history. Never blocks the sponsor's request.
   */
  private async notifySponsorDesk(sponsor: { id: string; brandName: string }, what: string, title: string, refId?: string) {
    const verb = what === 'offer' || what === 'giveaway' ? 'submitted' : 'updated';
    const topic = what.startsWith('offer') ? 'OFFER' : 'GIVEAWAY';
    await logSponsorEvent(this.prisma, sponsor.id, `${sponsor.brandName} ${verb} ${what.startsWith('offer') ? 'offer' : 'giveaway'} "${title}" (${what}).`, topic, refId ?? null);
    await this.notifications?.notifyAdmins({
      category: 'APPROVAL',
      title: `Sponsor ${what}: ${sponsor.brandName}`,
      message: `${sponsor.brandName} ${verb} "${title}" for review.`,
      href: ADMIN_DEAL_HREF(sponsor.id),
    });
  }

  async listSponsorSubmissions(userId: string) {
    const sponsor = await this.resolveSponsorProfile(userId);
    const [offers, giveaways] = await Promise.all([
      this.prisma.sponsorOffer.findMany({
        where: { sponsorId: sponsor.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.sponsorGiveaway.findMany({
        where: { sponsorId: sponsor.id },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { sponsorStatus: sponsor.status, offers, giveaways };
  }

  async createSponsorOffer(userId: string, dto: CreateSponsorOfferDto) {
    const sponsor = await this.resolveSponsorProfile(userId);
    const offer = await this.prisma.sponsorOffer.create({
      data: {
        sponsorId: sponsor.id,
        title: dto.title.trim(),
        offerCategory: dto.offerCategory.trim(),
        description: dto.description.trim(),
        estimatedValue: dto.estimatedValue?.trim() || null,
        status: 'PENDING',
      },
    });
    await this.notifySponsorDesk(sponsor, 'offer', offer.title, offer.id);
    return offer;
  }

  /**
   * Edit an offer that is not approved. The status check is part of the write (updateMany ... status not APPROVED),
   * so an edit racing an admin approval can never change the approved terms. Editing a rejected offer re-submits it.
   */
  async updateSponsorOffer(userId: string, offerId: string, dto: UpdateSponsorOfferDto) {
    const sponsor = await this.resolveSponsorProfile(userId);
    const existing = await this.prisma.sponsorOffer.findUnique({ where: { id: offerId } });
    if (!existing || existing.sponsorId !== sponsor.id) {
      throw new NotFoundException('Sponsor offer not found.');
    }
    if (existing.status === 'APPROVED') {
      throw new BadRequestException('Approved offers cannot be edited directly. Submit a new offer or contact admin.');
    }
    const resubmit = existing.status === 'REJECTED';
    const { count } = await this.prisma.sponsorOffer.updateMany({
      where: { id: offerId, sponsorId: sponsor.id, status: existing.status },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.offerCategory !== undefined ? { offerCategory: dto.offerCategory.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.estimatedValue !== undefined ? { estimatedValue: dto.estimatedValue.trim() || null } : {}),
        ...(resubmit ? { status: 'PENDING', adminNote: null, reviewedAt: null, reviewedById: null } : {}),
      },
    });
    if (count === 0) throw new ConflictException('This offer was just reviewed by the organisers. Reload to see its status.');
    const updated = await this.prisma.sponsorOffer.findUniqueOrThrow({ where: { id: offerId } });
    await this.notifySponsorDesk(sponsor, resubmit ? 'offer resubmitted' : 'offer edited', updated.title, updated.id);
    return updated;
  }

  async deleteSponsorOffer(userId: string, offerId: string) {
    const sponsor = await this.resolveSponsorProfile(userId);
    const existing = await this.prisma.sponsorOffer.findUnique({ where: { id: offerId } });
    if (!existing || existing.sponsorId !== sponsor.id) {
      throw new NotFoundException('Sponsor offer not found.');
    }
    if (existing.status === 'APPROVED') {
      throw new BadRequestException('Approved offers cannot be deleted directly. Contact admin to cancel.');
    }
    const { count } = await this.prisma.sponsorOffer.deleteMany({ where: { id: offerId, sponsorId: sponsor.id, status: { not: 'APPROVED' } } });
    if (count === 0) throw new ConflictException('This offer was just approved by the organisers. Contact them to cancel it.');
    return { success: true };
  }

  async createSponsorGiveaway(userId: string, dto: CreateSponsorGiveawayDto) {
    const sponsor = await this.resolveSponsorProfile(userId);
    const giveaway = await this.prisma.sponsorGiveaway.create({
      data: {
        sponsorId: sponsor.id,
        title: dto.title.trim(),
        distributionChannel: dto.distributionChannel.trim(),
        quantity: dto.quantity.trim(),
        targetAudience: dto.targetAudience?.trim() || null,
        description: dto.description.trim(),
        couponCode: dto.couponCode?.trim().toUpperCase() || null,
        status: 'PENDING',
      },
    });
    await this.notifySponsorDesk(sponsor, 'giveaway', giveaway.title, giveaway.id);
    return giveaway;
  }

  /** Edit a giveaway that is not approved; an approved one can only be paused or resumed. Race-safe like offers. */
  async updateSponsorGiveaway(userId: string, giveawayId: string, dto: UpdateSponsorGiveawayDto) {
    const sponsor = await this.resolveSponsorProfile(userId);
    const existing = await this.prisma.sponsorGiveaway.findUnique({ where: { id: giveawayId } });
    if (!existing || existing.sponsorId !== sponsor.id) {
      throw new NotFoundException('Sponsor giveaway not found.');
    }
    const editsTerms =
      dto.title !== undefined ||
      dto.distributionChannel !== undefined ||
      dto.quantity !== undefined ||
      dto.targetAudience !== undefined ||
      dto.description !== undefined ||
      dto.couponCode !== undefined;
    if (existing.status === 'APPROVED') {
      if (editsTerms) {
        throw new BadRequestException('Approved giveaways cannot be edited directly (you can only pause or resume them).');
      }
      if (dto.isActive === undefined || dto.isActive === existing.isActive) return existing;
      const updated = await this.prisma.sponsorGiveaway.update({ where: { id: giveawayId }, data: { isActive: dto.isActive } });
      await this.notifySponsorDesk(sponsor, dto.isActive ? 'giveaway resumed' : 'giveaway paused', updated.title, updated.id);
      return updated;
    }

    const resubmit = existing.status === 'REJECTED';
    const { count } = await this.prisma.sponsorGiveaway.updateMany({
      where: { id: giveawayId, sponsorId: sponsor.id, status: existing.status },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.distributionChannel !== undefined ? { distributionChannel: dto.distributionChannel.trim() } : {}),
        ...(dto.quantity !== undefined ? { quantity: dto.quantity.trim() } : {}),
        ...(dto.targetAudience !== undefined ? { targetAudience: dto.targetAudience.trim() || null } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.couponCode !== undefined ? { couponCode: dto.couponCode.trim().toUpperCase() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(resubmit ? { status: 'PENDING', adminNote: null, reviewedAt: null, reviewedById: null } : {}),
      },
    });
    if (count === 0) throw new ConflictException('This giveaway was just reviewed by the organisers. Reload to see its status.');
    const updated = await this.prisma.sponsorGiveaway.findUniqueOrThrow({ where: { id: giveawayId } });
    if (editsTerms || resubmit) await this.notifySponsorDesk(sponsor, resubmit ? 'giveaway resubmitted' : 'giveaway edited', updated.title, updated.id);
    return updated;
  }

  async deleteSponsorGiveaway(userId: string, giveawayId: string) {
    const sponsor = await this.resolveSponsorProfile(userId);
    const existing = await this.prisma.sponsorGiveaway.findUnique({ where: { id: giveawayId } });
    if (!existing || existing.sponsorId !== sponsor.id) {
      throw new NotFoundException('Sponsor giveaway not found.');
    }
    if (existing.status === 'APPROVED') {
      throw new BadRequestException('Approved giveaways cannot be deleted directly. Contact admin to cancel.');
    }
    const { count } = await this.prisma.sponsorGiveaway.deleteMany({ where: { id: giveawayId, sponsorId: sponsor.id, status: { not: 'APPROVED' } } });
    if (count === 0) throw new ConflictException('This giveaway was just approved by the organisers. Contact them to cancel it.');
    return { success: true };
  }
  // The vendor stall marketplace lives in VendorPortalService (partners/vendor/*).
}
