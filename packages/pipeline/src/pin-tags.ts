// Entry point for `npm run tags:pin [-- --raw data/raw]`. Records Scryfall's id
// for every tag name config uses, in config/tag-ids.json (tag-pins.ts says why).
// Run it after config names a new tag, with fresh files from `npm run data:fetch`.
// It only adds: a name an installed app may still use is never dropped, and a
// name already pinned keeps its id.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectTagReferences, displayTagReferences, type LabelsConfig } from '@bulk-brew/core';
import { loadConfigDir } from './check-config.ts';
import { loadTagPins, TAG_IDS_FILE } from './tag-pins.ts';
import { readAll } from './read.ts';
import { NOISE_ROOTS } from './tags.ts';
import type { TagOverlay } from './overlay.ts';
import type { TaggerTag } from './scryfall.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CONFIG_DIR = path.join(ROOT, 'config');

function readConfig<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(CONFIG_DIR, file), 'utf8')) as T;
}

/** Names the builder and the app need, and names only the pipeline reads. */
function namesInUse(): { needed: Set<string>; pipeline: Set<string> } {
  const needed = new Set([
    ...collectTagReferences(loadConfigDir(CONFIG_DIR)),
    ...displayTagReferences(readConfig('display-tags.json')),
  ]);
  const overlay = readConfig<TagOverlay>('tag-overlay.json');
  const labels = readConfig<LabelsConfig>('labels.json').labels.flatMap((l) => [
    ...(l.tags?.anyTags ?? []),
    ...(l.tags?.allTags ?? []),
    ...(l.tags?.notTags ?? []),
    ...(l.tags?.ignoreTags ?? []),
    ...(l.tags?.nearTags ?? []),
  ]);
  const pipeline = new Set([...NOISE_ROOTS, ...Object.values(overlay.remove).flat(), ...labels]);
  return { needed, pipeline };
}

const at = process.argv.indexOf('--raw');
const rawDir = path.resolve(ROOT, at >= 0 ? process.argv[at + 1]! : 'data/raw');
const tags = (await readAll<TaggerTag>(path.join(rawDir, 'oracle_tags.jsonl.gz'))).filter(
  (t) => t.type === 'oracle',
);
const idOf = new Map(tags.map((t) => [t.slug, t.id]));
const file = path.join(CONFIG_DIR, TAG_IDS_FILE);
const pins = new Map(existsSync(file) ? loadTagPins(CONFIG_DIR) : []);
const before = pins.size;

const { needed, pipeline } = namesInUse();
const unknown: string[] = [];
for (const name of [...needed, ...pipeline]) {
  if (pins.has(name)) continue;
  const id = idOf.get(name);
  if (id) pins.set(name, id);
  else unknown.push(name);
}
// The new names of renamed tags, so config may move to them.
const pinnedIds = new Set(pins.values());
for (const t of tags) if (pinnedIds.has(t.id) && !pins.has(t.slug)) pins.set(t.slug, t.id);

const sorted = Object.fromEntries([...pins].sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(file, JSON.stringify({ tags: sorted }, null, 2) + '\n');
console.log(`config/${TAG_IDS_FILE}: ${pins.size} names (${pins.size - before} new)`);
for (const name of unknown) {
  console.log(`  no such tag at Scryfall: ${name}${needed.has(name) ? ' (config needs it)' : ''}`);
}
if (unknown.some((n) => needed.has(n))) process.exitCode = 1;
