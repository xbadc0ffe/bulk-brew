import { describe, expect, it } from 'vitest';
import type { CardRecord } from '@bulk-brew/core';
import { driftedFields, fixtureRecords } from '../src/fixtures.ts';

const BASE: CardRecord = {
  id: '00000000-0000-4000-9000-000000000001',
  name: 'Test Bear',
  layout: 'normal',
  mv: 2,
  typeLine: 'Creature — Bear',
  text: '',
  colors: ['G'],
  identity: ['G'],
  keywords: [],
  types: ['creature'],
  tags: ['vanilla'],
  img: 'x',
  rank: 100,
};

describe('fixture drift', () => {
  it('lists changed and added fields, and leaves out ignored ones and omitted flavor names', () => {
    const pack: CardRecord = {
      ...BASE,
      tags: ['vanilla', 'french-vanilla'],
      rank: 90,
      gameChanger: true,
      flavorNames: ['Other Bear'],
    };
    expect(driftedFields(BASE, pack)).toEqual(['tags', 'rank', 'gameChanger']);
    expect(driftedFields(BASE, pack, new Set(['rank']))).toEqual(['tags', 'gameChanger']);
    // Copied with its flavor names, a fixture is held to them.
    expect(driftedFields({ ...BASE, flavorNames: ['Bear'] }, pack)).toContain('flavorNames');
    expect(driftedFields(BASE, { ...BASE })).toEqual([]);
  });

  it('finds the records in the files copied from the pack and in needs-expected.json', async () => {
    const records = await fixtureRecords();
    const files = new Set(records.map((r) => r.file));
    for (const f of ['needs-cards.ts', 'land-cards.ts', 'tribe-cards.ts', 'needs-expected.json'])
      expect(files).toContain(f);
    expect(files).not.toContain('builder-fixtures.ts');
    expect(
      records.some(
        (r) => r.file === 'needs-expected.json' && r.record.name === 'Lo and Li, Twin Tutors',
      ),
    ).toBe(true);
  });
});
