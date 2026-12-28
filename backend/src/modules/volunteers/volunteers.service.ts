import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { INCIDENT_STATUSES } from '../../common/constants/event';
import { IDENTITY_SELECT, UsersService, displayName, identityOf, withIdentity } from '../users/users.service';
import { CreateVolunteerDto, RegisterVolunteerWithAccountDto } from './dto/create-volunteer.dto';
import {
  ChecklistItemDto,
  CreateIncidentDto,
  DutyStatusDto,
  GeoDto,
  StaffUpdateVolunteerDto,
  UpdateIncidentDto,
  UpdateMyVolunteerDto,
} from './dto/volunteer-ops.dto';
import { STALE, VolunteerOpsService, VolunteerStaffActor, syncPrimaryAssignment } from './volunteer-ops.service';
import { ADMIN_LIVE_RACE_HREF, ADMIN_VOLUNTEER_HREF, DEFAULT_CHECKIN_RADIUS_M, badgeCode, LIVE_SHIFT_STATUSES, SHIFT_STATUS, VOLUNTEER_HREF, distanceMetres, logVolunteerEvent } from './volunteers.rules';

/** Options for staff decisions: who made it (audit) and the version the page showed. */
interface DecisionOptions {
  actor?: VolunteerStaffActor;
  version?: string;
}

const EDITABLE_LABELS: Record<string, string> = {
  tShirtSize: 'T-shirt size',
  emergencyContactName: 'emergency contact name',
  emergencyContactPhone: 'emergency contact phone',
  availability: 'availability',
  rolePreference: 'preferred role',
  languagesSpoken: 'languages',
  dietaryRestrictions: 'dietary needs',
  medicalCertification: 'medical certification',
};

const MAX_CHECKLIST_ITEMS = 100;

@Injectable()
export class VolunteersService {
  private readonly logger = new Logger(VolunteersService.name);

