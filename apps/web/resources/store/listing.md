# App Store listing

The App Store listing in English (U.S.), the App Review notes, and the answers to the App Store Connect questionnaires that only the owner can give. Each count was taken with a script, counting characters as App Store Connect does. When the app changes, keep this file and the listing in step.

## Listing text

### Name (9 of 30)

```text
Bulk Brew
```

### Subtitle (28 of 30)

```text
Build decks from spare cards
```

### Promotional text (123 of 170)

```text
Paste the cards you own and get deck options built only from them, strongest first, with the reason each card made the cut.
```

### Description (1,481 of 4,000)

```text
Bulk Brew builds playable decks from the spare Magic: The Gathering cards you already own.

Type or paste your card list, or open a CSV export from a collection app. Pick a deck size and one or more colors, and Bulk Brew builds several deck options from your cards, strongest first. Each deck explains itself: the plan it follows, the job each card does, and how its land count was chosen. Accept a deck and its cards leave your list, so the next deck is built from what is left.

What it does:
• 60, 40 and 20-card decks in one to five colors, and 100-card Commander decks
• Pick an archetype, such as Aggro or Tokens, or take the best fit
• Replace any card with another from your list that does a similar job
• Pair two 20-card packets into one 40-card deck
• See the strongest decks your list can make at every size
• Search and filter your list by color, type, mana value and role
• Export decklists as text, and back up your list and decks
• Open card lists and backups from Files, Mail and other apps
• Works offline, with card data that updates itself
• Optional card images, light and dark mode, and adjustable text size

There is no account, no advertising and no analytics. Your lists and decks stay on your device. Bulk Brew is open source under the MIT License.

Bulk Brew is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
```

### Keywords (97 of 100)

```text
deckbuilder,tcg,ccg,trading,game,collection,mana,curve,edh,singleton,draft,limited,casual,offline
```

No word from the name or subtitle, no trademark, and no other app's name.

### What's New (14 of 4,000)

```text
First release.
```

App Store Connect takes What's New only from the second version on.

### Other fields

| Field              | Value                                              |
| ------------------ | -------------------------------------------------- |
| Support URL        | https://github.com/xbadc0ffe/bulk-brew/issues      |
| Marketing URL      | https://xbadc0ffe.github.io/bulk-brew/             |
| Privacy policy URL | https://xbadc0ffe.github.io/bulk-brew/privacy.html |
| Copyright          | 2026 badc0ffe                                      |
| Primary category   | Utilities                                          |
| Secondary category | Reference                                          |
| Price              | Free                                               |
| Availability       | All territories                                    |

When the site moves to a subdomain of badc0ffe.net (`docs/todo.md`), GitHub Pages redirects the old addresses, but update the marketing and privacy policy URLs to the new ones. The support URL can become a page on badc0ffe.net once it has a contact page.

## App Review notes (1,813 of 4,000)

```text
Bulk Brew builds decks for the Magic: The Gathering card game from a list of cards the user owns. It needs no account or sign-in and has no purchases.

To try it in about a minute:
1. On Bulk List, tap Import.
2. Paste the sample list below into the box, then tap Import 34 cards.
3. Tap Build. Under Deck size tap 40, then under Colors tap Blue.
4. Under Deck options (below the form on iPhone), tap the first deck to open it.
5. Tap Export, then Share .txt, to see the share sheet, and close it.
6. Tap Accept, then the first Confirm. The deck is saved under Decks and its cards leave the bulk list.

Sample list:
1 Arcane Denial
2 Courier's Capsule
2 Creature Bond
2 Donate
2 Dress Down
2 Force Spike
1 High Tide
2 Ioreth of the Healing House
2 Malcator's Watcher
1 Mockingbird
2 Murmurs from Beyond
1 Notorious Throng
1 Retraced Image
2 Seven of Nine, Tertiary Adjunct
2 Sibilant Spirit
1 String of Disappearances
2 Sultai Skullkeeper
2 Thousand-Faced Shadow
2 Tide Shaper
2 Witness of Tomorrows

In the iOS app, beyond the website: exports go to the share sheet; the app opens .txt, .csv and .json backup files from Files, Mail and other apps; Import, Accept and Replace give a light haptic; it works offline with the card data built in, and at most once a day it downloads newer card data in the background, checks each file's size and SHA-256, and uses it from the next launch; it follows the system text size and light or dark mode.

Card images are off by default (Settings, Show card art) and load from Scryfall when turned on. Card names and images are used under the Wizards of the Coast Fan Content Policy, with the notice on the About screen. Links on About open in Safari.

The app collects no data: no account, analytics, advertising or tracking, and the user's lists and decks stay on the device.
```

