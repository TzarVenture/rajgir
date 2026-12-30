import { ConflictException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import * as assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { BibsService } from '../src/modules/bibs/bibs.service';

/**
 * Real-Postgres test for sequential bib numbering & gap-filling SQL.
 * Skips automatically unless TEST_DATABASE_URL is set.
 */
const url = process.env.TEST_DATABASE_URL;

describe('BibsService (real Postgres)', { skip: !url ? 'TEST_DATABASE_URL not set' : false }, () => {
  let prisma: PrismaClient;
  let bibs: BibsService;
  const tag = randomUUID().slice(0, 8);
  const categoryIds: string[] = [];
  const createdBibs: string[] = [];
  const createdSettings: string[] = [];

  before(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    bibs = new BibsService(prisma as any);
  });

  after(async () => {
    if (!prisma) return;
    if (createdBibs.length) await prisma.bib.deleteMany({ where: { bibNumber: { in: createdBibs } } });
    if (createdSettings.length) await prisma.platformSetting.deleteMany({ where: { key: { in: createdSettings } } });
    if (categoryIds.length) await prisma.eventCategoryConfig.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.$disconnect();
  });

  it('allocates sequentially via SQL MAX() and fills gaps when upper bound is reached', async () => {
    const distance = `99K-${tag}`;
    const settingKey = `bib_range_${distance.toUpperCase()}`;
    const cat = await prisma.eventCategoryConfig.create({
      data: { distance, title: `Test ${distance}`, fee: 500, minAge: 14, capacity: 100, isTimed: true, isActive: true },
    });
    categoryIds.push(cat.id);
    await prisma.platformSetting.create({
      data: { key: settingKey, value: '99100-99102', category: 'BIBS', description: 'DB test range' },
    });
    createdSettings.push(settingKey);

    const n1 = await prisma.$transaction((tx) => bibs.generateUniqueBibNumber(tx, cat.id));
    assert.equal(n1, '99100');
    await prisma.bib.create({ data: { bibNumber: n1, status: 'ASSIGNED', raceCategoryId: cat.id } });
    createdBibs.push(n1);

    const n2 = await prisma.$transaction((tx) => bibs.generateUniqueBibNumber(tx, cat.id));
    assert.equal(n2, '99101');
    await prisma.bib.create({ data: { bibNumber: n2, status: 'ASSIGNED', raceCategoryId: cat.id } });
    createdBibs.push(n2);

    const n3 = await prisma.$transaction((tx) => bibs.generateUniqueBibNumber(tx, cat.id));
    assert.equal(n3, '99102');
    await prisma.bib.create({ data: { bibNumber: n3, status: 'ASSIGNED', raceCategoryId: cat.id } });
    createdBibs.push(n3);

    await assert.rejects(
      () => prisma.$transaction((tx) => bibs.generateUniqueBibNumber(tx, cat.id)),
      ConflictException,
    );
  });
});
