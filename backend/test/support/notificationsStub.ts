import type { NotificationsService } from '../../src/modules/notifications/notifications.service';

/**
 * Notifications are not what these tests check: every method does nothing and resolves.
 * `then` (and symbols) must stay undefined, or Nest's DI would mistake this object for a promise and wait forever.
 */
export const noopNotifications = new Proxy(
  {},
  { get: (_target, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : async () => undefined) },
) as unknown as NotificationsService;
