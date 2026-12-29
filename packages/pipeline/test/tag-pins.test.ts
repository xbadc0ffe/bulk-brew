import { describe, expect, it } from 'vitest';
import { buildTagMap } from '../src/tags.ts';
import { carryTags, renamedTags, tagWarnings } from '../src/tag-pins.ts';
import type { TaggerTag } from '../src/scryfall.ts';

function tag(id: string, slug: string, cards: string[], parents: string[] = []): TaggerTag {
  return {
    id,
    slug,
    type: 'oracle',
    parent_ids: parents,
    taggings: cards.map((oracle_id) => ({ oracle_id, weight: 'median' })),
  };
}

const pins = new Map([
  ['removal', 't1'],
  ['cycle', 't2'],
  ['looting', 't3'],
]);

describe('tag pins', () => {
  it('keeps our name for a renamed tag beside the new one, on child tags too', () => {
    const tags = [tag('t1', 'kill-spell', ['a']), tag('t9', 'spot', ['b'], ['t1'])];
    const map = buildTagMap(tags, pins);
    expect([...map.get('a')!].sort()).toEqual(['kill-spell', 'removal']);
    expect([...map.get('b')!].sort()).toEqual(['kill-spell', 'removal', 'spot']);
    expect(renamedTags(tags, pins)).toEqual(['"removal" is "kill-spell" now']);
  });

  it('does not let another tag take over a pinned name', () => {
    const map = buildTagMap([tag('t1', 'kill-spell', ['a']), tag('t7', 'removal', ['z'])], pins);
    expect(map.get('a')!.has('removal')).toBe(true);
    expect(map.get('z')!.has('removal')).toBe(false);
  });

  it('still drops a trivia subtree whose root was renamed', () => {
    const map = buildTagMap([tag('t2', 'card-cycle', []), tag('t8', 'x', ['a'], ['t2'])], pins);
    expect(map.has('a')).toBe(false);
  });

  it('keeps the last cards of a deleted tag, and says so', () => {
    const tags = [tag('t1', 'removal', ['a']), tag('t2', 'cycle', [])];
    const map = buildTagMap(tags, pins);
    const previous = [
      { id: 'a', tags: ['removal', 'looting'] },
      { id: 'b', tags: ['looting', 'unpinned'] },
    ];
    const carried = carryTags(map, tags, pins, previous);
    expect([...map.get('a')!].sort()).toEqual(['looting', 'removal']);
    expect([...map.get('b')!]).toEqual(['looting']);
    expect(tagWarnings(pins, carried, [], previous)).toEqual([
      'Scryfall deleted "looting"; its 2 cards were kept from the last pack',
    ]);
  });

  it('reports a pinned tag that lost more than half its cards', () => {
    const cards = (n: number) => Array.from({ length: n }, () => ({ tags: ['removal', 'other'] }));
    expect(tagWarnings(pins, new Map(), cards(9), cards(20))).toEqual([
      '"removal" went from 20 cards to 9',
    ]);
    expect(tagWarnings(pins, new Map(), cards(10), cards(20))).toEqual([]);
    expect(tagWarnings(pins, new Map(), cards(1), cards(9))).toEqual([]);
  });
});
