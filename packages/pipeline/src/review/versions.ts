// Registry of builder versions for the review runner. To add one, write
// algos/<name>.ts with a default-exported BuilderVersion and add one line here.
// Versions load lazily, so a broken version never stops the others.

import type { BuilderVersion } from './version.ts';

const REGISTRY: Record<string, () => Promise<{ default: BuilderVersion }>> = {
  head: () => import('./algos/head.ts'),
  'head-web': () => import('./algos/head-web.ts'),
  shipped: () => import('./algos/shipped.ts'),
  'shipped-web': () => import('./algos/shipped-web.ts'),
  random: () => import('./algos/random.ts'),
  diluted: () => import('./algos/diluted.ts'),
  weakened: () => import('./algos/weakened.ts'),
  hollow: () => import('./algos/hollow.ts'),
  unsupported: () => import('./algos/unsupported.ts'),
  tags: () => import('./algos/tags.ts'),
};

export function listVersions(): string[] {
  return Object.keys(REGISTRY);
}

export async function getVersion(id: string): Promise<BuilderVersion> {
  const load = Object.hasOwn(REGISTRY, id) ? REGISTRY[id] : undefined;
  if (!load) throw new Error(`unknown version "${id}"; known: ${listVersions().join(', ')}`);
  const version = (await load()).default;
  if (version.id !== id) throw new Error(`version "${id}" is registered as "${version.id}"`);
  return version;
}
