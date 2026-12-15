import type { NotificationsService, NotifyAdminsInput, NotifyUserInput } from '../../src/modules/notifications/notifications.service';

/** Records what a service would notify, without a database. */
export class FakeNotifications {
  users: NotifyUserInput[] = [];
  bulk: Array<{ userIds: string[]; title: string; message: string; href?: string }> = [];
  admins: NotifyAdminsInput[] = [];

  async notifyUser(input: NotifyUserInput) {
    this.users.push(input);
    return null;
  }

  async notifyUsers(input: { userIds: string[]; title: string; message: string }) {
    this.bulk.push(input);
    return { count: input.userIds.length };
  }

  async notifyAdmins(input: NotifyAdminsInput) {
    this.admins.push(input);
    return { count: 0 };
  }

  asService(): NotificationsService {
    return this as unknown as NotificationsService;
  }
}