The sample list is `eval/pools/tiny-blue.txt` without its comment lines. It builds a 40-card blue deck (checked with `npm run demo:build`).

## Questionnaires

1. **App Privacy** (browser only; the API has no way to set it): Data Not Collected. The app has no account, analytics, crash reporting, advertising, or tracking, and nothing the user enters leaves the device (`apps/web/public/privacy.html`, `PrivacyInfo.xcprivacy`). Card images from Scryfall and card data from the project's site are fetched without any user data.
2. **Age rating** (entered; the answers are below): 9+, from the card artwork. Magic card art shows fantasy combat, horror-themed creatures, and swords and other weapons, so those three are Infrequent, the lowest level above None. Everything else is None or No: no realistic violence, no profanity, no mature or sexual content, no gambling or contests, no user-generated content, chat, social features, or shared location, no advertising, no web browser inside the app (links open in Safari), no parental controls or age checks, and no medical or wellness content.
3. **Content rights** (entered): the app contains third-party content, and has the right to use it: card names, text, and images under the Wizards of the Coast Fan Content Policy (the notice is on the About screen and ends the description), and Scryfall's card data and images under Scryfall's API terms, which allow free Magic software that credits Scryfall.
4. **Export compliance:** no non-exempt encryption. `ITSAppUsesNonExemptEncryption` is false in `apps/web/ios/App/App/Info.plist`, so App Store Connect does not ask for each build.
5. **EU trader status** (Digital Services Act, under Business in App Store Connect): the owner's own declaration. Until it is made, the app is not offered in the EU. A trader's address, phone, and email are shown on the App Store in the EU; a non-trader's are not.
6. **App Review contact:** first name, last name, and phone number are the owner's to fill in, under App Review Information on the version page.

## Entered in App Store Connect

Entered through the App Store Connect API on 2026-12-18, each field read back afterwards. Nothing was submitted, released, or deleted.

Set, and confirmed:

| Where                           | Field              | Value                                                    |
| ------------------------------- | ------------------ | -------------------------------------------------------- |
| Version, English (U.S.)         | Description        | as above                                                 |
| Version, English (U.S.)         | Keywords           | as above                                                 |
| Version, English (U.S.)         | Promotional text   | as above                                                 |
| Version, English (U.S.)         | Support URL        | as above                                                 |
| Version, English (U.S.)         | Marketing URL      | as above                                                 |
| Version                         | Version number     | 26.0.62 (was 1.0); no build attached                     |
| Version                         | Copyright          | 2026 badc0ffe                                            |
| App Information, English (U.S.) | Subtitle           | as above; the name stays Bulk Brew                       |
| App Information, English (U.S.) | Privacy policy URL | as above                                                 |
| App Information                 | Categories         | Utilities, then Reference                                |
| App Information                 | Age rating answers | as under Questionnaires; App Store Connect shows 9+      |
| App Information                 | Content rights     | contains third-party content                             |
| Pricing and Availability        | Price              | Free, base country United States                         |
| Pricing and Availability        | Availability       | all 175 countries and regions, and new ones as they come |

Still empty:

- **App Review Information**: refused through the API (409): the record cannot be created without the contact's first name, last name, and phone number, which only the owner has. Paste the App Review notes above into Notes, leave "Sign-in required" off, and add the contact name, phone, and email (info@badc0ffe.net or another).
- **What's New**: refused (409, "cannot be edited at this time"). App Store Connect takes it from the second version on; the text above is ready for that.
- **App Privacy**: browser only; answer Data Not Collected.
- **Screenshots**: uploaded on 2026-12-18, six each, in order: `screenshots/iphone-6.9/` in the 6.9-inch iPhone slot, `screenshots/iphone-6.3/` in the 6.3-inch slot, and `screenshots/ipad-13/` in the 13-inch iPad slot. After making them again (`README.md`), upload them again.
- **Build**: none attached. A build's version must match the version number, so when the build for review is uploaded, change the version number to the build's (now 26.0.62).

Left as found: release after approval (automatic), and no phased release. Apple marks every country "unreleased app" until the first release. China mainland asks for an ICP filing number in App Store Connect for an app sold there, and Apple removes apps without one from that store; if there is none, take China mainland off the list in Pricing and Availability.
