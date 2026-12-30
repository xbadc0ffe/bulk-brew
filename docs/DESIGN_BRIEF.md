# Bulk Brew: Design Brief

The screens and flows as built. Scope, data, and architecture are in `SPEC.md`; open design work is in `TODO.md`.

## The product in one paragraph

A Magic: The Gathering player has a box of bulk cards. They paste a list of those cards into Bulk Brew, pick a deck size and colors, and get ranked deck options built from what they own, each with a short explanation of why it works. They accept one, the cards leave the bulk list (or stay, if they choose), and they build the next. Decks come in 60, 40, and 20 cards in one to five colors, and 100-card Commander; two 20-card packets merge into one 40-card deck. Everything runs on the device with no account.

## Audience and tone

Casual and kitchen-table players, people who draft a lot and have piles of commons and uncommons, parents and friends building starter decks. Assume they know what a mana curve is but not what a "role quota" is. Tone is friendly and plain. User-facing copy uses no em-dashes.

## One app

One app, `apps/web`, serves every width: desktop and phone browsers on GitHub Pages, and the iOS app, which wraps the same build with Capacitor. It is React 19 with Tailwind 4 on `packages/core`. Shared components, hooks, and the design tokens (`packages/ui/src/theme.css`) live in `packages/ui`; the screens live in `apps/web/src`. Below 768 px it takes the phone layout (see "Phone layout"). In a browser it installs and works offline through a service worker; the iOS app bundles everything instead.

Screen ids (`apps/web/src/nav.ts`): import, pool, build, decks, settings, about. Import is a subpage of the Bulk List (id `pool`).

### Look

- Light and dark mode, six theme colors, and a text size setting (90 to 140%). No external fonts, CDNs, or trackers. Mana and card symbols are Scryfall's symbol images, bundled.
- Sidebar: square tiles with an outline icon over the label (Bulk List, Build, Decks, Settings, About). The app name, version, and app icon sit at the bottom. Below 768 px the sidebar becomes a top bar of pills that scrolls sideways.
- Card images fade in once they have loaded, and a card never shows the last card's image while its own loads.
- A grey bar across the top of the page, under the tabs on a phone, when the device is not keeping changes (a failed save, or a browser with no storage): it says so in plain words, offers Export backup, and stays until saving works again. On the web the same bar suggests a backup once when the browser declines to keep the data, with Export backup and Dismiss; the iOS app never shows that suggestion. When saved data could not be read, the bar says which (bulk list, decks, settings) and that it is left untouched, with Try again and Restore from backup (which opens Settings); the screens that show or change that data say they are waiting for it rather than showing it empty.
- On the website, a bar of the same kind once a new version has downloaded, under the first when both show: "A new version is ready." with Reload and Dismiss. It never reloads by itself and waits while options are being built, a fresh deck is open, or a sheet or question is open. Dismiss hides it until the next load. The iOS app never shows it.
- The app icon has a light and a dark version; the sidebar and browser tab show the one for the current mode.
- Labels with a detail line under them are bold and the detail line is not; section labels are bold.
- Light themes: colored text is dark, box fills are near white with a faint tint of the theme color. Dark themes: background and sidebar are very dark, boxes lighter, colored text light.
- Outlines of boxes, buttons, tiles, fields, and tag bubbles are two pixels; separators between list rows are one. Fixed-height rows leave room for a whole bubble.
- Action colors are fixed: Accept green, Back and Remove red, Analyze blue, Export grey.

### Phone layout

Below 768 px the app keeps its colors and type and changes shape. Everything here is about that width unless it says otherwise.

