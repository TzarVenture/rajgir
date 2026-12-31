import { Prisma } from '@prisma/client';
import { normalizeReferralCode } from './influencers.rules';

type Db = Pick<Prisma.TransactionClient, 'referralLink' | 'referralAttribution'>;

/** The link behind a code, only while it works: switched on, influencer approved with a working login, referral access enabled. */
export async function findWorkingLink(db: Pick<Db, 'referralLink'>, rawCode: string | null | undefined) {
  const code = normalizeReferralCode(rawCode);
  if (!code) return null;
  return db.referralLink.findFirst({
    where: { code, isActive: true, influencer: { status: 'approved', referralStatus: 'enabled', user: { role: 'INFLUENCER', status: { not: 'SUSPENDED' } } } },
    select: { id: true, destination: true, influencer: { select: { userId: true } } },
  });
}

/** Credits a brand new account to a link. Returns whether it was credited. */
export async function creditSignup(db: Db, userId: string, code: string | null | undefined): Promise<boolean> {
  const link = await findWorkingLink(db, code);
  if (!link || link.influencer.userId === userId) return false;
  await db.referralAttribution.create({ data: { userId, linkId: link.id } });
  return true;
}
