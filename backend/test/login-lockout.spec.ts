import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { LOGIN_LOCK_MS, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS, LoginLockout } from '../src/modules/auth/login-lockout';

describe('LoginLockout', () => {
  const clock = () => {
    let t = 1_000_000;
    return { now: () => t, advance: (ms: number) => (t += ms) };
  };

  it('locks after the maximum failures and unlocks after the lock period', () => {
    const c = clock();
    const lockout = new LoginLockout(c.now);
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i++) lockout.recordFailure('a@example.com');
    assert.equal(lockout.retryAfterMs('a@example.com'), 0);
    lockout.recordFailure('a@example.com');
    assert.equal(lockout.retryAfterMs('a@example.com'), LOGIN_LOCK_MS);
    c.advance(LOGIN_LOCK_MS);
    assert.equal(lockout.retryAfterMs('a@example.com'), 0);
  });

  it('forgets failures older than the window', () => {
    const c = clock();
    const lockout = new LoginLockout(c.now);
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i++) lockout.recordFailure('b@example.com');
    c.advance(LOGIN_WINDOW_MS + 1);
    lockout.recordFailure('b@example.com');
    assert.equal(lockout.retryAfterMs('b@example.com'), 0);
  });

  it('treats case and spaces as the same identifier, and success resets', () => {
    const lockout = new LoginLockout();
    for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i++) lockout.recordFailure(' C@Example.com ');
    lockout.recordSuccess('c@example.com');
    lockout.recordFailure('c@example.com');
    assert.equal(lockout.retryAfterMs('c@example.com'), 0);
  });
});
