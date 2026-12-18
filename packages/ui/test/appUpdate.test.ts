import { describe, expect, it } from 'vitest';
import {
  createUpdateStore,
  isNewBuild,
  showUpdateNotice,
  updateCheckDue,
  UPDATE_CHECK_MS,
  type UpdateEnv,
} from '../src/data/appUpdate.ts';

/** A stand-in browser: workers are their build ids, time and visibility are set by hand. */
function fakeEnv(ownBuild: string) {
  let controller: string | undefined;
  let now = 1_000;
  let visible = true;
  let checks = 0;
  const changes: (() => void)[] = [];
  const shown: (() => void)[] = [];
  const ticks: (() => void)[] = [];
  const env: UpdateEnv = {
    ownBuild,
    controller: () => controller as unknown as ServiceWorker | undefined,
    onControllerChange: (f) => changes.push(f),
    // A worker from before the question answers nothing.
    askBuild: (w) =>
      Promise.resolve(
        (w as unknown as string) === 'old-worker' ? undefined : (w as unknown as string),
      ),
    checkForUpdate: () => {
      checks++;
      return Promise.resolve();
    },
    now: () => now,
    visible: () => visible,
    onVisible: (f) => shown.push(f),
    every: (_ms, f) => ticks.push(f),
  };
  return {
    env,
    /** A worker of this build takes over the page. */
    takeOver: async (build: string) => {
      controller = build;
      for (const f of changes) f();
      await Promise.resolve();
      await Promise.resolve();
    },
    later: (ms: number) => (now += ms),
    hide: () => (visible = false),
    show: () => {
      visible = true;
      for (const f of shown) f();
    },
    tick: () => ticks.forEach((f) => f()),
    checks: () => checks,
  };
}

describe('the new version notice', () => {
  it('is ready only when a worker of another build takes over', async () => {
    const store = createUpdateStore();
    const b = fakeEnv('b1');
    let heard = 0;
    store.subscribe(() => heard++);
    store.watch(b.env);
    // The first install, or a worker for this page's own build: nothing new.
    await b.takeOver('b1');
    expect(store.ready()).toBe(false);
    // A worker that does not answer is not taken for a new version.
    await b.takeOver('old-worker');
    expect(store.ready()).toBe(false);
    await b.takeOver('b2');
    expect(store.ready()).toBe(true);
    expect(heard).toBe(1);
    // Once ready it stays ready and says so once.
    await b.takeOver('b3');
    expect(heard).toBe(1);
  });

  it('asks for a newer deploy at most once an interval, and only while the page shows', () => {
    const store = createUpdateStore();
    const b = fakeEnv('b1');
    store.watch(b.env);
    // Registering has just checked.
    b.show();
    b.tick();
    expect(b.checks()).toBe(0);
    b.later(UPDATE_CHECK_MS);
    b.hide();
    b.tick();
    expect(b.checks()).toBe(0);
    b.show();
    expect(b.checks()).toBe(1);
    b.tick();
    b.show();
    expect(b.checks()).toBe(1);
    b.later(UPDATE_CHECK_MS);
    b.tick();
    expect(b.checks()).toBe(2);
  });

  it('stops asking once a new version is ready', async () => {
    const store = createUpdateStore();
    const b = fakeEnv('b1');
    store.watch(b.env);
    await b.takeOver('b2');
    b.later(UPDATE_CHECK_MS);
    b.tick();
    expect(b.checks()).toBe(0);
  });

  it('decides from plain facts', () => {
    expect(isNewBuild('b2', 'b1')).toBe(true);
    expect(isNewBuild('b1', 'b1')).toBe(false);
    expect(isNewBuild(undefined, 'b1')).toBe(false);
    expect(isNewBuild('', 'b1')).toBe(false);
    expect(updateCheckDue(UPDATE_CHECK_MS, 0, true)).toBe(true);
    expect(updateCheckDue(UPDATE_CHECK_MS - 1, 0, true)).toBe(false);
    expect(updateCheckDue(UPDATE_CHECK_MS, 0, false)).toBe(false);
  });

  it('shows only when ready, not dismissed, and nothing is under way', () => {
    expect(showUpdateNotice({ ready: true, dismissed: false, busy: false })).toBe(true);
    expect(showUpdateNotice({ ready: false, dismissed: false, busy: false })).toBe(false);
    expect(showUpdateNotice({ ready: true, dismissed: true, busy: false })).toBe(false);
    // A build, an open deck, or a sheet holds it back until it is done.
    expect(showUpdateNotice({ ready: true, dismissed: false, busy: true })).toBe(false);
  });
});
