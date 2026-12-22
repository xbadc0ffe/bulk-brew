# iOS app

How the iOS app is built and shipped, the decisions behind it, and the one list of what the owner checks on a real phone before the App Store release. What the app does on iOS is in `SPEC.md` (Platforms, Runtime, Publishing and updates).

## What it is

The web app (`apps/web`) wrapped by Capacitor (`apps/web/ios`), installed on the owner's iPhone through TestFlight. Same screens, same code: the phone layout below 768 px is the app (SPEC "Decisions"). Builds run on the Mac mini with Xcode.

## Decisions

Settled, so a session can start without asking:

- Dependencies: `@capacitor/core`, `@capacitor/ios`, and `@capacitor/cli` in `apps/web` are approved (the owner agreed to Capacitor around the web app on 2026-11-19). The owner also approved `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/haptics`, and `@capacitor/app`, now in use. Any further plugin is a new dependency: ask first.
- The name under the icon: Bulk Brew.
- Bundle identifier: `com.badc0ffe.bulkbrew`, in the same form as Pull State (`com.badc0ffe.pullstate`). The owner confirmed it on 2026-11-19. It cannot change once the app is in the App Store.
- Lowest iOS version: whatever the current Capacitor sets by default. The dark app icon shows on iOS 18 and later; older phones show the light one.
- The phone gets the app through TestFlight, not from Xcode: the Mac mini is headless and the owner has no physical access to it. To upload, run `git pull --ff-only` and `npm run check` first (`npm run ios` builds from the files on disk, and `ship` pulls only after that build), then `npm run ios`, then `ship "App" <version>` from `apps/web/ios/App` (it pulls, archives, signs with the App Store Connect API key, and uploads). The App Store Connect record (Bulk Brew, SKU `bulkbrew`) and the bundle ID exist since 2026-11-19.

Signing uses team ZWS3TP3W3Z, set in the project.

## State of the repo

- `npm run check` is the gate. The web app is live at https://xbadc0ffe.github.io/bulk-brew/ and every push to main deploys it, so push only green, usable states.
- The card data is not in git. `npm run data:pull` downloads the pinned pack into `data/packs` and `apps/web/public/data/` (`cards.json`, `learned.json`). The iOS build bundles whatever is in `apps/web/public/data/`, so pull before building.
- The web build takes its base path from `BASE_PATH` (default `/`). The Pages build uses `/bulk-brew/`; the iOS build must use `/`.
- Node 24 or later.

## Check on the device

What the owner checks on the phone from TestFlight, known risks first. Fixes the checks call for go into `docs/todo.md`; a fix that needs a new plugin is a new dependency: ask first. The app also runs in the simulator, driven headless with `simctl`, but nothing can tap it there.

Settled in the simulator: the launch screen, no service worker in the app, the status bar following the Appearance setting, the system text size, the share sheet for exports (iPhone, and centered on iPad), Bulk Brew offered as a target in the share sheet, and opening a .txt (into Import) or a backup .json (into the Restore question) from a file URL, both on a cold start and while the app is open. Still to see on the phone: the long-press and bounce behavior (`html.native` in `apps/web/src/index.css`) and the text size following a change made in Control Center while the app is open.

