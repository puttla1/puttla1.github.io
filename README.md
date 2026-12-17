# puneeth-alaina.com

Static pages served by GitHub Pages at https://puneeth-alaina.com.

## How pages map to URLs

Each page lives in its own folder as `index.html`:

| File | URL |
| --- | --- |
| `mexico-vacation/index.html` | puneeth-alaina.com/mexico-vacation (locked: see Locked pages) |
| `india-trip/index.html` | puneeth-alaina.com/india-trip (locked: see Locked pages) |
| `greece-trip/index.html` | puneeth-alaina.com/greece-trip (locked, also open to two friends: see Pages shared with friends; unlisted: not linked from the home page) |
| `thank-you-sticker/index.html` | puneeth-alaina.com/thank-you-sticker |
| `to-do/index.html` | puneeth-alaina.com/to-do |
| `grocery-list/index.html` | puneeth-alaina.com/grocery-list |
| `calendar/index.html` | puneeth-alaina.com/calendar |
| `birthday-weekend/index.html` | puneeth-alaina.com/birthday-weekend |
| `print-studio/index.html` | puneeth-alaina.com/print-studio |
| `wedding-venues/index.html` | puneeth-alaina.com/wedding-venues |
| `engagement-gifts/index.html` | puneeth-alaina.com/engagement-gifts |
| `weekends/index.html` | puneeth-alaina.com/weekends (one subfolder per weekend, e.g. `weekends/2026-10-17/`) |
| `fitness/index.html` | puneeth-alaina.com/fitness (unlisted: not linked from the home page) |
| `procore-financials/index.html` | puneeth-alaina.com/procore-financials |
| `art/index.html` | puneeth-alaina.com/art (paintings to see; sign in to check off) |
| `url/index.html` | puneeth-alaina.com/url (short links, sign-in to make; each link opens at puneeth-alaina.com/abcd) |
| `getting-to-know-you/index.html` | puneeth-alaina.com/getting-to-know-you (Alaina’s family fills it in from personal links; sign in to see links and answers) |
| `getting-to-know-you/answers/index.html` | puneeth-alaina.com/getting-to-know-you/answers (everyone’s answers, behind the family password) |

To add a page: create `new-page-name/index.html` (a complete HTML document) and add a link to it in the root `index.html`.

## Setup notes

- Puneeth has two Google accounts, puneeth.uttla@gmail.com and kiwiluver75@gmail.com, and both should see and do the same things. Pages that map an email to a person (`fitness`, `wedding-venues`, `engagement-gifts`, `art`) list both as Puneeth.

- `CNAME` sets the custom domain. Don't delete it.
- `.nojekyll` tells GitHub Pages to serve files as-is, without Jekyll.
- `robots.txt` and `noindex` tags keep these pages out of search engines. Anyone with a link can still open them.
- The root `*.html` files are redirects from the original upload names.

## Shared lists (Firebase)

`to-do/`, `grocery-list/`, `calendar/`, `fitness/`, `wedding-venues/` and `engagement-gifts/` read and write a shared Firestore database (project `puneeth-alaina`) through `shared/firebase.js`. Visitors sign in with Google on every one of these pages (the to-do list included, since Nov 2026); the Firestore security rules decide which accounts can see or edit anything. A page's sign-in screen only hides the page: the rules for its collections (`todo` and `meta` for the to-do list) are what actually keep other people out. The Firebase config in `shared/firebase.js` is public by design. Each browser keeps an on-device copy of the data so lists open instantly and work offline; `shared/firebase.js` wipes that copy (and reloads the page) when a different account signs in on the same browser, and on sign-out, so one account never sees another's data even for a moment.

## Locked pages (`mexico-vacation/`, `india-trip/`, `greece-trip/`)

For a static page that should only open for the approved Google accounts. The repo is public, so the real page is not committed: the folder holds a small sign-in shell (`index.html`, which calls `bootLocked()` from `shared/locked.js`) and the page itself as an encrypted `page.enc.json`.

