import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { validatedGroupRegistration } from '../src/modules/registrations/registrations.service';

/**
 * The public "create account + register" route for groups and partners takes a free-form
 * `registration` object. It must be validated exactly like the signed-in routes.
 */
describe('public group registration is validated like the signed-in routes', () => {
  const team = { teamName: 'Patna Striders', city: 'Patna', estimatedMembers: 12 };

  it('accepts a valid form and drops unknown fields', async () => {
    const reg = await validatedGroupRegistration('team', { ...team, role: 'SUPER_ADMIN', status: 'ACTIVE' });
    assert.equal(reg.teamName, 'Patna Striders');
    assert.equal(reg.role, undefined);
    assert.equal(reg.status, undefined);
  });

  it('rejects missing required fields instead of saving "undefined"', async () => {
    await assert.rejects(validatedGroupRegistration('team', { city: 'Patna', estimatedMembers: 12 }), BadRequestException);
    await assert.rejects(validatedGroupRegistration('corporate', {}), BadRequestException);
  });

  it('rejects values longer than their database columns', async () => {
    await assert.rejects(validatedGroupRegistration('team', { ...team, teamName: 'x'.repeat(129) }), (err: unknown) => {
      assert.ok(err instanceof BadRequestException);
      assert.match(JSON.stringify(err.getResponse()), /teamName/);
      return true;
    });
  });

  it('rejects a missing or non-object registration', async () => {
    await assert.rejects(validatedGroupRegistration('sponsor', undefined), BadRequestException);
    await assert.rejects(validatedGroupRegistration('vendor', 'text'), BadRequestException);
  });
});