  private readonly ops: VolunteerOpsService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
    @Optional() ops?: VolunteerOpsService,
  ) {
    this.ops = ops ?? new VolunteerOpsService(prisma, notifications);
  }

  /** Atomically create account and volunteer registration in a single database transaction. */
  async registerVolunteerWithAccount(dto: RegisterVolunteerWithAccountDto) {
    if (!dto.registration.waiverAgreed) throw new BadRequestException('You must accept the volunteer waiver to register.');

    const { user, profile: record, session } = await this.users.createAccountAndRoleProfile(
      { ...dto.account, role: Role.VOLUNTEER },
      (tx, user) =>
        tx.volunteer.create({
          data: {
            userId: user.id,
            tShirtSize: dto.registration.tShirtSize,
            emergencyContactName: dto.registration.emergencyContactName.trim(),
            emergencyContactPhone: dto.registration.emergencyContactPhone.trim(),
            availability: dto.registration.availability || [],
            rolePreference: dto.registration.rolePreference,
            languagesSpoken: dto.registration.languagesSpoken?.trim() || null,
            dietaryRestrictions: dto.registration.dietaryRestrictions?.trim() || null,
            medicalCertification: dto.registration.medicalCertification || false,
            waiverAgreed: true,
            status: 'pending',
          },
        }),
    );

    this.logger.log(`Volunteer registered with account: ${record.id} (user ${user.id})`);
    await Promise.all([
      this.notifications.notifyUser({
        userId: user.id,
        category: 'APPROVAL',
        title: 'Volunteer application submitted',
        message: 'Your volunteer application is pending admin review.',
        href: '/dashboard/volunteer',
      }),
      this.notifications.notifyAdmins({
        category: 'APPROVAL',
        title: 'New volunteer application',
        message: `${displayName(user)} applied as a volunteer (${record.rolePreference}).`,
        href: '/admin/approvals',
      }),
    ]);
    return {
      success: true,
      id: record.id,
      fullName: displayName(user),
      email: user.email,
      rolePreference: record.rolePreference,
      status: record.status,
      session,
    };
  }

  /**
   * Register the signed-in user as a volunteer (waits for approval).
   * Identity comes from the account; eligibility, profile and role change are one transaction.
   */
  async registerVolunteer(userId: string, dto: CreateVolunteerDto) {
    if (!dto.waiverAgreed) throw new BadRequestException('You must accept the volunteer waiver to register.');

    try {
      const { profile: record, user } = await this.users.createRoleProfile(userId, Role.VOLUNTEER, 'PENDING_APPROVAL', (tx) =>
        tx.volunteer.create({
          data: {
            userId,
            tShirtSize: dto.tShirtSize,
            emergencyContactName: dto.emergencyContactName.trim(),
            emergencyContactPhone: dto.emergencyContactPhone.trim(),
            availability: dto.availability || [],
            rolePreference: dto.rolePreference,
            languagesSpoken: dto.languagesSpoken?.trim() || null,
            dietaryRestrictions: dto.dietaryRestrictions?.trim() || null,
            medicalCertification: dto.medicalCertification || false,
            waiverAgreed: true,
            status: 'pending',
          },
        }),
      );

      this.logger.log(`Volunteer registered: ${record.id} (user ${userId})`);
      await Promise.all([
        this.notifications.notifyUser({
          userId,
          category: 'APPROVAL',
          title: 'Volunteer application submitted',
          message: 'Your volunteer application is pending admin review.',
          href: '/dashboard/volunteer',
        }),
        this.notifications.notifyAdmins({
          category: 'APPROVAL',
          title: 'New volunteer application',
          message: `${displayName(user)} applied as a volunteer (${record.rolePreference}).`,
          href: '/admin/approvals',
        }),
      ]);
      return {
        success: true,
        id: record.id,
        fullName: displayName(user),
        email: user.email,
        rolePreference: record.rolePreference,
        status: record.status,
        submittedAt: record.submittedAt,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You have already submitted this registration.');
      }
      throw error;
    }
  }

  // ---------- Volunteer self-service (dashboard) ----------

  /** The signed-in user's volunteer profile, read together with their identity (from users). */
  private async findMine(userId: string) {
    const row = await this.prisma.volunteer.findUnique({ where: { userId }, include: { user: { select: IDENTITY_SELECT } } });
    if (!row) throw new NotFoundException('You do not have a volunteer registration.');
    return withIdentity(row);
  }

  /** Operational actions are only for volunteers the organizers have approved. */
  private async findApproved(userId: string) {
    const volunteer = await this.findMine(userId);
    if (volunteer.status !== 'approved') {
      throw new ForbiddenException('Your volunteer application has not been approved yet.');
    }
    return volunteer;
  }

  private openShift(volunteerId: string) {
    return this.prisma.volunteerAttendance.findFirst({ where: { volunteerId, checkOutAt: null } });
  }

  /** Incidents the volunteer reported, plus anything logged at their assigned station. */
  private incidentsVisibleTo(volunteer: { id: string; assignedStation: string | null }) {
    const or: Prisma.IncidentWhereInput[] = [{ volunteerId: volunteer.id }];
    if (volunteer.assignedStation) or.push({ location: volunteer.assignedStation });
    return this.prisma.incident.findMany({ where: { OR: or }, orderBy: { createdAt: 'desc' }, take: 30 });
  }

  /** Everything the volunteer dashboard needs in one call. */
  async getMine(userId: string) {
    const volunteer = await this.findMine(userId);
    const now = new Date();
    const testing = (process.env.VOLUNTEER_CHECKIN_ALWAYS_OPEN ?? '').trim().toLowerCase() === 'true';
    const [attendance, incidents, extras, checkInWindow] = await Promise.all([
      this.prisma.volunteerAttendance.findMany({ where: { volunteerId: volunteer.id }, orderBy: { checkInAt: 'desc' } }),
      this.incidentsVisibleTo(volunteer),
      this.ops.dashboardExtras(volunteer.id, volunteer.volunteerLastReadAt ?? null),
      volunteer.status === 'approved'
        ? this.ops.shiftForCheckIn(this.prisma, volunteer.id, now, testing)
        : Promise.resolve({ shift: null, next: null }),
    ]);
    return {
      volunteer,
      attendance,
      incidents,
      checkInOpen: Boolean(checkInWindow.shift),
      shifts: extras.shifts,
      unreadMessages: extras.unreadMessages,
      // Signed code for the badge QR; staff scanners verify it. Null until VOLUNTEER_BADGE_SECRET is set.
      badgeCode: volunteer.status === 'approved' ? badgeCode(volunteer.id) : null,
    };
  }

  /**
   * Check in to the shift happening now (from 2 hours before it starts to 1 hour after it ends),
   * on any day of the year — volunteers are no longer locked to race week.
   */
  async checkIn(userId: string, geo: GeoDto, now = new Date()) {
    const volunteer = await this.findApproved(userId);
    const testing = (process.env.VOLUNTEER_CHECKIN_ALWAYS_OPEN ?? '').trim().toLowerCase() === 'true';
    if (await this.openShift(volunteer.id)) throw new ConflictException('You are already checked in.');
    const { shift, next } = await this.ops.shiftForCheckIn(this.prisma, volunteer.id, now, testing);
    if (!shift) {
      throw new BadRequestException(
        next
          ? `Check-in for your next shift (${next.station.name}) opens 2 hours before it starts.`
          : 'You have no shift to check in to. The volunteer desk assigns shifts before race week.',
      );
    }
    if (shift.station.latitude != null && shift.station.longitude != null) {
      if (geo.latitude == null || geo.longitude == null) {
        throw new BadRequestException(
          `Turn on location on your phone to check in at ${shift.station.name}. If GPS is unavailable, ask the admin to mark you present.`,
        );
      }
      const dist = distanceMetres(
        { lat: geo.latitude, lng: geo.longitude },
        { lat: shift.station.latitude, lng: shift.station.longitude },
      );
      const radius = shift.station.checkInRadiusM || DEFAULT_CHECKIN_RADIUS_M;
      if (dist > radius) {
        throw new BadRequestException(
          `You are ${dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${dist} m`} away from ${shift.station.name}. Move within ${radius} m to check in (or ask the admin to mark you present).`,
        );
      }
    }
    const attendance = await this.prisma.$transaction((tx) =>
      this.ops.openAttendance(
        tx,
        volunteer,
        {
          shift,
          latitude: geo.latitude ?? null,
          longitude: geo.longitude ?? null,
          accuracyM: geo.accuracyM != null ? Math.round(geo.accuracyM) : null,
          method: 'GPS',
        },
        now,
      ),
    ).catch((err) => {
      if (err instanceof ConflictException) throw new ConflictException('You are already checked in.');
      throw err;
    });
    this.logger.log(`Volunteer checked in: ${volunteer.fullName} @ ${shift.station.name}`);
    return attendance;
  }

  async checkOut(userId: string) {
    const volunteer = await this.findApproved(userId);
    const open = await this.openShift(volunteer.id);
    if (!open) throw new ConflictException('You are not checked in.');

    const now = new Date();
    const attendance = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteerAttendance.updateMany({ where: { id: open.id, checkOutAt: null }, data: { checkOutAt: now } });
      if (claimed.count === 0) throw new ConflictException('You are not checked in.');
      await tx.volunteer.update({ where: { id: volunteer.id }, data: { dutyStatus: 'OFF_DUTY', dutyStatusAt: now } });
      await syncPrimaryAssignment(tx, volunteer.id, now);
      return tx.volunteerAttendance.findUniqueOrThrow({ where: { id: open.id } });
    });
    return attendance;
  }

  /** On duty / on break while checked in. Going off duty is done by checking out. */
  async setDutyStatus(userId: string, dto: DutyStatusDto) {
    const volunteer = await this.findApproved(userId);
    if (dto.status === 'OFF_DUTY') throw new BadRequestException('Check out to end your shift.');
    if (!(await this.openShift(volunteer.id))) throw new ConflictException('Check in to your shift first.');
    return this.prisma.volunteer.update({
      where: { id: volunteer.id },
      data: { dutyStatus: dto.status, dutyStatusAt: new Date() },
    });
  }

  async updateChecklist(userId: string, dto: ChecklistItemDto) {
    const volunteer = await this.findApproved(userId);
    const current: Record<string, string> = { ...((volunteer.checklist as Record<string, string> | null) ?? {}) };
    if (dto.done) {
      if (!current[dto.itemId] && Object.keys(current).length >= MAX_CHECKLIST_ITEMS) {
        throw new BadRequestException('Checklist is full.');
      }
      current[dto.itemId] = new Date().toISOString();
    } else {
      delete current[dto.itemId];
    }
    const updated = await this.prisma.volunteer.update({ where: { id: volunteer.id }, data: { checklist: current } });
    return { checklist: updated.checklist };
  }

  async createIncident(userId: string, dto: CreateIncidentDto) {
    const volunteer = await this.findApproved(userId);
    const incident = await this.prisma.incident.create({
      data: {
        reporterId: userId,
        volunteerId: volunteer.id,
        type: dto.type,
        severity: dto.isSos ? 'CRITICAL' : dto.severity,
        isSos: Boolean(dto.isSos),
        location: dto.location?.trim() || volunteer.assignedStation || 'Location not given',
        latitude: dto.latitude ?? null,
        longitude: dto.longitude ?? null,
        runnerBib: dto.runnerBib?.trim().toUpperCase() || null,
        description: dto.description.trim(),
      },
    });
    const line =
      `${incident.isSos ? 'SOS' : 'Incident'} ${incident.type}/${incident.severity} at ${incident.location} ` +
      `reported by ${volunteer.fullName} (${volunteer.phone})`;
    if (incident.isSos || incident.severity === 'CRITICAL') this.logger.warn(line);
    else this.logger.log(line);
    // Race control hears about every report at once; SOS and critical ones are flagged in the title.
    const urgent = incident.isSos || incident.severity === 'CRITICAL' || incident.severity === 'HIGH';
    await this.notifications.notifyAdmins({
      category: 'RACE',
      title: incident.isSos ? `SOS at ${incident.location}` : `${urgent ? 'Urgent: ' : ''}${incident.type.replace('_', ' ').toLowerCase()} at ${incident.location}`,
      message: `${incident.severity}: ${incident.description.slice(0, 200)} Reported by ${volunteer.fullName}${volunteer.phone ? ` (${volunteer.phone})` : ''}.`,
      href: ADMIN_LIVE_RACE_HREF,
    });
    await logVolunteerEvent(this.prisma, volunteer.id, `You reported ${incident.isSos ? 'an SOS' : 'an incident'} at ${incident.location}. Race control has been alerted.`, 'INCIDENT', incident.id);
    return incident;
  }

  async listMyIncidents(userId: string) {
    const volunteer = await this.findMine(userId);
    return this.incidentsVisibleTo(volunteer);
  }

  async reappeal(userId: string, reason: string) {
    const volunteer = await this.findMine(userId);
    if (volunteer.status !== 'rejected') {
      throw new BadRequestException('Only rejected volunteer applications can be re-appealed.');
    }
    const text = reason.trim();
    if (text.length < 10) throw new BadRequestException('Tell the organisers why in at least 10 characters.');
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      // Claim the row while it is still rejected, so a double click cannot count two re-appeals.
      const claimed = await tx.volunteer.updateMany({
        where: { id: volunteer.id, status: 'rejected' },
        data: { status: 'pending', submittedAt: now, reappealedAt: now, reappealReason: text.slice(0, 500), reappealCount: { increment: 1 } },
      });
      if (claimed.count === 0) throw new ConflictException('Your re-appeal was already submitted.');
      const rec = await tx.volunteer.findUniqueOrThrow({ where: { id: volunteer.id } });
      // Never lifts an admin suspension: a suspended account stays suspended.
      await tx.user.updateMany({ where: { id: userId, status: { not: 'SUSPENDED' } }, data: { status: 'PENDING_APPROVAL' } });
      return rec;
    });
    await Promise.all([
      this.notifications.notifyUser({
        userId,
        category: 'APPROVAL',
        title: 'Volunteer re-appeal submitted',
        message: 'Your volunteer re-appeal has been submitted for admin review.',
        href: '/dashboard/volunteer',
      }),
      this.notifications.notifyAdmins({
        category: 'APPROVAL',
        title: 'Volunteer re-appeal submitted',
        message: `${volunteer.fullName} asked to be reconsidered as a volunteer.`,
        href: '/admin/appeals/volunteer',
      }),
    ]);
    return updated;
  }

  // ---------- Volunteer: own application ----------

  /** The volunteer edits their own details. The preferred role can change only while the application is pending. */
  async updateMine(userId: string, dto: UpdateMyVolunteerDto) {
    const volunteer = await this.findMine(userId);
    if (volunteer.status === 'withdrawn') throw new BadRequestException('Rejoin first to change your application.');
    if (dto.rolePreference !== undefined && dto.rolePreference !== volunteer.rolePreference && volunteer.status !== 'pending') {
      throw new BadRequestException('Your role is set by your shifts now. Message the volunteer desk to change it.');
    }
    const { data, changed } = this.editData(volunteer, dto);
    if (!changed.length) return volunteer;
    await this.prisma.volunteer.update({ where: { id: volunteer.id }, data });
    await logVolunteerEvent(this.prisma, volunteer.id, `${volunteer.fullName} updated their ${changed.join(', ')}.`, 'APPLICATION');
    return this.findMine(userId);
  }

  private editData(row: object, dto: UpdateMyVolunteerDto) {
    const current = row as Record<string, unknown>;
    const data: Prisma.VolunteerUpdateInput = {};
    const changed: string[] = [];
    const set = (key: keyof UpdateMyVolunteerDto, value: unknown) => {
      if (value === undefined) return;
      if (JSON.stringify(current[key] ?? null) === JSON.stringify(value ?? null)) return;
      (data as Record<string, unknown>)[key] = value;
      changed.push(EDITABLE_LABELS[key]);
    };
    set('tShirtSize', dto.tShirtSize);
    set('emergencyContactName', dto.emergencyContactName?.trim());
    set('emergencyContactPhone', dto.emergencyContactPhone?.trim());
    set('availability', dto.availability?.map((a) => a.trim()).filter(Boolean));
    set('rolePreference', dto.rolePreference);
    set('languagesSpoken', dto.languagesSpoken === undefined ? undefined : dto.languagesSpoken.trim() || null);
    set('dietaryRestrictions', dto.dietaryRestrictions === undefined ? undefined : dto.dietaryRestrictions.trim() || null);
    set('medicalCertification', dto.medicalCertification);
    return { data, changed };
  }

  /** The volunteer leaves: upcoming shifts are released and an open check-in is closed. */
  async withdraw(userId: string, reason: string, now = new Date()) {
    const volunteer = await this.findMine(userId);
    if (!['pending', 'approved'].includes(volunteer.status ?? 'pending')) {
      throw new BadRequestException('Only a pending or approved application can be withdrawn.');
    }
    const text = reason.trim();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteer.updateMany({
        where: { id: volunteer.id, status: volunteer.status },
        data: { status: 'withdrawn', withdrawnAt: now, withdrawReason: text.slice(0, 300), dutyStatus: 'OFF_DUTY', dutyStatusAt: now },
      });
      if (claimed.count === 0) throw new ConflictException('Your application changed. Reload and try again.');
      await this.releaseDuty(tx, volunteer.id, 'Volunteer withdrew', 'volunteer', now);
      await tx.user.updateMany({ where: { id: userId, status: { not: 'SUSPENDED' } }, data: { status: 'PENDING_APPROVAL' } });
    });
    await logVolunteerEvent(this.prisma, volunteer.id, `${volunteer.fullName} withdrew: ${text}`, 'APPLICATION');
    await this.notifications.notifyAdmins({
      category: 'APPROVAL',
      title: 'Volunteer withdrew',
      message: `${volunteer.fullName} withdrew from volunteering: ${text}`,
      href: ADMIN_VOLUNTEER_HREF(volunteer.id),
    });
    return this.findMine(userId);
  }

  /** A volunteer who withdrew asks to come back; the application goes back to review. */
  async rejoin(userId: string, now = new Date()) {
    const volunteer = await this.findMine(userId);
    if (volunteer.status !== 'withdrawn') throw new BadRequestException('Only a withdrawn application can be reopened.');
    const claimed = await this.prisma.volunteer.updateMany({
      where: { id: volunteer.id, status: 'withdrawn' },
      data: { status: 'pending', submittedAt: now, withdrawnAt: null, withdrawReason: null },
    });
    if (claimed.count === 0) throw new ConflictException('Your request to rejoin was already sent.');
    await logVolunteerEvent(this.prisma, volunteer.id, `${volunteer.fullName} asked to rejoin.`, 'APPLICATION');
    await this.notifications.notifyAdmins({
      category: 'APPROVAL',
      title: 'Volunteer asked to rejoin',
      message: `${volunteer.fullName} withdrew earlier and asked to volunteer again.`,
      href: ADMIN_VOLUNTEER_HREF(volunteer.id),
    });
    return this.findMine(userId);
  }

  /** Cancels upcoming shifts and closes an open check-in when a volunteer stops volunteering. */
  private async releaseDuty(tx: Prisma.TransactionClient, volunteerId: string, reason: string, by: string, now: Date) {
    await tx.volunteerShift.updateMany({
      where: { volunteerId, status: { in: LIVE_SHIFT_STATUSES }, endsAt: { gt: now } },
      data: { status: SHIFT_STATUS.CANCELLED, statusReason: reason, respondedAt: now },
    });
    await tx.volunteerAttendance.updateMany({
      where: { volunteerId, checkOutAt: null },
      data: { checkOutAt: now, recordedBy: by, note: reason },
    });
    await syncPrimaryAssignment(tx, volunteerId, now);
  }

  // ---------- Staff operations ----------

  /**
   * Approve a pending, rejected or withdrawn volunteer (staff own every record). Approving one that is already
   * approved changes nothing and sends nothing, so a double click is harmless.
   */
  async approve(volunteerId: string, opts: DecisionOptions = {}) {
    const volunteer = await this.prisma.volunteer.findUnique({ where: { id: volunteerId } });
    if (!volunteer) throw new NotFoundException('Volunteer not found');
    if (opts.version && volunteer.updatedAt && new Date(opts.version).getTime() !== volunteer.updatedAt.getTime()) {
      throw new ConflictException(STALE('volunteer'));
    }
    if (volunteer.status === 'approved') {
      if (volunteer.userId) await this.prisma.user.updateMany({ where: { id: volunteer.userId, status: { not: 'SUSPENDED' } }, data: { status: 'ACTIVE' } });
      return volunteer;
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteer.updateMany({
        where: { id: volunteerId, status: volunteer.status ?? 'pending' },
        data: { status: 'approved', rejectionNote: null, withdrawnAt: null, withdrawReason: null },
      });
      if (claimed.count === 0) throw new ConflictException(STALE('volunteer'));
      // Approval never lifts an admin suspension.
      if (volunteer.userId) await tx.user.updateMany({ where: { id: volunteer.userId, status: { not: 'SUSPENDED' } }, data: { status: 'ACTIVE' } });
      return tx.volunteer.findUniqueOrThrow({ where: { id: volunteerId } });
    });
    if (volunteer.userId) {
      await this.notifications.notifyUser({
        userId: volunteer.userId,
        category: 'APPROVAL',
        title: 'Volunteer application approved',
        message: 'Your volunteer account is now approved! The volunteer desk will send your shifts; you can confirm them from your dashboard.',
        href: VOLUNTEER_HREF.home,
      });
    }
    await logVolunteerEvent(this.prisma, volunteerId, 'Application approved by the volunteer desk.', 'APPLICATION');
    if (opts.actor) await this.audit(opts.actor, 'VOLUNTEER_APPROVED', `Approved volunteer (was ${volunteer.status ?? 'pending'})`, volunteerId);
    return updated;
  }

  /**
   * Reject a pending application, or remove an approved volunteer. Upcoming shifts are cancelled and an open
   * check-in is closed, so nobody stays "on duty" after losing access.
   */
  async reject(volunteerId: string, note?: string, opts: DecisionOptions = {}) {
    const volunteer = await this.prisma.volunteer.findUnique({ where: { id: volunteerId } });
    if (!volunteer) throw new NotFoundException('Volunteer not found');
    if (opts.version && volunteer.updatedAt && new Date(opts.version).getTime() !== volunteer.updatedAt.getTime()) {
      throw new ConflictException(STALE('volunteer'));
    }
    const from = volunteer.status ?? 'pending';
    if (!['pending', 'approved'].includes(from)) throw new ConflictException(`This volunteer is already ${from}.`);
    const reason = note?.trim() ? note.trim().slice(0, 300) : null;
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.volunteer.updateMany({
        where: { id: volunteerId, status: from },
        data: {
          status: 'rejected',
          rejectedAt: now,
          rejectionNote: reason,
          assignedRole: null,
          assignedStation: null,
          assignedSector: null,
          supervisorName: null,
          supervisorPhone: null,
          shiftStart: null,
          shiftEnd: null,
          dutyStatus: 'OFF_DUTY',
        },
      });
      if (claimed.count === 0) throw new ConflictException(STALE('volunteer'));
      await this.releaseDuty(tx, volunteerId, from === 'approved' ? 'Removed by the volunteer desk' : 'Application rejected', opts.actor?.email ?? 'staff', now);
      if (volunteer.userId) await tx.user.updateMany({ where: { id: volunteer.userId, status: { not: 'SUSPENDED' } }, data: { status: 'PENDING_APPROVAL' } });
      return tx.volunteer.findUniqueOrThrow({ where: { id: volunteerId } });
    });
    if (volunteer.userId) {
      const what = from === 'approved' ? 'You were removed from the volunteer team' : 'Your volunteer application was rejected';
      await this.notifications.notifyUser({
        userId: volunteer.userId,
        category: 'APPROVAL',
        title: from === 'approved' ? 'Removed from the volunteer team' : 'Volunteer application rejected',
        message: reason
          ? `${what}: ${reason} You can submit a re-appeal from your dashboard.`
          : `${what}. You can submit a re-appeal from your dashboard.`,
        href: VOLUNTEER_HREF.home,
      });
    }
    await logVolunteerEvent(this.prisma, volunteerId, `${from === 'approved' ? 'Removed from the team' : 'Application rejected'} by the volunteer desk${reason ? `: ${reason}` : '.'}`, 'APPLICATION');
    if (opts.actor) await this.audit(opts.actor, from === 'approved' ? 'VOLUNTEER_REMOVED' : 'VOLUNTEER_REJECTED', `${from === 'approved' ? 'Removed approved volunteer' : 'Rejected volunteer'}${reason ? `: ${reason}` : ''}`, volunteerId);
    return updated;
  }

  /** Staff correct a volunteer's details; the volunteer is told what changed. */
  async staffUpdate(volunteerId: string, dto: StaffUpdateVolunteerDto, actor: VolunteerStaffActor) {
    const volunteer = await this.prisma.volunteer.findUnique({ where: { id: volunteerId } });
    if (!volunteer) throw new NotFoundException('Volunteer not found');
    if (dto.version && new Date(dto.version).getTime() !== volunteer.updatedAt.getTime()) throw new ConflictException(STALE('volunteer'));
    const { data, changed } = this.editData(volunteer, dto);
    if (!changed.length) return volunteer;
    const claimed = await this.prisma.volunteer.updateMany({ where: { id: volunteerId, updatedAt: volunteer.updatedAt }, data: data as Prisma.VolunteerUpdateManyMutationInput });
    if (claimed.count === 0) throw new ConflictException(STALE('volunteer'));
    const line = `The volunteer desk updated your ${changed.join(', ')}.`;
    await logVolunteerEvent(this.prisma, volunteerId, line, 'APPLICATION');
    if (volunteer.userId) {
      await this.notifications.notifyUser({ userId: volunteer.userId, category: 'APPROVAL', title: 'Your volunteer details were updated', message: line, href: VOLUNTEER_HREF.application });
    }
    await this.audit(actor, 'VOLUNTEER_DETAILS_UPDATED', `Updated volunteer ${changed.join(', ')}`, volunteerId);
    return this.prisma.volunteer.findUnique({ where: { id: volunteerId } });
  }

  private async audit(actor: VolunteerStaffActor, action: string, summary: string, targetId: string) {
    await this.prisma.auditLog.create({
      data: { actorEmail: actor.email, actorRole: String(actor.role), action, targetType: 'VOLUNTEER', targetId, summary: summary.slice(0, 400) },
    });
  }

  /** Race-control feed: unresolved SOS first, then newest. */
  async listIncidents(status?: string) {
    if (status && !INCIDENT_STATUSES.includes(status)) throw new BadRequestException('Unknown incident status');
    const incidents = await this.prisma.incident.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { volunteer: { select: { id: true, assignedStation: true, user: { select: IDENTITY_SELECT } } } },
    });
    const urgent = (i: { isSos: boolean; status: string }) => (i.isSos && i.status !== 'RESOLVED' ? 1 : 0);
    // Keep the response shape race control expects: volunteer { fullName, phone, assignedStation }.
    return incidents
      .sort((a, b) => urgent(b) - urgent(a))
      .map(({ volunteer, ...incident }) => ({
        ...incident,
        volunteer: volunteer
          ? { id: volunteer.id, fullName: displayName(volunteer.user), phone: volunteer.user.phone, assignedStation: volunteer.assignedStation, avatarUrl: identityOf(volunteer.user).avatarUrl }
          : null,
      }));
  }

  /** Acknowledge, resolve or re-open an incident. Refused if someone else changed it first; the reporter is told. */
  async updateIncident(id: string, dto: UpdateIncidentDto, actor?: VolunteerStaffActor) {
    const incident = await this.prisma.incident.findUnique({ where: { id } });
    if (!incident) throw new NotFoundException('Incident not found');
    if (dto.version && new Date(dto.version).getTime() !== incident.updatedAt.getTime()) {
      throw new ConflictException('Someone in race control already updated this incident. Reload to see it.');
    }
    const now = new Date();
    const claimed = await this.prisma.incident.updateMany({
      where: { id, updatedAt: incident.updatedAt },
      data: {
        status: dto.status,
        acknowledgedAt: dto.status === 'OPEN' ? incident.acknowledgedAt : (incident.acknowledgedAt ?? now),
        resolvedAt: dto.status === 'RESOLVED' ? now : null,
        resolutionNote: dto.resolutionNote?.trim() || incident.resolutionNote,
        handledBy: actor?.email ?? incident.handledBy,
      },
    });
    if (claimed.count === 0) throw new ConflictException('Someone in race control already updated this incident. Reload to see it.');
    const updated = await this.prisma.incident.findUniqueOrThrow({ where: { id } });
    if (dto.status !== incident.status) {
      const word = dto.status === 'RESOLVED' ? 'resolved' : dto.status === 'ACKNOWLEDGED' ? 'acknowledged' : 're-opened';
      const line = `Race control ${word} your report at ${incident.location}${dto.status === 'RESOLVED' && updated.resolutionNote ? `: ${updated.resolutionNote}` : '.'}`;
      if (incident.volunteerId) await logVolunteerEvent(this.prisma, incident.volunteerId, line, 'INCIDENT', id);
      await this.notifications.notifyUser({ userId: incident.reporterId, category: 'RACE', title: `Your report was ${word}`, message: line, href: VOLUNTEER_HREF.incidents });
    }
    if (actor) {
      await this.audit(actor, 'INCIDENT_UPDATED', `Incident ${incident.type} at ${incident.location}: ${incident.status} -> ${dto.status}${dto.resolutionNote?.trim() ? ` (${dto.resolutionNote.trim()})` : ''}`, incident.volunteerId ?? id);
    }
    return updated;
  }

  async createIncidentByStaff(actor: VolunteerStaffActor, dto: CreateIncidentDto) {
    const isSos = Boolean(dto.isSos);
    const incident = await this.prisma.incident.create({
      data: {
        reporterId: actor.id,
        volunteerId: null,
        type: dto.type,
        severity: isSos ? 'CRITICAL' : dto.severity,
        isSos,
        location: dto.location?.trim() || 'Race Control',
        latitude: dto.latitude ?? null,
        longitude: dto.longitude ?? null,
        runnerBib: dto.runnerBib?.trim().toUpperCase() || null,
        description: dto.description.trim(),
        handledBy: actor.email,
      },
    });
    await this.audit(actor, 'INCIDENT_CREATED', `Logged ${incident.type} incident at ${incident.location} (${incident.severity})`, incident.id);
    return incident;
  }

  async deleteIncident(id: string, actor: VolunteerStaffActor) {
    const existing = await this.prisma.incident.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Incident not found.');
    await this.prisma.incident.delete({ where: { id } });
    await this.audit(actor, 'INCIDENT_DELETED', `Deleted incident ${existing.type} at ${existing.location} (${existing.status})`, id);
    return { deleted: true };
  }
}
