import { describe, expect, it } from 'vitest';
import { DATA_SCHEMA_VERSION, LEARNED_SCHEMA } from '@bulk-brew/core';
import {
  checkDue,
  choosePack,
  CHECK_INTERVAL_MS,
  matchesFile,
  parsePackManifest,
  tagMisfit,
  toHex,
  updateVerdict,
  type PackManifest,
} from '../src/data/packUpdate.ts';

const SHA = 'ab'.repeat(32);
/** The tags a test app's config names; the test packs carry them and one more. */
const REFS = new Set(['ramp', 'counters-p1p1']);

function manifest(version: string, over: Partial<PackManifest> = {}): PackManifest {
  return {
    schema: DATA_SCHEMA_VERSION,
    version,
    cardCount: 3,
    learned: { schema: LEARNED_SCHEMA, version: 'x1' },
    files: {
      'cards.json': { bytes: 100, sha256: SHA },
      'learned.json': { bytes: 10, sha256: SHA },
    },
    tags: ['counters-p1p1', 'draw', 'ramp'],
    ...over,
  };
}

describe('parsePackManifest', () => {
  it('reads a manifest the build writes', () => {
    const m = manifest('2026-11-23');
    expect(parsePackManifest(JSON.stringify(m))).toEqual(m);
  });

  it('refuses text that is not a whole manifest', () => {
    expect(parsePackManifest('not json')).toBeUndefined();
    expect(parsePackManifest('null')).toBeUndefined();
    expect(
      parsePackManifest(JSON.stringify({ ...manifest('2026-11-23'), version: '../x' })),
    ).toBeUndefined();
    const noLearned = manifest('2026-11-23');
    delete (noLearned.files as Partial<PackManifest['files']>)['learned.json'];
    expect(parsePackManifest(JSON.stringify(noLearned))).toBeUndefined();
    const badSha = manifest('2026-11-23');
    badSha.files['cards.json'].sha256 = 'XYZ';
    expect(parsePackManifest(JSON.stringify(badSha))).toBeUndefined();
    expect(
      parsePackManifest(JSON.stringify(manifest('2026-11-23', { tags: 'ramp' as never }))),
    ).toBeUndefined();
    expect(
      parsePackManifest(JSON.stringify(manifest('2026-11-23', { tags: [1] as never }))),
    ).toBeUndefined();
  });

  it('reads a manifest from before the tag list', () => {
    const { tags: _tags, ...old } = manifest('2026-11-23');
    expect(parsePackManifest(JSON.stringify(old))).toEqual(old);
  });
});

describe('tagMisfit', () => {
  it('fits a pack with every tag the config names', () => {
    expect(tagMisfit(manifest('2026-12-14'), REFS)).toBeUndefined();
    expect(tagMisfit(manifest('2026-12-14'), [])).toBeUndefined();
  });

  it('names the tags a renamed pack lacks', () => {
    // The 2026-12-14 pack renamed the +1/+1 counter tags.
    const renamed = manifest('2026-12-14', { tags: ['draw', 'p1p1-counters', 'ramp'] });
    expect(tagMisfit(renamed, REFS)).toBe(
      "it lacks 1 tag(s) this app's config names: counters-p1p1",
    );
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    expect(tagMisfit(renamed, many)).toMatch(/lacks 7 tag\(s\).*: a, b, c, d, e, and 2 more$/);
  });

  it('does not fit a manifest that cannot be checked', () => {
    const { tags: _tags, ...old } = manifest('2026-12-14');
    expect(tagMisfit(old, REFS)).toBe('its manifest does not list its tags');
  });
});

