# App Store images

- `listing.md`: the listing text, the App Review notes, and the questionnaire answers.
- `screenshots/iphone-6.9/` (1320 x 2868), `screenshots/iphone-6.3/` (1206 x 2622), and `screenshots/ipad-13/` (2064 x 2752): the store screenshots, `01.png` to `06.png` in upload order. The first three share a line that runs across them, since search results show them side by side.
- `contact-sheet-iphone.png` and `contact-sheet-ipad.png`: each set in a row, for review.
- `../../public/social-preview.png`: the 1200 x 630 link preview, not yet linked from `index.html` (`docs/todo.md`).
- `template.html`: the layout, the captions, and which capture each image shows.

## Making them again

On the Mac, from the repo root, after `npm run data:pull`:

```sh
node scripts/store-images.mjs            # capture, then compose
node scripts/store-images.mjs compose    # compose again from the captures in raw/
node scripts/store-images.mjs all dark   # a dark set, in folders and files ending in -dark
```

Capture builds the web app for iOS (`npm run ios`) and a debug build of the app for the simulator, makes a fresh iPhone 18 Pro Max and iPad Pro 13-inch simulator (the iPad set to full-screen apps), sets the status bar to 9:41 on a fixed day with full battery and signal, opens each screen through the app's screenshot mode (`docs/ios.md`), saves the screen to `raw/` (not committed; taken again if a system event drew the Dynamic Island over the status bar), and deletes the simulators. It takes about ten minutes and needs a network connection only for card art, which the store set leaves off. Compose renders `template.html` in headless Chrome or Edge at each exact size (set `BULK_BREW_BROWSER` to use another) and checks each file's size and that it has no alpha channel, which App Store Connect rejects.

The images use the app's own colors and system font and show the captures whole, only scaled. Captions are a few plain words, with no trademarks.
