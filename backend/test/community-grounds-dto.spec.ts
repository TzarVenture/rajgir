import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateCommunityDto, UpdateCommunityDto } from '../src/modules/communities/dto/community.dto';

const base = { name: 'Rajgir Road Runners', description: 'Weekend long runs and race-day support.', city: 'Patna' };
const errorsOf = (cls: any, body: object) => {
  const dto = plainToInstance(cls, body);
  const flat = (errs: any[]): string[] => errs.flatMap((e) => [...Object.values(e.constraints ?? {}), ...flat(e.children ?? [])] as string[]);
  return { dto, messages: flat(validateSync(dto as object, { whitelist: true, forbidNonWhitelisted: true })) };
};

describe('community ground: request validation', () => {
  it('a new community needs exactly one ground (an object, not a list)', () => {
    assert.ok(errorsOf(CreateCommunityDto, base).messages.some((m) => m.includes('ground')));
    assert.ok(errorsOf(CreateCommunityDto, { ...base, ground: [{ name: 'A' }, { name: 'B' }] }).messages.length > 0);
    assert.ok(errorsOf(CreateCommunityDto, { ...base, grounds: [{ name: 'Gandhi Maidan' }] }).messages.length > 0); // old list field refused
    assert.deepEqual(errorsOf(CreateCommunityDto, { ...base, ground: { name: 'Gandhi Maidan' } }).messages, []);
  });

  it('checks the ground: name required, lengths, and only Google Maps links', () => {
    const one = (g: object) => errorsOf(CreateCommunityDto, { ...base, ground: g }).messages;
    assert.ok(one({ name: ' ' }).some((m) => m.includes('Ground name')));
    assert.ok(one({ name: 'Maidan', area: 'x'.repeat(121) }).some((m) => m.includes('Area')));
    assert.ok(one({ name: 'Maidan', schedule: 'x'.repeat(81) }).length > 0);
    assert.ok(one({ name: 'Maidan', meetingNote: 'x'.repeat(201) }).length > 0);
    for (const bad of ['http://maps.app.goo.gl/x', 'https://evil.example.com/maps', 'javascript:alert(1)', 'https://google.com.evil.io/maps', 'https://maps.app.goo.gl/a b']) {
      assert.ok(one({ name: 'Maidan', mapUrl: bad }).some((m) => m.includes('Google Maps')), bad);
    }
    for (const good of ['https://maps.app.goo.gl/AbC123', 'https://www.google.com/maps/place/Rajgir', 'https://www.google.co.in/maps/@25.02,85.42,15z', 'https://maps.google.com/?q=25.02,85.42', 'https://goo.gl/maps/xyz']) {
      assert.deepEqual(one({ name: 'Maidan', mapUrl: good }), [], good);
    }
    assert.ok(one({ name: 'Maidan', extra: 'nope' }).length > 0); // unknown fields are refused
  });

  it('blank optional fields become null; editing the ground is optional', () => {
    const { dto } = errorsOf(CreateCommunityDto, { ...base, ground: { name: '  Maidan  ', area: '  ', mapUrl: '' } });
    const g = (dto as CreateCommunityDto).ground;
    assert.deepEqual([g.name, g.area, g.mapUrl], ['Maidan', null, null]);
    assert.deepEqual(errorsOf(UpdateCommunityDto, { name: 'New name' }).messages, []);
    assert.ok(errorsOf(UpdateCommunityDto, { ground: 'Gandhi Maidan' }).messages.length > 0);
  });
});