describe('updateVerdict', () => {
  it('downloads only a newer data date than every pack the app has', () => {
    expect(updateVerdict(manifest('2026-11-23'), ['2026-11-16'], REFS)).toEqual({ download: true });
    expect(updateVerdict(manifest('2026-11-16'), ['2026-11-16'], REFS).download).toBe(false);
    expect(updateVerdict(manifest('2026-11-23'), ['2026-11-16', '2026-11-23'], REFS).download).toBe(
      false,
    );
    expect(updateVerdict(manifest('2026-11-09'), ['2026-11-16'], REFS).download).toBe(false);
  });

  it('refuses a schema this app does not read', () => {
    expect(
      updateVerdict(manifest('2026-11-23', { schema: 99 }), ['2026-11-16'], REFS).download,
    ).toBe(false);
    expect(
      updateVerdict(
        manifest('2026-11-23', { learned: { schema: 99, version: 'x' } }),
        ['2026-11-16'],
        REFS,
      ).download,
    ).toBe(false);
    expect(updateVerdict(undefined, ['2026-11-16'], REFS).download).toBe(false);
  });

  it('keeps the pack in use when the newer pack lacks a tag the config names', () => {
    const renamed = manifest('2026-12-14', { tags: ['draw', 'p1p1-counters', 'ramp'] });
    const verdict = updateVerdict(renamed, ['2026-12-07'], REFS);
    expect(verdict.download).toBe(false);
    expect(!verdict.download && verdict.reason).toMatch(/2026-12-14 does not fit.*counters-p1p1/);
    const { tags: _tags, ...unlisted } = manifest('2026-12-14');
    expect(updateVerdict(unlisted, ['2026-12-07'], REFS).download).toBe(false);
    // An older pack is refused for its date first, which says more.
    expect(updateVerdict(renamed, ['2026-12-21'], REFS)).toEqual({
      download: false,
      reason: '2026-12-21 is current (the site has 2026-12-14)',
    });
  });
});

describe('choosePack', () => {
  it('takes a download only when it is newer than the bundled pack', () => {
    expect(choosePack(manifest('2026-11-16'), manifest('2026-11-23'), REFS)).toBe('downloaded');
    expect(choosePack(manifest('2026-11-23'), manifest('2026-11-16'), REFS)).toBe('bundled');
    expect(choosePack(manifest('2026-11-16'), manifest('2026-11-16'), REFS)).toBe('bundled');
    expect(choosePack(manifest('2026-11-16'), undefined, REFS)).toBe('bundled');
    expect(choosePack(undefined, manifest('2026-11-16'), REFS)).toBe('downloaded');
  });

  it('passes over a download without every tag the config names', () => {
    // An app update brings a config that may name tags the waiting download lacks.
    const renamed = manifest('2026-12-14', { tags: ['draw', 'p1p1-counters', 'ramp'] });
    expect(choosePack(manifest('2026-12-07'), renamed, REFS)).toBe('bundled');
    const { tags: _tags, ...unlisted } = manifest('2026-12-14');
    expect(choosePack(manifest('2026-12-07'), unlisted, REFS)).toBe('bundled');
    expect(choosePack(manifest('2026-12-07'), manifest('2026-12-14'), REFS)).toBe('downloaded');
  });

  it('never takes a download in an unknown schema', () => {
    expect(choosePack(manifest('2026-11-16'), manifest('2026-11-23', { schema: 99 }), REFS)).toBe(
      'bundled',
    );
  });
});

describe('checkDue', () => {
  const now = 1_800_000_000_000;
  it('checks at most once a day', () => {
    expect(checkDue(undefined, now)).toBe(true);
    expect(checkDue(now - 1000, now)).toBe(false);
    expect(checkDue(now - CHECK_INTERVAL_MS, now)).toBe(true);
    expect(checkDue(Number.NaN, now)).toBe(true);
  });

  it('checks when the clock went back', () => {
    expect(checkDue(now + 1000, now)).toBe(true);
  });
});

describe('matchesFile', () => {
  it('needs both the size and the checksum', () => {
    const info = { bytes: 100, sha256: SHA };
    expect(matchesFile(info, 100, SHA)).toBe(true);
    expect(matchesFile(info, 100, SHA.toUpperCase())).toBe(true);
    expect(matchesFile(info, 99, SHA)).toBe(false);
    expect(matchesFile(info, 100, 'cd'.repeat(32))).toBe(false);
  });

  it('formats a digest as hex', () => {
    expect(toHex(new Uint8Array([0, 15, 255]).buffer)).toBe('000fff');
  });
});
