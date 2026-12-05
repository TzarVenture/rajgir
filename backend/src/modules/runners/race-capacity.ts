import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/**
 * Race category capacity, enforced inside the transaction that creates (or moves) registrations.
 *
 * The category row is locked with SELECT ... FOR UPDATE, so concurrent sign-ups for the same
 * category queue behind each other and cannot both take the last place. Every registration counts
 * towards capacity, paid or not (an unpaid entry still holds its place).
 *
 * `adding` is how many registrations the caller is about to add to this category.
 */
export async function reserveCategoryPlaces(tx: Prisma.TransactionClient, categoryId: string, adding = 1): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ distance: string; capacity: number; is_active: boolean }>>`
    SELECT distance, capacity, is_active FROM race_categories WHERE id = ${categoryId}::uuid FOR UPDATE`;
  const category = rows[0];
  if (!category) throw new BadRequestException('This race category no longer exists. Please choose another one.');
  if (!category.is_active) throw new BadRequestException(`Registrations for ${category.distance} are closed.`);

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
