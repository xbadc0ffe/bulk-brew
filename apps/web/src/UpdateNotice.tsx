import { useState, useSyncExternalStore } from 'react';
import { appUpdate, overlayOpen, showUpdateNotice, subscribeOverlay, ui } from '@bulk-brew/ui';
import { useAppState } from './app-context.ts';
import { useNav } from './nav.ts';
import { isNative } from './native.ts';
import { NoticeBar } from './NoticeBar.tsx';

/**
 * On the web, once a newer deploy has downloaded: a bar offering a reload. It never
 * reloads by itself, and waits while the Build screen is building, a fresh deck is
 * open (a reload would drop it), or a sheet or question is open. Dismiss hides it until
 * the next load. The iOS app has no service worker, so it never shows there.
 */
export function UpdateNotice() {
  const ready = useSyncExternalStore(appUpdate.subscribe, appUpdate.ready);
  const overlay = useSyncExternalStore(subscribeOverlay, overlayOpen);
  const { build, options, commanders } = useAppState();
  const nav = useNav();
  const [dismissed, setDismissed] = useState(false);
  // The Build screen works only while it shows: the options, and at 100 the commander
  // list's checks until a commander is picked.
  const listing = !build.commander && (commanders.working || commanders.checking > 0);
  const building = nav.screen === 'build' && (options.working || listing);
  const busy = overlay || build.result !== undefined || building;
  if (isNative || !showUpdateNotice({ ready, dismissed, busy })) return null;
  return (
    <NoticeBar text="A new version is ready.">
      <button type="button" className={ui.small} onClick={() => window.location.reload()}>
        Reload
      </button>
      <button type="button" className={ui.small} onClick={() => setDismissed(true)}>
        Dismiss
      </button>
    </NoticeBar>
  );
}
