# App Store images

- `listing.md`: the listing text, the App Review notes, and the questionnaire answers.
- `screenshots/iphone-6.9/` (1320 x 2868), `screenshots/iphone-6.3/` (1206 x 2622), and `screenshots/ipad-13/` (2064 x 2752): the store screenshots, `01.png` to `06.png` in upload order.
- `contact-sheet-iphone.png` and `contact-sheet-ipad.png`: each set in a row, as search results and the product page line them up, for review.
- `../../public/social-preview.png`: the 1200 x 630 link preview, not yet linked from `index.html` (`docs/todo.md`).
- `template.html`: the layout, the words, and which capture each image shows (the `panels` block, which the script also reads).
- `licensed-cards.txt`: cards of the demo bulk list whose default image comes from a licensed (Universes Beyond) product, such as Marvel or The Lord of the Rings. Screenshot mode leaves them out, so no store image shows another company's characters; the script rewrites the file before each capture.

## What they show

Real captures of the app in light appearance with card art on, shown whole and only scaled, centered on the app's dark ink (the icon's flask color), with a thin lighter edge around each (so a screen dimmed by a sheet still shows where it ends) and corners no rounder than the device's own. The first three make one banner in search results: one large headline runs across them, "Bulk in. Decks out. See why.", over the Bulk List, the deck options, and an open deck, and a subline under each word makes each image read alone on the product page. Images 4 to 6 have a two-line caption: Replace, the commander list, and the Decks screen (on the iPad, Lathril's 100-card deck, since the Decks screen fills only half of it). The type is the system font in the app's own colors, and the words name no trademark. The iPad captures use the 125% Text size, so their screens read at the size the store shows them.

## Making them again

On the Mac, from the repo root, after `npm run data:pull`, with a network connection:

```sh
node scripts/store-images.mjs            # capture, then compose
node scripts/store-images.mjs compose    # compose again from the captures in raw/
node scripts/store-images.mjs all dark   # a dark set, in folders and files ending in -dark
```

Capture first asks Scryfall's collection lookup which demo cards have a licensed default image and writes `licensed-cards.txt`. It then builds the web app for iOS (`npm run ios`) and a debug build of the app for the simulator, makes a fresh iPhone 18 Pro Max and iPad Pro 13-inch simulator (the iPad set to full-screen apps), sets the status bar to 9:41 on a fixed day with full battery and signal, opens each screen through the app's screenshot mode (`docs/ios.md`), saves the screen to `raw/` (not committed; taken again if a system event drew the Dynamic Island over the status bar), and deletes the simulators. Card images load from Scryfall, so it needs the network; screenshot mode reports a screen ready only once every card image on it has loaded and faded in, and fails the capture if one does not load. It takes about fifteen minutes. Compose renders `template.html` in headless Chrome or Edge at each exact size (set `BULK_BREW_BROWSER` to use another) and checks each file's size and that it has no alpha channel, which App Store Connect rejects.

Look at the contact sheets after a run: a changed card data pack changes the demo decks, and a new licensed card shows up as a change to `licensed-cards.txt`.
