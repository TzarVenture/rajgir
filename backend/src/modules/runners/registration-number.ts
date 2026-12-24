import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

function generate(distance: string): string {
  const cleanDist = distance.replace(/[^0-9]/g, '');
  const prefix = cleanDist ? `${cleanDist}K` : 'OPEN';
  return `RJG-2027-${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

/**
 * Runs `create` with a fresh random registration number, retrying when that number is already
 * taken. `create` must be a whole transaction: PostgreSQL aborts it on the clash.
 */
export async function withRegistrationNumber<T>(distance: string, create: (registrationNumber: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await create(generate(distance));
    } catch (error) {
      const clash = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      if (!clash || !JSON.stringify(error.meta?.target ?? '').includes('registration_number')) throw error;
    }
  }
  throw new BadRequestException('We could not generate a registration number. Please try again.');
}