- Pages are encrypted to the site's public key, `shared/page-key.pub.json` (ECDH P-256 + AES-GCM, code in `shared/page-crypto.js`). The matching private key is in Firestore at `weekends/page-keys`, a collection the rules already limit to the approved accounts. It got there from a one-time setup link (`/mexico-vacation/#k=…`): the first signed-in open with that link saved it. It is not stored anywhere else.
- `shared/locked.js` reads that key with one plain request to Firestore's REST API (signed in as the visitor, so the rules still apply) and only falls back to the regular Firestore client if that fails. The regular client shares its connection and on-device copy with the site's other open tabs and could leave a locked page stuck on "Opening…". After 8 seconds the page shows what it's waiting on and a Try again button. The shells import it as `locked.js?v=3`; bump the number when changing it so browsers don't keep a cached copy.
- To publish or update a locked page: `node tools/lock-page.mjs path/to/plain.html folder-name`, then commit the new `page.enc.json`. No key or setup link is needed for this.
- To lock another page: copy the `mexico-vacation/index.html` shell into its folder, change the title and dates, and run the tool.
- Never commit the plain HTML. The plain pages are kept as Puneeth's private Claude artifacts "Monterrey New Year", "Udaipur, by way of Istanbul" and "Greece & Copenhagen Trip (v18)"; edit that, then re-run the tool. Versions of the page from before Nov 2026 are still in this repo's git history.
- Files next to a locked page are not locked. `mexico-vacation/menus/` holds unofficial English translations of Pangea's menus (PDFs, made from Puneeth's Claude design "Pangea menus in English"), which the trip page links to; anyone with their link can open them, so keep anything private out of that folder.

## Pages shared with friends (`greece-trip/`)

A locked page that a few people besides the approved accounts can open. `greece-trip/` is the June 2026 Greece & Copenhagen itinerary (v18 from June 12, 2026, first hosted on puneeth-alaina-greece.com), shared with Newton and Ambika in Dec 2026. Its links to that old site's booking and ticket pages, and to the Dulles → Athens guide, were taken out, since that site is behind a login, and so were the leftover to-dos and the links into Puneeth's own accounts (SAS, FerryHopper, Sky Express, Airbnb). `greece-trip/menus/` holds the English menus for O! Hamos!, Cantina and Metaxi Mas, copied from the old site's repo (`puttla1/puneeth-alaina-greece`); like any file beside a locked page, anyone with their link can open them.

- The shell calls `bootLocked({ share: 'greece-trip' })`. Puneeth and Alaina open it with the site key as usual. Anyone else reads `pageAccess/greece-trip` = `{ k, who, at }`: `k` is that page's own AES key (`pageSecret()` in `shared/page-crypto.js`), which opens only this `page.enc.json` and reveals nothing about the site key; `who` is the guests' emails, lowercase. The emails live only in Firestore, not in this public repo.
- To add or remove a guest, edit `who` in that doc (Firebase console, or the claude-helper service account).
- Locking the page again changes `k`. Guests then see "This page was just updated" until Puneeth or Alaina opens it once, which saves the new `k` (`syncShare` in `shared/locked.js`). With the service account, set it right away instead: `k = pageSecret(box, pub, d)` with `d` from `weekends/page-keys`.
- To share another locked page: give its shell `share: '<folder>'`, then make `pageAccess/<folder>` with `k` and `who`.

The Firestore rules have this block (above the approved-accounts catch-all, which is what lets Puneeth and Alaina make and change these docs):

```
match /pageAccess/{page} {
  allow get: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email.lower() in resource.data.who;
}
```

## Icons

`icons/` holds the tab and home-screen icons: `amp` (home and misc pages), `check` (to-do), `basket` (grocery list), `calendar` (calendar), `plane` (trip pages), `apple` (food log), `venue` (wedding venues), `gift` (engagement gifts), `link` (short links), `frame` (paintings to see). Each has an `.svg` for browser tabs, a `-32.png` fallback and a `-180.png` for iPhone home screens. New pages should link one in their `<head>`. `favicon.ico` at the root is the default for anything that doesn't.

## Food log (`fitness/`)