- Files: save an export to Files, AirDrop or mail one, and close the share sheet without choosing (no message should appear). Share a .txt, a ManaBox .csv, and a backup from Files or Mail into Bulk Brew. Restore and Import's "choose files" use a file input: check the picker opens and the right files are not greyed out.
- Haptics: a tap on Accept, on a successful Import, and a lighter one on Replace; nothing on ordinary taps.
- Storage: the bulk list, decks, and settings are in IndexedDB (`packages/ui/src/storage/kv.ts`). Confirm they survive closing the app, restarting the phone, and installing a new build over the old one. The bar suggesting a backup (the web's backup tip) must not appear in the app.
- Copy to clipboard in the Export dialog. The page is a secure context in the app and `navigator.clipboard` exists; a copy outside a tap is refused, as it should be, and the copy from the tap could not be driven headless.
- Links on About must open in Safari, not inside the app. Capacitor's navigation handler (`WebViewDelegationHandler.swift`) hands every top-level or new-window link outside the app, `mailto:` included, to the system; try one on the phone.
- Card images come from Scryfall over the network; the no-art setting must still work in airplane mode.
- Safe areas: the tabs must clear the notch and the sheets and the deck action bar must clear the home bar (`viewport-fit=cover` and the `env(safe-area-inset-*)` padding are already there).
- The bottom sheet (`packages/ui/src/components/Sheet.tsx`): drag down to close, swipe left and right between cards, scrolling inside it, and no rubber-banding of the page behind. It was only ever tried in an emulated browser.
- The sheet adds a history entry so a browser's Back closes it (`packages/ui/src/components/overlay.ts`). The app has no Back; make sure the edge swipe does nothing odd.
- Text fields are 16 px so iOS does not zoom on focus; check the search box, the import box, and the filter search.
- The keyboard must not cover the field being typed in, on Import and in the Filters sheet.
- Speed: Analyze and the deck options run in web workers; time them on the phone with a large bulk list.
- Card data updates (SPEC "Publishing and updates"): settled in the simulator against a local copy of the site (download, checksum refusal, unknown schema, stale and broken downloads, one check a day, superseding), and the live site serves its manifest. On the phone, after the next weekly data refresh: open the app, then close it in the app switcher, start it again, and see the new date on About; check that a launch with no connection opens normally and that the download leaves the app responsive. Packs carry the labeller's reading, which the build on TestFlight ignores: they are about 14% larger to download and 19% larger to read, so watch that the first such pack still opens promptly.
- iPad: the sidebar clears the status bar in portrait (simulator); try landscape and Split View.

## Screenshot mode

The App Store images are real captures from the simulator, which nothing can tap, so a debug build opens in a chosen state from its launch arguments. `scripts/store-images.mjs` drives it; `apps/web/resources/store/README.md` says how to run that.

```sh
xcrun simctl launch --console-pty <device> com.badc0ffe.bulkbrew \
  -screenshot deck -screenshotAppearance light -screenshotArt on -screenshotTextSize 100
```

- `-screenshot` names the state: `import` (a short list typed in, one name misspelled), `pool`, `build` (60 cards, Black and Green), `options`, `deck` (the first option open), `why` (its details), `replace` (the Replace sheet for its first card), `decks`, `commanders` (the 100-card commander list, scrolled to it on a phone), or `commander` (Lathril's first Elf option open). `-screenshotAppearance` is `light` or `dark`; `-screenshotArt on` shows card art; `-screenshotTextSize` is the Text size setting in percent (90, 100, 110, 125, or 140; 100 when left out).
- Each launch replaces the bulk list, decks, and settings with the same demo ones (`eval/pools/elf-tribe.txt` less a blank-named card and the licensed cards in `apps/web/resources/store/licensed-cards.txt`, and the saved decks listed in `screenshot.tsx`, built from it with fixed dates) and keeps the bundled card data, so the same arguments give the same screen. The sidebar leaves out the version number, which would date the images. The page logs `screenshot ready: <shot>` once the screen has settled and every image on it has loaded and faded in, or `screenshot failed: ...` (also when a card image does not load); `--console-pty` shows it, and closing that console ends the app.
- Only debug builds have it: `AppViewController.swift` reads the arguments inside `#if DEBUG` and hands them to the page as `window.bulkBrewScreenshot`. Without that, `screenshotRequest` in `native.ts` is undefined and `src/screenshot.tsx` is never loaded. It overwrites the simulator app's own data, so use a simulator kept for it.

## Later

App Store listing and privacy answers (no data leaves the device). The privacy policy for the listing is `apps/web/public/privacy.html`, served at https://xbadc0ffe.github.io/bulk-brew/privacy.html.
