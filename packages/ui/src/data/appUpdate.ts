// The web app's "new version ready" notice, kept free of browser calls so it can
// be tested: the app (apps/web/src/main.tsx) passes in its service worker parts.
// The iOS app registers no service worker, so nothing here runs there.

/** How often an open, visible page asks the site for a newer deploy. */
export const UPDATE_CHECK_MS = 60 * 60 * 1000;

/** What the service worker answers to, with its build id (apps/web/public/sw.js). */
export const BUILD_QUESTION = 'build?';

/** The browser parts the watch reads, so tests can stand in for them. */
export interface UpdateEnv {
  /** This page's own build id. */
  ownBuild: string;
  /** The worker controlling the page now, if any. */
  controller(): ServiceWorker | null | undefined;
  /** Calls back when another worker takes over the page. */
  onControllerChange(f: () => void): void;
  /** The build id a worker answers with, or undefined when it does not answer. */
  askBuild(worker: ServiceWorker): Promise<string | undefined>;
  /** Asks the browser to look for a newer worker on the site. */
  checkForUpdate(): Promise<unknown>;
  now(): number;
  visible(): boolean;
  /** Calls back when the page is shown again, and every so often. */
  onVisible(f: () => void): void;
  every(ms: number, f: () => void): void;
}

/** A newer deploy's worker controls the page: one that answers with another build. */
export function isNewBuild(answer: string | undefined, ownBuild: string): boolean {
  return answer !== undefined && answer !== '' && answer !== ownBuild;
}

/** Whether to ask for a newer deploy now: the page shows and the last ask is old enough. */
export function updateCheckDue(now: number, last: number, visible: boolean): boolean {
  return visible && now - last >= UPDATE_CHECK_MS;
}

/**
 * Whether the notice shows: a newer version is waiting, the person has not
 * dismissed it, and nothing is under way that a reload would interrupt (deck
 * options being built, a fresh deck not yet accepted, a sheet or question open).
 */
export function showUpdateNotice(s: {
  ready: boolean;
  dismissed: boolean;
  busy: boolean;
}): boolean {
  return s.ready && !s.dismissed && !s.busy;
}

/** Whether a newer version is ready, for useSyncExternalStore. */
export interface UpdateStore {
  ready(): boolean;
  subscribe(listener: () => void): () => void;
  /** Watch the page's service worker; the web app calls it once after registering. */
  watch(env: UpdateEnv): void;
}

export function createUpdateStore(): UpdateStore {
  let ready = false;
  const listeners = new Set<() => void>();
  return {
    ready: () => ready,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    watch(env) {
      // The service worker skips waiting, so a newer deploy shows up as a new
      // controller while this page still runs the old code. The first install
      // and a worker for this page's own build take over too; their answer matches.
      env.onControllerChange(() => {
        const worker = env.controller();
        if (!worker || ready) return;
        void env.askBuild(worker).then((answer) => {
          if (ready || !isNewBuild(answer, env.ownBuild)) return;
          ready = true;
          for (const l of listeners) l();
        });
      });
      // Registering checked just now; ask again only after a while, and only while shown.
      let last = env.now();
      const check = () => {
        if (ready || !updateCheckDue(env.now(), last, env.visible())) return;
        last = env.now();
        // Offline or a failed fetch: the next check tries again.
        env.checkForUpdate().catch(() => undefined);
      };
      env.onVisible(check);
      // Ticks more often than the interval, so a late timer does not skip a whole interval.
      env.every(UPDATE_CHECK_MS / 4, check);
    },
  };
}

/** The one store the web app reads. */
export const appUpdate = createUpdateStore();