- Folder tabs across the top in place of the sidebar: Bulk List, Build, Decks with their counts, then Settings and About as icons. The open tab is the page's color and joins the page. When the bar is narrower than 22 rem (about 368 px wide at 100% text), the counts drop so the labels stay whole.
- Sheets (`packages/ui/src/components/Sheet.tsx`): a panel rolls up from the bottom over a dimmed page, with a handle. The handle, the dimmed area, a drag down, Escape, and the phone's Back all close it, and its content scrolls inside it. A card (below 1024 px), the Bulk List's filters, its sort and select, Analyze, Replace, and every question, such as Accept, Export, and Remove, each open in one. Replace fills most of the screen, and a picked card covers its list until Back to the list. On an open card a swipe left or right, or the arrows beside the handle, moves to the next or previous card of the list or deck and goes around the ends.
- Bulk List: the totals and Import; a row of color tiles, the symbol over a short count (exact to 999, then 1.2k, 1.2m), where the symbol filters and the count shows the exact number in a bubble; one toolbar row with search, a Filters button that carries the number of filters on, a Sort and select button, and Analyze. Cards take two lines (count and name, then cost and type) while the list is narrower than 640 px at the chosen text size.
- Deck options: tighter cards with a larger name, a smaller color wheel and curve, and card types and roles as two columns of names and counts.
- Deck view: one scrolling page. The name and details are centered and scroll away; card types and roles come first, then the cards, then the details. The actions (Accept, Back, Export, and a saved deck's) stay in a bar at the bottom. On a touch screen each card row, here and in a saved deck, is 44 px tall and a tap anywhere on it opens the card.
- Decks: the count; one toolbar row with search, a Filters button (colors, size, archetype) that carries the number of filters on, and a Sort button; then the decks as rows of two lines (colors and name, then size, archetype, date, and the "Cards in bulk list" badge). A tap on a row opens the deck, where its bar has Export, Remove, Accept, and Pair with, and the name renames it. Pair packets keeps Back and Merge in a bar at the bottom.
- Buttons, fields, switches, steppers, segmented choices, menu items, the folder tabs, and the tag bubbles in a card's detail are at least 44 px tall on touch screens (a bubble keeps its size inside a 44 px button), segmented choices are also at least 44 px wide, fields use 16 px text so iOS does not zoom, and safe-area insets keep the tabs and sheets clear of the notch and home bar.
- A phone on its side is 768 px or wider, so it gets the desktop layout at about 390 px tall: the sidebar, each screen, and the centered questions scroll when they do not fit, and the Decks table scrolls sideways.
- Nothing needs hover: on a touch screen the rename pencil always shows, a tap on a tag in a card's detail shows what it means, and a tap on a Pair with that is off says why.
- About shows the maker's logo beside the name at every width, and no app icon.
- Import: Back and the title in the header, Import in a bar at the bottom, and the box above the live check. A line that did not match has its name across the row with Skip beside it, and its suggestions as buttons under it.
- Build form and Settings: the desktop forms with tighter page margins; a row's control drops under its label when the two do not fit, the archetype menu narrows to the screen, and the theme color dots are larger on touch screens.

## Screens

### Import

- A text area for pasted lists. Text files dropped on the box or chosen from its hint go below what is already there, several at once.
- Decklists and ManaBox, Moxfield, and Deckbox CSV exports are detected automatically. Help text shows the formats: `4 Lightning Bolt`, `4x Lightning Bolt`, `4 Lightning Bolt (M10) 146`.
- Every line is checked while typing. Lines that did not match are listed, and each can be edited, take a "Did you mean" suggestion, or be skipped (Skip all for the lot).
- Import adds the matched cards to the bulk list; unmatched lines stay in the box. There is no replace-the-list choice.

### Bulk List

- Header: total cards, and color buttons with counts that act as filters.
- A table of cards with quantity, name, mana cost, type, subtype, and tags as bubbles. Thousands of rows are normal, so only rows near the viewport render. With art on, rows show small thumbnails.
- Filters: color, type, subtype, a mana value comparison, tags and subtags, text search, and Clear filters. Sorting is by any column header, or on a phone by the same columns in the Sort and select sheet.
- Card detail: image when art is on, oracle text, type line, tags in plain language. Edit quantity, remove. A right-hand panel, and below 1024 px a sheet that rolls up from the bottom.
- Select removes several cards at once. Export, backup, and clearing live on Settings.
- Analyze: a blue button opens a pane under the list. Recommended decks for Commander, 60, 40, and 20 (five each, found by a background search, with a max colors per deck choice); picking one opens it on Build. Then a color pie and a second pie counting multicolor cards in each color, spells by color and mana value, and by-color tables for card types, roles, creature types, and subtypes.
- Empty state that leads to Import.

### Build

Settings on the left, deck options on the right; on a phone the settings come first and the options under them, on one scrolling page.

- Deck size: 100 (Commander), 60, 40, 20, with one line describing the selected size.
- Then a rarities drop-down with a checkbox per rarity, max copies per card (held at 1 at 100), and infinite basics.
- Colors: five toggles, any number picked, each showing how many cards of that color the bulk list has. At 100 they filter the commander list; once a commander is picked they show its colors. When the picked colors (or the commander's) hold less cheap interaction than the deck size wants, a line under them says so before building.
- Primary archetype: best fit by default, then the archetypes the picked colors can build. Each is Viable, Short (can be picked; builds the nearest deck with a note), or a near miss that says what is missing and cannot be picked. Secondary archetype unlocks once a primary one is picked.
- Options: cards ranked strongest first, each with the deck's name and description, a color wheel, the mana curve, copies per card type, role coverage, a mana warning when a color is stretched, the top synergy, and the nearest-deck note when there is one. No strength number is shown. They arrive one by one with a progress line.
- Commander (100): before a commander is picked, the right side lists the commanders in the bulk list in tiers (top, good, possible) as card-shaped tiles with the deck each leads. Picked colors narrow the list. A picked primary archetype regroups them as Can build, Checking your bulk list, and Not enough cards. The picked commander stays in a pane beside its deck options with a red Change Commander button. Changing any build setting returns to the commander list.
- Empty and failure states: no colors picked; no commanders; no decks meet the settings, each with a Clear settings button where there is something to clear.

### Deck view

The same view serves a fresh build and a saved deck.

- Decklist grouped by type with counts; basics by color; mana costs as symbols. Each card can show why it is there.
- Mana curve bars and the land count with its reasoning in one line.
- Details: archetype and what it does, the deck check, role coverage against targets led by the archetype's own cards, key synergies in plain words, notes. On the web the details pane can widen to half the screen and show more.
- Deck check, under the archetype in the details of a fresh and a saved deck, at every width: what the judge's checks (`docs/judge.md`, part A) find, worst first, one or two plain sentences each, with the cards named and opening their detail on a click. It never grades: no score, no "good". With no findings, one quiet line says what was checked at that size, that there is nothing to point out, and that this does not rate the deck. A deck with a card the card data lacks says it was not checked. It is worked out just after the deck shows and again after a Replace, only for the deck on screen.
- Fresh build: Accept (asks Confirm and remove the cards, Confirm and keep them in the bulk list, or Decline), Back to the options, and Export (Copy as text, Download .txt, Cancel; in the iOS app, Share .txt opens the share sheet).
- Replace (fresh builds): the card detail's Replace this card opens a picker of bulk list cards that fit the deck, closest matches first, each with the jobs it shares with the card going out. Leaving a deck with replaced cards asks Discard your changes? first.
- Saved deck: click the name to rename it; Export; a red Remove that asks Delete or Disassemble (cards go back) for an accepted deck, and Delete for a kept one. A kept deck shows a "Cards in bulk list" badge and a green Accept. A packet has Pair with.
- In a deck view the card detail opens over the deck details, below the header, so the actions stay in view. Below 1024 px it is a bottom sheet.

### Decks

- A list of saved decks with name, size, colors, archetype, and date: color, size, and archetype filters, search, sortable columns, and Export and Remove on each row (on a phone, see "Phone layout").
- Pairing starts from a packet's view: pick another packet, see the combined deck as a preview, then Merge into one deck, which replaces both packets.
- Empty state that leads to Build.

### Settings and About

- Include Un-set and acorn cards. Show card art. Appearance (Light, Dark, System; System by default), Theme color, Text size.
- Your data: Export asks Bulk list, Decks, or Both, then JSON or TXT; Restore from backup asks the same, then the file; Reset settings; a red Clear all data.
- About (its own screen, a sidebar tile or on a phone a folder tab): version, repo link, card data version (the pack in use; in the iOS app a line says the data updates by itself and is used the next time the app starts fresh, not on a return to it), a short Privacy section linking the privacy policy, and the Fan Content, Scryfall, and learned data notices from `ATTRIBUTION.md`.

## Flows

1. **First run**: empty bulk list, Import, then Build, pick an option, Accept, Build again.
2. **Unmatched lines**: fix names inline, take a suggestion, or skip; Import adds what matched.
3. **Build loop**: pick settings, open an option, read the details, Accept or go Back to the options.
4. **Replace**: swap cards in a fresh build before accepting it.
5. **Commander**: pick 100, pick a commander from the list, then an option.
6. **Analyze to Build**: open a recommended deck from the Analyze pane on the Build page.
7. **Keep, then accept later**: a kept deck leaves its cards in the bulk list until it is accepted.
8. **Remove a deck**: Delete, or Disassemble to return the cards.
9. **Pair packets**: preview two packets together, then Merge.
10. **Backup and restore**: export a file, restore it later or on another device.

Types the interface reads are in `packages/core/src/types.ts`; shared hooks and components are exported from `packages/ui/src/index.ts`.

## Constraints

- Card art is off by default and everything must work as text. Art loads from Scryfall on demand and is shown whole and unchanged: no cropping, recoloring, or marks drawn into it. The only thing laid over a card is the small turn-over button on a two-sided card's right edge, away from the artist credit and copyright line. Clicking the art opens it full screen with zoom and drag.
- No user data leaves the device. There is no sign-in and no sync. In the iOS app an export goes to the share sheet, and where it goes from there is the user's own choice.
- Bulk lists can hold thousands of cards; lists must stay fast.
- Color is never the only signal; pair it with mana symbols or labels. Meet contrast guidelines in both themes. Touch targets are at least 44 points on phones.
- The deck view is also the builder's debugging output, so the details must be able to show more without clutter.

## Not built

- A grid view with art on the Bulk List (a design grouped by mana value is noted in `TODO.md`).
- An add-or-replace choice on Import.
