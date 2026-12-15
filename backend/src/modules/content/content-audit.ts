import type { PrismaService } from '../../prisma/prisma.service';
import type { AuthContext } from '../../common/decorators/current-user.decorator';

/** Who made a content change (for audit logs and "updated by"). */
export interface ContentActor {
  id: string;
  email: string;
  role: string;
}

export function contentActor(auth: AuthContext): ContentActor {
  return { id: auth.dbUser.id, email: auth.dbUser.email ?? auth.authUser.email ?? 'unknown', role: auth.dbUser.role ?? 'UNKNOWN' };
}

/** Same audit_logs table the rest of the admin console writes to, so /admin/audit-logs shows content changes too. */
export async function auditContent(prisma: PrismaService, actor: ContentActor, action: string, targetType: string, summary: string, targetId?: string) {
  await prisma.auditLog.create({
    data: { actorEmail: actor.email.slice(0, 160), actorRole: actor.role.slice(0, 32), action, targetType, targetId: targetId ?? null, summary: summary.slice(0, 400) },
  });
}