Collections: `fitnessLog` (one doc per logged item, keyed by `wd` = person_date), `fitnessFoods` (shared food library; scanned foods are stored as `bc` + 13-digit barcode), `fitnessProfiles` (daily targets per person). Barcodes are looked up in the library first, then Open Food Facts, then USDA FoodData Central. Search uses USDA (`USDA_KEY` at the top of the page script, Puneeth's free key). `fitnessProfiles` also holds each person's accent color; light/dark is saved per phone. "Fill from a photo of the label" posts the photo to the grocery worker's `/label` route (Claude Haiku reads the Nutrition Facts panel). `fitness/vendor/` holds the barcode reader used on phones without a built-in one (iPhone Safari).

## Wedding venues (`wedding-venues/`)

Collection `weddingVenues`, one doc per venue. Text fields are free text; `est` is a number (rough all-in cost) with `estNote`; `rP`/`rA` are 0–5 star ratings; `tour` is a local `YYYY-MM-DDTHH:MM` string. All venue data lives only in Firestore; the page holds no venue content. (The original 13 venues were imported once in Oct 2026; the import code has since been removed.) Columns are defined in the `COLS` list at the top of the page script.

## Engagement gifts (`engagement-gifts/`)

Signed-in only. Collection `engagementGifts`, one doc per gift: `from`, `side` (`P`/`A`/`F`), `rel`, `kind` (`gift`/`cash`/`check`/`card`), `amt` (number or null), `recv` (`YYYY-MM-DD`), `dep` (deposited, cash and checks only), `gift` (description), contact fields `email`, `phone`, `env` (name on envelope), `a1`, `a2`, `city`, `st`, `zip`, `country`, and the thank-yous: `by` (who's writing, `P`/`A`/blank), `em` (`todo`/`sent`/`other`) with `emAt`, `cd` (`todo`/`written`/`mailed`/`skip`) with `cdAt`, plus `notes`. Photos are stored in Firestore, not Firebase Storage: each full-size photo is its own doc in `engagementGiftPhotos` (`g` = gift id, `src` = JPEG data URL, shrunk in the browser to stay under Firestore's 1 MB doc limit), and the gift doc keeps `photos: [{id, t}]` with a small thumbnail per photo. Up to 6 photos per gift. Due dates (email within 7 days of `recv`, card within 30) and the ceremony date are constants at the top of the page script. The thank-you message box is a draft helper only; nothing is sent from the page. Puneeth's dad (rao.jagadish@gmail.com) can also open this page: the Firestore rules have a separate block for just these two collections, so his account can't read anything else on the site.

## Weekends (`weekends/`)

Signed-in only. `weekend.js` and `weekend.css` are shared; each weekend is a folder named by its Saturday date holding a small `index.html` shell. Collection `weekends`, one doc per weekend (id = folder name) with `days`, `items` (timetable), `todos`, `week` (cleaning plan), `places`, `notes`. Optional: `guide` (read-only "Know before you go" cards: `title`, `intro`, `points` of `{lead, text}`, source `links`), `guideHint`, `links` on an item (https only), `weather.start`/`weather.end` to narrow the forecast, `weather.tz` for a trip outside Central time (default `America/Chicago`), and `who: "S"` for Sri & Sudhamsh. A plan can start before the weekend (prep days); with more than three days the day tabs scroll on phones. No plan content is committed: a new weekend ships as an AES-GCM-encrypted `seed.json`, and the key only lives in a one-time setup link (`#k=…`). The first signed-in open with that link writes the plan to Firestore; after that `seed.json` can be deleted. To re-plan a weekend that was already loaded, ship a new `seed.json` and give a setup link ending `#k=…&replace=1`: opening it overwrites that weekend's doc, including any ticks and edits.

### Private weekends

A weekend only Puneeth's two accounts can open. These stay out of Firestore on purpose: the `weekends` collection is readable by every approved account, and the hub lists everything in it.

- The folder holds a sign-in shell (`index.html`, which calls `bootPrivate()` from `weekends/private.js`) and the plan as an AES-GCM-encrypted `plan.enc.json`. The plan is the same shape as a weekend doc (`start`, `end`, `title`, `summary`, `days`, `items`, `places`, `guide`, `todos`, `weather`), plus optional `eyebrow`, `pills` (`{lead, text}` chips under the title), `planHint` and `footer`. Links may be `https://` or `tel:`. `weekends/private-view.js` draws it with the regular weekend styles.
- The key exists only in Puneeth's link, `puneeth-alaina.com/weekends/<date>/#k=…`, never in this repo or in Firestore. Opening that link once on a device, signed in as puneeth.uttla or kiwiluver75, keeps the key in that browser's storage (`pw.keys`), so after that the page opens there with sign-in alone and shows up at the top of that device's Weekends list, tagged "Just you". Any other account gets "doesn't have access", and the file can't be read without the key anyway.
- Ticks are saved on the device (`pw.ticks.<date>`), not shared.
- To make one: `node tools/private-weekend.mjs lock plan.json <date>` writes `weekends/<date>/plan.enc.json` and prints the link; copy an existing private weekend's `index.html` shell (the one that calls `bootPrivate`) into the folder and change the date in it. To change a plan without changing the link: `node tools/private-weekend.mjs open <date> <key> plan.json`, edit, then `lock plan.json <date> <key>`. Never commit the plain plan JSON.

## Procore financials (`procore-financials/`)

Static page, no Firebase. All figures live at the top of the page script in USD thousands, as filed: `RAW` holds the three statements (one array of FY2023–FY2025 values per line, plus the "What it is" and "At Procore" text), `SUPP` holds earnings-release figures (non-GAAP, customers, RPO, shares outstanding), and `P22` holds the FY2022 values used for growth rates and averages. `EDGES` lists the cross-statement connections and `RG` defines the ratios. To add a year, append a value to every array and to `YRS`/`YEND`. The share price default for the valuation group is `state.price`.

## Birthday weekend vote (`birthday-weekend/`)

The page itself is public. Only the vote and flights sections sign in: collection `birthdayPoll`, one doc per voter keyed by lowercase email, with `name` (first name from Google), `dinner` (Friday dinner picks), `picks` (Saturday afternoon picks) and `at`. Both votes are defined in `POLLS` in the page script; saves merge, so each vote keeps the other's picks. Guests also add their own flights in the "Your flights" section: collection `birthdayFlights`, same keying, with `name`, `inFlight`, `inFrom`, `inDate`, `inTime`, `outFlight`, `outTo`, `outDate`, `outTime`, `flNote`, `at`. `KNOWN` at the top of the flights code holds what was already known from the group chat (shown until a guest saves their own entry), and `HOSTS` (Puneeth and Alaina) don't get the flights form. The Firestore rules have a separate block that lets the guests' accounts read both collections and write only their own docs.

## Short links (`url/`)

Making a link needs a Google sign-in with one of the three approved accounts; opening one doesn't, so a TV can use it. `url/` makes a random four-letter code (lowercase, no `l`) and saves it to Firestore collection `links` with the signed-in user's token, one doc per code: `u` (the long link, http or https only) and `at` (when it was made). The code opens at puneeth-alaina.com/abcd: there is no page at that path, so GitHub Pages serves `404.html`, whose head script looks the code up and redirects (only to http or https links). That script is old-style JavaScript on purpose so older TV browsers run it; `/url/abcd` and capital letters work too. Both pages call the Firestore REST API directly. A list of links made on each device is kept in that browser's storage only. Avoid naming a new page folder with exactly four letters, since a real page at that path would hide a short link with the same code.

The Firestore rules have this block (above the approved-accounts catch-all, which is what lets the three accounts make links):

```
match /links/{code} {
  allow get: if code.matches('[a-z]{4}');
}
```

## Getting to know you (`getting-to-know-you/`)

The paper "Getting to Know You" sheet as a form, for Alaina's side of the family: Jonathan, Jana and Cooper Milam, Alaina, Barbara Griffin, Lilly Morrison, and Puneeth (the `FAMILY` list at the top of the page script). Nobody signs in to fill it in. Each person has a personal link, `puneeth-alaina.com/getting-to-know-you/#k=<code>`, and only someone with that link can open or save that person's sheet. The links are not in this repo: opening the page with no code and signing in as Puneeth or Alaina lists everyone with Copy link / Text it / Open, whether they've filled it out, and their answers. A person with no link yet gets a "Make link" button there.

Collections: `familyInvites/{code}` = `{ name, at }`, and `familyForms/{code}` = `{ name, a, at }` where `a` holds the answers (only the ones filled in, all strings): `bdayMonth` (1–12), `bdayDay`, `nick`, the favorites `food`, `color`, `hobby`, `store`, `snack`, `movie`, `restaurant`, `outdoor`, `book`, `drink`, `scent`, `treat`, the This or That picks `booksMovie`, `sweetSalty`, `musicPodcasts`, `sunriseSunset`, `mountainsBeaches`, `nightOutIn`, `earlyBirdNightOwl` (value is the word picked, e.g. `Books`), `phone`, `email`, `interests`, `happiest`. Each save replaces the whole doc, so people can come back to their link and change answers. The family side calls the Firestore REST API with no sign-in; unsent answers are kept in that browser's storage as a draft.

The Firestore rules have this block (above the approved-accounts catch-all, which is what lets Puneeth and Alaina list everything and make links):

```
match /familyInvites/{code} {
  allow get: if code.matches('[a-z2-9]{12}');
}
match /familyForms/{code} {
  allow get: if code.matches('[a-z2-9]{12}')
    && exists(/databases/$(database)/documents/familyInvites/$(code));
  allow create, update: if code.matches('[a-z2-9]{12}')
    && exists(/databases/$(database)/documents/familyInvites/$(code))
    && request.resource.data.keys().hasOnly(['name', 'a', 'at'])
    && request.resource.data.name == get(/databases/$(database)/documents/familyInvites/$(code)).data.name
    && request.resource.data.a is map
    && request.resource.data.a.size() <= 40
    && request.resource.data.at is timestamp;
}
```

To cut off a link, delete its `familyInvites` doc; that person's saved answers stay but can no longer be opened or changed with the old link.

### Everyone's answers (`getting-to-know-you/answers/`)

Everyone's sheets in one place for the family, behind a shared password (Sherman; typed in any case, spaces trimmed). "By person" shows each sheet filled in like the paper; "By question" lists everyone's answer to each question, birthdays in order from today, and This or That picks by side. It reads the sheets live, so changes made through personal links show up on the next load. People who haven't sent theirs are listed as "Still waiting on…". The device remembers the password until "Lock this page".

How it's locked: `familyBoards/{id}` = `{ people: { "<full name>": "<code>" }, at }`, where `id` is the SHA-256 hex of `puneeth-alaina getting-to-know-you board:` plus the lowercased password. The rules only allow reading that doc by its exact id (`allow get: if board.matches('[a-f0-9]{64}')`, no listing), so the password is the way in; the codes in it then read each `familyForms/{code}`. That means anyone with the password can also open the personal links, same as the group text that shared them. To change the password, make a new `familyBoards` doc for the new password's id and delete the old one. A new person (a new invite) needs adding to the `people` map too.

## Paintings to see (`art/`)

Four tabs, one per artist (Vermeer, Carel Fabritius, Frederic Edwin Church, Albert Bierstadt), each with every painting, its museum, photo, a short description for the best-known ones, and links to Wikipedia and the museum's page. Everyone, signed in or not, sees Puneeth's checkmarks and notes. Only Puneeth can change them, from either of his accounts (puneeth.uttla and kiwiluver75): the page shows edit controls only to those, and the Firestore rules let anyone read `artSeen/puneeth.uttla@gmail.com` but only those two accounts write it (the approved-accounts catch-all skips `artSeen`). The checkmarks are one Firestore doc, `artSeen/puneeth.uttla@gmail.com`, with `seen` = `{ paintingId: { d: "YYYY-MM-DD" or "", n: note } }`. Tapping "Mark as seen" saves today's date; tapping the "Seen" pill lets you change the date (or leave it blank), add a note, or remove the checkmark. Entries saved before Dec 2026 as a bare date string are still read. Painting ids are Wikidata ids, so keep them stable.

The list is `art/paintings.json`, built by `python3 tools/art/build.py` from:
- `tools/art/raw/`: a Wikidata snapshot. GitHub can reach Wikidata and Claude's workspace can't, so the GitHub Action `.github/workflows/art-data.yml` runs `tools/art/fetch.py` and commits the snapshot. It runs when the fetch script changes, or by hand from the repo's Actions tab ("Art tracker data" → Run workflow).
- `tools/art/curated.py`: the hand-written layer. `VERMEER` and `FABRITIUS` are hand-curated catalogues (in `CATALOGS`; statuses `stolen`, `disputed` and `private` are shown but don't count toward the goal). Fabritius is fetched by painting id (`ITEMS` in fetch.py), since some of his works aren't linked to him on Wikidata. `DESC` has the Church and Bierstadt descriptions, `DATES` fixes a few dates, `SKIP` drops bad Wikidata items, and `MUSEUMS` gives each museum's display name and city (the build fails on a museum missing from it).

Church and Bierstadt include only paintings Wikidata places in a public museum (plus the White House and the Capitol). Photos load from Wikimedia Commons.
