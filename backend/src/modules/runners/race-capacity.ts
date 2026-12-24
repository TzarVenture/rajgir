import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { registrationClosedMessage } from './registration-window';

export interface AppealApplicant {
  userId?: string;
  email?: string;
}

/**
 * Checks whether a specific runner has an approved, unexpired late-entry appeal for `categoryId`.
 * Returns the matching appeal id if valid, or null otherwise.
 */
export async function findApprovedLateAppeal(
  tx: Pick<Prisma.TransactionClient, 'runnerLateAppeal'>,
  categoryId: string,
  applicant?: AppealApplicant,
  now: Date = new Date(),
): Promise<string | null> {
  const filters: Prisma.RunnerLateAppealWhereInput[] = [];
  if (applicant?.userId) filters.push({ userId: applicant.userId });
  const normalizedEmail = applicant?.email?.trim().toLowerCase();
  if (normalizedEmail) filters.push({ email: normalizedEmail });
  if (filters.length === 0) return null;

  const appeal = await tx.runnerLateAppeal.findFirst({
    where: {
      categoryId,
      status: 'APPROVED',
      expiresAt: { gt: now },
      OR: filters,
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  return appeal?.id ?? null;
}

/**
 * Race category capacity and availability, enforced inside the transaction that creates (or moves)
 * registrations. This is the single authoritative check: runner registration, choosing a race later
 * from the portal, organisation rosters and category changes all go through it.
 *
 * The category row is locked with SELECT ... FOR UPDATE, so concurrent sign-ups for the same
 * category queue behind each other and cannot both take the last place. Every registration counts
 * towards capacity, paid or not (an unpaid entry still holds its place). A category takes entries
 * only while it is active and inside its registration window (unless the runner holds an approved,
 * unexpired late-entry appeal, which is used up here, in the same transaction).
 *
 * `adding` is how many registrations the caller is about to add to this category.
 */
export async function reserveCategoryPlaces(
  tx: Prisma.TransactionClient,
  categoryId: string,
  adding = 1,
  now: Date = new Date(),
  applicant?: AppealApplicant,
): Promise<void> {
  const rows = await tx.$queryRaw<
    Array<{ distance: string; capacity: number; is_active: boolean; registration_opens_at: Date | null; registration_closes_at: Date | null }>
  >`
    SELECT distance, capacity, is_active, registration_opens_at, registration_closes_at
    FROM race_categories WHERE id = ${categoryId}::uuid FOR UPDATE`;
  const category = rows[0];
  if (!category) throw new BadRequestException('This race category no longer exists. Please choose another one.');

  const closedMsg = !category.is_active
    ? `Registrations for ${category.distance} are closed.`
    : registrationClosedMessage(
        category.distance,
        { registrationOpensAt: category.registration_opens_at ?? null, registrationClosesAt: category.registration_closes_at ?? null },
        now,
      );

  if (closedMsg) {
    const appealId = adding === 1 ? await findApprovedLateAppeal(tx, categoryId, applicant, now) : null;
    if (!appealId) {
      throw new BadRequestException({ code: 'REGISTRATION_CLOSED', message: closedMsg });
    }
    // The pass is used up the moment it reserves the place (same transaction), so one approval
    // gives exactly one entry: revoking and registering again needs a new appeal (re-appeals are
    // allowed). If capacity below refuses the entry, the transaction rolls this back too.
    await tx.runnerLateAppeal.update({ where: { id: appealId }, data: { status: 'USED', usedAt: now } });
  }

  const used = await tx.runnerRegistration.count({ where: { raceCategoryId: categoryId } });
  if (used + adding > category.capacity) {
    const left = Math.max(0, category.capacity - used);
    throw new ConflictException({
      code: 'CATEGORY_FULL',
      message:
        left === 0
          ? `${category.distance} is full. Please choose another category.`
          : `Only ${left} place${left === 1 ? '' : 's'} left in ${category.distance}.`,
      spotsLeft: left,
    });
  }
}

/**
 * Whether someone may start paying for this category now. Throws when it is closed (unless they
 * hold an approved late-entry pass, whose id is returned) or full. Nothing is reserved: the place is
 * taken only when the payment confirms, so a race can end slightly over capacity.
 */
export async function assertCategoryOpen(
  db: Pick<Prisma.TransactionClient, 'runnerLateAppeal' | 'runnerRegistration'>,
  category: { id: string; distance: string; capacity: number; isActive: boolean; registrationOpensAt: Date | null; registrationClosesAt: Date | null },
  applicant?: AppealApplicant,
): Promise<{ lateAppealId: string | null }> {
  const closedMsg = !category.isActive
    ? `Registrations for ${category.distance} are closed.`
    : registrationClosedMessage(category.distance, category);
  let lateAppealId: string | null = null;
  if (closedMsg) {
    lateAppealId = await findApprovedLateAppeal(db, category.id, applicant);
    if (!lateAppealId) throw new BadRequestException({ code: 'REGISTRATION_CLOSED', message: closedMsg });
  }
  const used = await db.runnerRegistration.count({ where: { raceCategoryId: category.id } });
  if (used >= category.capacity) {
    throw new ConflictException({ code: 'CATEGORY_FULL', message: `${category.distance} is full. Please choose another category.`, spotsLeft: 0 });
  }
  return { lateAppealId };
}
