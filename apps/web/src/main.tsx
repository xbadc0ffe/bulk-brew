import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { appUpdate, BUILD_QUESTION } from '@bulk-brew/ui';
import { App } from './App.tsx';
import './index.css';
import { isNative, screenshotRequest, startNative } from './native.ts';
import { BUNDLED_PACK, nativePackSource, type PackSource } from './packUpdates.ts';

startNative();

function render(packSource: PackSource) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App packSource={packSource} />
    </StrictMode>,
  );
}

// The iOS app first picks between its bundled pack and a downloaded one, from local
// files only; the web app renders at once with the pack it was deployed with.
// Screenshot mode (debug iOS builds only) keeps the bundled pack, so a capture is the same each time.
if (screenshotRequest) {
  const request = screenshotRequest;
  void import('./screenshot.tsx').then((m) => {
    m.prepare(request);
    render(BUNDLED_PACK);
  });
} else if (isNative) void nativePackSource().then(render);
else render(BUNDLED_PACK);

// Offline support ships only in production builds; the dev server has no cache to manage.
// The iOS app bundles everything, so it needs none, and never shows the new version notice.
if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js?v=${__BUILD_ID__}`)
      .then(watchForNewVersion)
      .catch((err: unknown) => console.error('service worker registration failed', err));
  });
}

/** Offers a reload once a newer deploy's worker controls the page (UpdateNotice.tsx). */
function watchForNewVersion(registration: ServiceWorkerRegistration) {
  const sw = navigator.serviceWorker;
  appUpdate.watch({
    ownBuild: __BUILD_ID__,
    controller: () => sw.controller,
    onControllerChange: (f) => sw.addEventListener('controllerchange', f),
    askBuild: (worker) =>
      new Promise((resolve) => {
        const channel = new MessageChannel();
        // A worker from before this question was asked never answers.
        const timer = setTimeout(() => resolve(undefined), 10_000);
        channel.port1.onmessage = (e: MessageEvent) => {
          clearTimeout(timer);
          resolve(typeof e.data === 'string' ? e.data : undefined);
        };
        worker.postMessage(BUILD_QUESTION, [channel.port2]);
      }),
    checkForUpdate: () => registration.update(),
    now: () => Date.now(),
    visible: () => document.visibilityState === 'visible',
    onVisible: (f) => document.addEventListener('visibilitychange', f),
    every: (ms, f) => setInterval(f, ms),
  });
}
