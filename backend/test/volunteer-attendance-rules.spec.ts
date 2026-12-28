import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { networkTracker, personTracker, rateLimits, tokenSubject } from '../src/common/guards/rate-limit';
import { attendanceState, badgeCode, istDay, istDayStart, matchesFilter, verifyBadgeCode } from '../src/modules/volunteers/volunteers.rules';

const jwt = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;
const USER = '6f1c2b8e-9d4a-4c1e-8f2b-1a2b3c4d5e6f';

describe('rate limit buckets', () => {
  it('counts a signed-in person by their user id, so people sharing one mobile network IP do not block each other', () => {
    const a = { ip: '49.36.1.1', headers: { authorization: `Bearer ${jwt({ sub: USER })}` } };
    const b = { ip: '49.36.1.1', headers: { authorization: `Bearer ${jwt({ sub: '0f1c2b8e-9d4a-4c1e-8f2b-1a2b3c4d5e6f' })}` } };
    assert.equal(personTracker(a), `user:${USER}`);
    assert.notEqual(personTracker(a), personTracker(b));
    assert.equal(networkTracker(a), networkTracker(b), 'the network ceiling still counts them together');
  });

  it('falls back to the IP without a usable token', () => {
    assert.equal(personTracker({ ip: '1.2.3.4', headers: {} }), 'ip:1.2.3.4');
    assert.equal(personTracker({ ip: '1.2.3.4', headers: { authorization: 'Bearer not-a-jwt' } }), 'ip:1.2.3.4');
    assert.equal(tokenSubject({ headers: { authorization: `Bearer ${jwt({ sub: 'admin' })}` } }), null, 'sub must be a user id');
    assert.equal(tokenSubject({ headers: { authorization: `Basic ${jwt({ sub: USER })}` } }), null);
  });

  it('has a per-person limit and a higher per-network ceiling, both configurable', () => {
    const [person, network] = rateLimits({});
    assert.equal(person.name, 'default');
    assert.equal(person.limit, 120);
    assert.equal(network.name, 'ip');
    assert.ok((network.limit as number) > (person.limit as number));
    const custom = rateLimits({ RATE_LIMIT_PER_USER: '200', RATE_LIMIT_PER_IP: '3000' });
    assert.deepEqual(custom.map((t) => t.limit), [200, 3000]);
    assert.deepEqual(rateLimits({ RATE_LIMIT_PER_USER: 'lots' }).map((t) => t.limit), [120, 1500]);
  });
});

describe('signed badge QR', () => {
  const secret = 'a-test-secret-of-32-characters!!';
  const id = '1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9';

  it('a genuine badge verifies; a changed id, signature or prefix does not', () => {
    const code = badgeCode(id, secret)!;
    assert.match(code, /^RMV1\./);
    assert.equal(verifyBadgeCode(code, secret), id);
    const otherId = '9b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9';
    assert.equal(verifyBadgeCode(code.replace(id, otherId), secret), null, 'someone else\'s id with this signature');
    assert.equal(verifyBadgeCode(`${code.slice(0, -2)}xx`, secret), null);
    assert.equal(verifyBadgeCode(`RAJGIR-VOLUNTEER:${id}`, secret), null, 'old unsigned badges are refused');
    assert.equal(verifyBadgeCode(code, 'another-secret-of-32-characters!!'), null);
  });

  it('without a secret there is no code and nothing verifies', () => {
    assert.equal(badgeCode(id, null), null);
    assert.equal(verifyBadgeCode('RMV1.x.y', null), null);
  });
});

describe('attendance states', () => {
  const shift = { startsAt: new Date('2027-11-21T00:00:00Z'), endsAt: new Date('2027-11-21T06:00:00Z') };
  const t = (iso: string) => new Date(iso);

  it('works out upcoming, not arrived, missed, on duty, no check-out and completed, with late check-ins', () => {
    assert.equal(attendanceState(shift, [], t('2027-11-20T23:00:00Z')).state, 'UPCOMING');
    assert.equal(attendanceState(shift, [], t('2027-11-21T01:00:00Z')).state, 'NOT_ARRIVED');
    assert.equal(attendanceState(shift, [], t('2027-11-21T07:00:00Z')).state, 'MISSED');
    const onTime = [{ checkInAt: t('2027-11-21T00:10:00Z'), checkOutAt: null }];
    assert.deepEqual(attendanceState(shift, onTime, t('2027-11-21T03:00:00Z')), { state: 'ON_DUTY', late: false });
    assert.deepEqual(attendanceState(shift, onTime, t('2027-11-21T07:00:00Z')), { state: 'NO_CHECKOUT', late: false });
    const late = [{ checkInAt: t('2027-11-21T00:40:00Z'), checkOutAt: t('2027-11-21T06:00:00Z') }];
    assert.deepEqual(attendanceState(shift, late, t('2027-11-21T07:00:00Z')), { state: 'COMPLETED', late: true });
  });

  it('filters rows the way the register tabs do', () => {
    const row = (state: string, late = false, autoCheckedOut = false) => ({ state: state as never, late, autoCheckedOut });
    assert.ok(matchesFilter(row('COMPLETED'), 'present'));
    assert.ok(matchesFilter(row('NOT_ARRIVED'), 'absent') && matchesFilter(row('MISSED'), 'absent'));
    assert.ok(matchesFilter(row('COMPLETED', false, true), 'no_checkout'), 'auto check-outs show under no check-out');
    assert.ok(!matchesFilter(row('UPCOMING'), 'present'));
    assert.ok(matchesFilter(row('COMPLETED', true), 'late'));
  });

  it('counts days in India time', () => {
    assert.equal(istDay(t('2027-11-20T19:00:00Z')), '2027-11-21', '00:30 IST is already the 21st');
    assert.equal(istDayStart('2027-11-21').toISOString(), '2027-11-20T18:30:00.000Z');
  });
});
