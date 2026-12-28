import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { StorageService } from '../src/modules/storage/storage.service';
import { TourismPartnerService } from '../src/modules/tourism/tourism-partner.service';
import { addDays, todayInIndia } from '../src/modules/tourism/tourism.rules';
import { TourismService } from '../src/modules/tourism/tourism.service';
import { FakeNotifications } from './support/notificationsFake';

/**
 * Guest reviews and the conversation under them, against a real PostgreSQL database with all migrations applied:
 * who may review, one thread shown everywhere, host / admin badges, edits, deletes, reports that keep a copy of the
 * text, and staff acting on a report in one step.
 *
 * Runs only when TEST_DATABASE_URL points at a disposable database. NEVER a shared or production one.
 */
const url = process.env.TEST_DATABASE_URL;

async function failure(promise: Promise<unknown>): Promise<{ status: number; message: string }> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpException, `expected an HTTP error, got ${String(err)}`);
    const body = err.getResponse() as string | { message: string };
    return { status: err.getStatus(), message: typeof body === 'string' ? body : String(body.message) };
  }
  assert.fail('expected the call to fail');
}

describe('tourism reviews and replies (PostgreSQL)', { skip: !url && 'set TEST_DATABASE_URL to a disposable database' }, () => {
  let prisma: PrismaClient;
  let notes: FakeNotifications;
  let partners: TourismPartnerService;
  let tourism: TourismService;
  const tag = Math.random().toString(36).slice(2, 8);
  const userIds: string[] = [];
  const today = todayInIndia();

  type U = { id: string; role: string; firstName: string; lastName: string; email: string };
  let guest: U;
  let other: U;
  let host: U;
  let admin: U;
  let partnerId: string;
  let packageId: string;

  async function newUser(firstName: string, role: 'RUNNER' | 'TOURISM_PARTNER' | 'SUPER_ADMIN' = 'RUNNER'): Promise<U> {
    const u = await prisma.user.create({
      data: { firstName, lastName: 'Verma', email: `${firstName.toLowerCase()}-${tag}@example.com`, phone: String(Math.floor(6e9 + Math.random() * 3e9)), role, status: 'ACTIVE' },
    });
    userIds.push(u.id);
    return { id: u.id, role, firstName, lastName: 'Verma', email: u.email };
  }

  let n = 0;
  async function newBooking(userId: string, status: string, startOffset: number, nights = 2) {
    n += 1;
    const startDate = addDays(today, startOffset);
    return prisma.tourismBooking.create({
      data: {
        reference: `RV${tag}${n}`.slice(0, 16).toUpperCase(),
        packageId,
        partnerId,
        userId,
        kind: 'STAY',
        packageTitle: 'Deluxe room',
        partnerName: 'Hotel Ratna',
        startDate,
        endDate: addDays(startDate, nights),
        units: 1,
        guests: 2,
        unitPriceInr: 3000,
        totalInr: 6000,
        guestName: 'Asha Kumari Verma',
        guestPhone: '9876543210',
        guestEmail: 'asha@example.com',
        status,
      },
    });
  }

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    notes = new FakeNotifications();
    partners = new TourismPartnerService(prisma as never, {} as StorageService, notes.asService());
    tourism = new TourismService(prisma as never, {} as StorageService, notes.asService());
    guest = await newUser('Asha');
    other = await newUser('Ravi');
    host = await newUser('Mohan', 'TOURISM_PARTNER');
    admin = await newUser('Staff', 'SUPER_ADMIN');
    const profile = await prisma.tourismProfile.create({
      data: { userId: host.id, businessName: `Hotel Ratna ${tag}`, serviceType: 'Hotel / Resort', location: 'Rajgir', inventoryCapacity: '20 rooms', status: 'approved' },
    });
    partnerId = profile.id;
    const pkg = await prisma.tourismPackage.create({
      data: {
        partnerId,
        kind: 'STAY',
        title: 'Deluxe room',
        summary: 'A double room near the start line.',
        description: 'A quiet double room with breakfast.',
        priceInr: 3000,
        capacityPerDay: 2,
        availableFrom: addDays(today, -30),
        availableTo: addDays(today, 60),
        cancellationPolicy: 'Free cancellation until 7 days before arrival.',
        status: 'APPROVED',
      },
    });
    packageId = pkg.id;
  });

  after(async () => {
    if (!prisma) return;
    await prisma.tourismReviewReport.deleteMany({ where: { reporterId: { in: userIds } } });
    await prisma.tourismBooking.deleteMany({ where: { partnerId } });
    await prisma.tourismPackage.deleteMany({ where: { partnerId } });
    await prisma.tourismProfile.deleteMany({ where: { id: partnerId } });
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('a guest reviews only after the stay; the conversation shows on the package page, My trips and the host dashboard', async () => {
    const upcoming = await newBooking(guest.id, 'CONFIRMED', 5);
    assert.match((await failure(partners.writeReview(guest.id, upcoming.id, { rating: 5 }))).message, /once your stay/);

    const stayed = await newBooking(guest.id, 'CONFIRMED', -3); // ended yesterday
    const review = await partners.writeReview(guest.id, stayed.id, { rating: 4, comment: '  Clean rooms, friendly staff.  ' });
    assert.equal(review.authorName, 'Asha V.');
    assert.equal(review.comment, 'Clean rooms, friendly staff.');
    assert.ok(notes.users.some((x) => x.userId === host.id && /4★/.test(x.title)));

    // Host, staff and another member reply; each is badged by who they are, not by anything the client sends.
    const hostReply = await partners.addReply(host, review.id, 'Thank you, Asha!');
    assert.equal(hostReply.authorRole, 'OWNER');
    assert.equal(hostReply.authorName, `Hotel Ratna ${tag}`);
    const staffReply = await partners.addReply(admin, review.id, 'Thanks for staying with a partner hotel.');
    assert.equal(staffReply.authorRole, 'ADMIN');
    const memberReply = await partners.addReply(other, review.id, 'Was breakfast early enough for race morning?');
    assert.equal(memberReply.authorRole, 'USER');
    assert.equal(memberReply.authorName, 'Ravi V.');
    // The guest hears about replies to their review, the host about replies from others; nobody about their own.
    assert.ok(notes.users.some((x) => x.userId === guest.id && x.href === `/tourism/${packageId}#review-${review.id}`));
    assert.ok(notes.users.some((x) => x.userId === host.id && /New reply/.test(x.title)));

    // A double click posts once; empty or too long is refused.
    const again = await partners.addReply(other, review.id, 'Was breakfast early enough for race morning?');
    assert.equal(again.id, memberReply.id);
    assert.equal((await failure(partners.addReply(other, review.id, '   '))).status, 400);
    assert.equal((await failure(partners.addReply(other, review.id, 'x'.repeat(1001)))).status, 400);

    // Same thread everywhere, oldest message first.
    const page = await tourism.getPublicPackage(packageId);
    const onPage = page.reviews.find((r) => r.id === review.id)!;
    assert.deepEqual(onPage.replies.map((r) => r.id), [hostReply.id, staffReply.id, memberReply.id]);
    const trip = (await tourism.listMyBookings(guest.id)).find((b) => b.id === stayed.id)!;
    assert.equal(trip.review!.replies.length, 3);
    const dash = await partners.partnerReviews(host.id);
    assert.equal(dash.reviews.find((r) => r.id === review.id)!.replies.length, 3);
    const hotel = await tourism.getPublicPartner(partnerId);
    assert.equal(hotel.reviews.find((r) => r.id === review.id)!.replies.length, 3);
  });

  it('authors edit (marked edited) and delete their own words; nobody else can, except staff', async () => {
    const stayed = await newBooking(other.id, 'CHECKED_IN', -1);
    const review = await partners.writeReview(other.id, stayed.id, { rating: 2, comment: 'Noisy at night.' });
    const reply = await partners.addReply(guest, review.id, 'Same for me.');

    const edited = await partners.updateReply(guest.id, reply.id, 'Same for me, room 12.');
    assert.equal(edited.body, 'Same for me, room 12.');
    assert.ok(edited.editedAt);
    assert.equal((await failure(partners.updateReply(host.id, reply.id, 'changed'))).status, 403);
    assert.equal((await failure(partners.deleteReply({ id: host.id, role: 'TOURISM_PARTNER' }, reply.id))).status, 403);
    assert.equal((await failure(partners.deleteReview({ id: host.id, role: 'TOURISM_PARTNER' }, review.id))).status, 403);

    await partners.deleteReply({ id: guest.id, role: 'RUNNER' }, reply.id);
    assert.equal(await prisma.tourismReviewReply.count({ where: { id: reply.id } }), 0);
    await partners.deleteReview({ id: other.id, role: 'RUNNER' }, review.id);
    assert.equal(await prisma.tourismReview.count({ where: { id: review.id } }), 0);
  });

  it('anyone signed in reports (not their own, once); staff act in one step and the report keeps a copy', async () => {
    const stayed = await newBooking(guest.id, 'CHECKED_IN', -2);
    const review = await partners.writeReview(guest.id, stayed.id, { rating: 1, comment: 'Call me on 98765 43210 for a cheaper deal.' });
    const rude = await partners.addReply(other, review.id, 'Rude words here.');

    assert.equal((await failure(partners.report(guest.id, { reviewId: review.id }, 'mine'))).status, 400);
    assert.equal((await partners.report(host.id, { reviewId: review.id }, 'Shares a phone number')).alreadyReported, false);
    assert.equal((await partners.report(host.id, { reviewId: review.id }, 'Shares a phone number')).alreadyReported, true);
    await partners.report(other.id, { reviewId: review.id }, 'Spam');
    await partners.report(guest.id, { replyId: rude.id }, 'Abusive');
    assert.ok(notes.admins.some((a) => a.href === '/admin/tourism/reviews'));

    // Deleting the reply through its report closes that report, keeps its copy, and tells the reporter.
    const replyReport = (await partners.adminListReports('OPEN')).find((r) => r.replyId === rude.id)!;
    assert.equal(replyReport.kind, 'REPLY');
    assert.equal(replyReport.snapshot, 'Rude words here.');
    const staffActor = { id: admin.id, email: admin.email, role: 'SUPER_ADMIN' };
    await partners.adminResolveReport(staffActor, replyReport.id, { status: 'RESOLVED', action: 'DELETE_REPLY' });
    const closedReply = (await partners.adminListReports()).find((r) => r.id === replyReport.id)!;
    assert.equal(closedReply.status, 'RESOLVED');
    assert.equal(closedReply.action, 'DELETED_REPLY');
    assert.equal(closedReply.contentRemoved, true);
    assert.equal(closedReply.snapshot, 'Rude words here.');
    assert.ok(notes.users.some((x) => x.userId === guest.id && /Thanks for your report/.test(x.title)));

    // Hiding the review answers both reports about it at once; the guest is told why; it leaves the public page.
    const reviewReport = (await partners.adminListReports('OPEN')).find((r) => r.reviewId === review.id && !r.replyId)!;
    const res = await partners.adminResolveReport(staffActor, reviewReport.id, { status: 'RESOLVED', action: 'HIDE_REVIEW', note: 'Shares a phone number.' });
    assert.equal(res.closed, 2);
    assert.equal((await prisma.tourismReview.findUnique({ where: { id: review.id } }))!.hidden, true);
    assert.ok(notes.users.some((x) => x.userId === guest.id && x.message === 'Shares a phone number.'));
    assert.ok(!(await tourism.getPublicPackage(packageId)).reviews.some((r) => r.id === review.id));
    assert.equal((await failure(partners.adminResolveReport(staffActor, reviewReport.id, { status: 'DISMISSED' }))).status, 409);
    // A hidden review takes no new replies.
    assert.equal((await failure(partners.addReply(other, review.id, 'hello'))).status, 404);

    // Deleting a review keeps the reports on it (and on its replies) readable and closes them together.
    const stayed2 = await newBooking(other.id, 'CHECKED_IN', -2);
    const r2 = await partners.writeReview(other.id, stayed2.id, { rating: 1, comment: 'Fake review.' });
    const r2reply = await partners.addReply(other, r2.id, 'More spam.');
    await partners.report(host.id, { reviewId: r2.id }, 'Fake');
    await partners.report(guest.id, { replyId: r2reply.id }, 'Spam');
    const r2report = (await partners.adminListReports('OPEN')).find((r) => r.reviewId === r2.id && !r.replyId)!;
    const del = await partners.adminResolveReport(staffActor, r2report.id, { status: 'RESOLVED', action: 'DELETE_REVIEW' });
    assert.equal(del.closed, 2);
    const left = (await partners.adminListReports()).filter((r) => r.id === r2report.id || r.snapshot === 'More spam.');
    assert.equal(left.length, 2);
    assert.ok(left.every((r) => r.status === 'RESOLVED' && r.contentRemoved));
    assert.equal(await prisma.tourismReviewReport.count({ where: { status: 'OPEN', reporterId: { in: userIds } } }), 0);
  });
});
