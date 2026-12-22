// Entry point for `npm run labels:apply`: labels an existing data pack in
// place with the labeller as it stands now, through labelPack, the function
// `npm run data:build` uses, so the same cards get the same bytes. Evals can
// then read labels before the next weekly pack carries them. By default it
// rewrites data/packs/cards.json and the app's copy beside it (both
// gitignored). The release gzip and data/packs/manifest.json are left alone:
// they describe the published pack.
//
// Usage: npm run labels:apply [-- <pack file> ...]

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parsePack } from '@bulk-brew/core';
import { APP_PUBLIC_DIRS, PACK_FILE } from './build.ts';
import { ROOT } from './corpus.ts';
import { labelPack, loadPackReader, type PackReader } from './label-pack.ts';

/** The pack text labelled, as the build would write it. */
export function labelPackText(text: string, reader: PackReader): string {
  return JSON.stringify(labelPack(parsePack(text), reader));
}

function main(): number {
  const given = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const files = given.length
    ? given.map((f) => path.resolve(f))
    : [
        path.join(ROOT, 'data', 'packs', PACK_FILE),
        ...APP_PUBLIC_DIRS.map((d) => path.join(ROOT, d, PACK_FILE)),
      ].filter(existsSync);
  if (!files.length) {
    console.error('no data pack at data/packs/cards.json; run npm run data:pull first');
    return 1;
  }
  let reader: PackReader;
  try {
    reader = loadPackReader(path.join(ROOT, 'config'));
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
  // The app's copy is usually the same file: label it once.
  const done = new Map<string, string>();
  for (const file of files) {
    const started = Date.now();
    const text = readFileSync(file, 'utf8');
    const out = done.get(text) ?? labelPackText(text, reader);
    done.set(text, out);
    // Written beside it and renamed, so a stopped run never leaves half a pack.
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, out);
    renameSync(tmp, file);
    const pack = parsePack(out);
    const count = (f: (c: (typeof pack.cards)[number]) => unknown) => pack.cards.filter(f).length;
    console.log(
      `${path.relative(ROOT, file)}: pack ${pack.version}, ${pack.cards.length} cards, ${count((c) => c.labels)} with labels, ${count((c) => c.wants)} with wants, ${count((c) => c.unread)} partly unread (in ${((Date.now() - started) / 1000).toFixed(1)}s)`,
    );
  }
  const v = reader.versions;
  console.log(`labeller grammar ${v.grammar}, labels ${v.labels}, wants ${v.wants}`);
  return 0;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/labels-apply.ts')) {
  process.exitCode = main();
}
