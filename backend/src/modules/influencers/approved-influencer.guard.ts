import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** Lets only influencers approved by staff through. Use after @Roles(Role.INFLUENCER). */
@Injectable()
export class ApprovedInfluencerGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const userId = context.switchToHttp().getRequest().auth?.dbUser?.id as string | undefined;
    const row = userId ? await this.prisma.influencer.findUnique({ where: { userId }, select: { status: true } }) : null;
    if (row?.status !== 'approved') throw new ForbiddenException('This opens once the organisers approve your influencer profile.');
    return true;
  }
}
