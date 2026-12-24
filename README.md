# The Void Hub — how it's built

## The folder structure

```
system-hub/
├── index.html      Home page: a menu linking to each section
├── members.html    The Members list, and the form to add or edit someone
├── member.html     One member's own page (used for every member)
├── media.html      Everyone's photos, videos, audio and links in one place
├── chat.html       Chat: the group chat, and smaller chats between some of us
├── notes.html      Notes left for one member, several, or everyone
├── backup.html     Make a backup file, or load one back in
├── library.html    The Library: glossary, guides, grounding, lore, resources
├── lists.html      Lists: to-do, shopping, wishlist, packing, chores
├── calendar.html   Calendar: a month view, events and who they're for
├── css/
│   ├── styles.css  One stylesheet shared by every page
│   ├── member.css  Extra styles only a member's own page uses
│   ├── social.css  Extra styles only the Chat and Notes pages use
│   ├── lists.css   Extra styles only the Lists page uses
│   └── calendar.css  Extra styles only the Calendar page uses
├── manifest.json   The app's name, icons and colours for the Home Screen
├── service-worker.js  Lets the app open without internet
├── js/
│   ├── app.js      Small bits every page needs (switches on the service worker)
│   ├── db.js       Saving and loading data (IndexedDB). Shared by every page.
│   ├── members.js  The code that makes the Members page work
│   ├── member.js   The code that makes a member's own page work
│   ├── member-info.js  What a member record looks like (shared)
│   ├── home.js     The two tabs on the home page
│   ├── things.js   One member's own things, as cards (Home and their page)
│   ├── gallery.js  The media grid and viewer (their page and the Media page)
│   ├── media-page.js  Whose media the Media page shows
│   ├── event-dates.js  Working out which days events land on (shared)
│   ├── chat.js     The code that makes the Chat page work
│   ├── notes.js    The code that makes the Notes page work
│   ├── social.js   What Chat, Notes and Home share (who's who, what's new)
│   ├── links.js    Turns web addresses in typed text into links (shared)
│   ├── backup.js   The code that makes the Backup page work
│   ├── library.js  The code that makes the Library page work
│   ├── library-starters.js  The starter pages the Library begins with
│   ├── lists.js    The code that makes the Lists page work
│   └── calendar.js The code that makes the Calendar page work
└── icons/          Home Screen icons, drawn from logo.svg
```

**Why it's split up this way:** each kind of file has one job.
HTML says *what's on the page*, CSS says *how it looks*, JavaScript says
*what it does*. Keeping them in separate folders means when something
looks wrong you open the CSS, and when something breaks you open the JS.

Each new feature will follow the same recipe: one new `.html` page and one
new `.js` file. Lists will be `lists.html` + `js/lists.js`, and so on.
`db.js` and `styles.css` are shared, so we write them once.

## How the Members page works

1. **`members.html`** has a form (name, pronouns, role, colour, notes) and an
   empty list. At the bottom it loads `db.js`, then `members.js`. Order
   matters, because `members.js` uses things `db.js` defines.
2. **`db.js`** opens a database called `system-hub` on the phone, with one
   "object store" (like a drawer) called `members`. It gives us four simple
   functions: `HubDB.getAll`, `HubDB.get`, `HubDB.put` (add or update) and
   `HubDB.remove`. Nothing leaves the phone.
3. **`members.js`** does three things:
   - When the form is submitted, it gathers the inputs into an object like
     `{ id, name, pronouns, role, color, notes }` and saves it with `HubDB.put`.
     New members get a random unique `id`.
   - **Edit** copies a member back into the form and puts their id in a hidden
     field. Saving with the same id replaces the old record instead of adding
     a new one.
   - **Delete** asks "are you sure?" and then removes the record.
   - After any change, `renderMembers()` clears the list and redraws it from
     the database. Always redrawing from the saved data keeps the screen and
     the storage from ever disagreeing.

Every file is full of comments explaining each line. Reading `members.js`
top to bottom is the best next step.

## Step 2: fuller member profiles

The Members form now has the same fields as the Members database in the
Notion hub: name, pronouns, status, role, colour, aesthetic, comfort items,
sensory likes, sensory avoids and notes. Fused members show in their own
section at the bottom, like the "Fused" view in Notion.

New things this step teaches (all in `members.html` and `js/members.js`):

- **`<select>`** is a drop-down (Status). **Checkboxes** let you pick more
  than one (Role). They all share `name="roles"`, so `FormData.getAll("roles")`
  collects every ticked one into a list.
- **`<details>` / `<summary>`** make a section you can tap to open and close,
  with no JavaScript at all. The optional fields and each card's "More" use it.
- **Lists of settings at the top of the file** (`ROLES`, `TEXT_FIELDS`).
  To add a role, add it to `ROLES` and the checkbox appears on its own.
- **No database change was needed.** IndexedDB doesn't have fixed columns;
  each member is just an object, so new fields can simply be added. Members
  saved earlier don't have the new fields, so `withDefaults()` fills in
  anything missing when they're loaded. The old single "role" text is turned
  into the new list of roles, and kept even if it isn't one of the `ROLES`.

## Step 3: more fields and a role drop-down

New fields: age, traits, communication style, likes, dislikes, and positive
and negative triggers. Age is a text box rather than a number box, so
answers like "teen" or "ageless" work.

Roles are now picked from a drop-down. Chosen roles show as tags with an
× to remove them. "Custom role…" at the bottom of the list lets you type
any role.

How it works, in `js/members.js`:

- **`chosenRoles`** is a list (an "array") the page keeps while the form
  is open. Picking from the drop-down adds to it, × removes from it, and
  Save stores it on the member.
- **Custom roles are remembered without a new database store.** Every time
  the list is drawn, `updateRoleChoices()` looks through all members for
  roles that aren't in `ROLES` and adds them to the drop-down. So once one
  member has "Gatekeeper", everyone can pick it.
- **`[hidden] { display: none !important; }`** in the CSS: the `hidden`
  attribute only works if no other CSS rule gives the element a `display`
  value. This line makes `hidden` always win.

## Step 4: installing on the Home Screen

Three pieces turn a website into something that installs like an app (a
"PWA", progressive web app):

- **`manifest.json`** tells the phone the app's name, its icons, and that it
  should open `"display": "standalone"`, meaning full screen with no
  browser address bar.
- **Tags in each page's `<head>`** point to the manifest and the icons.
  iPhones also read a few `apple-` tags of their own.
- **`service-worker.js`** is a script the browser runs in the background.
  Every file request passes through it. It tries the internet first (so
  you always get updates) and falls back to a saved copy when offline.
  `js/app.js` switches it on.

The icons in `icons/` are drawn from `icons/logo.svg`, a slightly uneven spiral
that glows with soft light. To change the logo, swap in new PNGs with the same file
names and sizes, then change `CACHE_NAME` in `service-worker.js` so phones
fetch the new ones.

**To install on an iPhone:** open the site in Safari, tap Share, then
"Add to Home Screen". **On Android:** open it in Chrome, tap the ⋮ menu,
then "Add to Home screen" or "Install app".

**One thing to know:** on iPhones, the Home Screen app keeps its own
storage, separate from Safari. Members added in Safari won't appear in the
installed app (and the other way round). Pick one and use that, or move
data across with a backup (see Step 5).

## Step 5: backups

Everything the app saves lives only on this phone, and deleting the Home
Screen app or clearing Safari's data can wipe it. The **Backup** page makes
a copy you can keep somewhere safe.

**To make a backup on an iPhone:** Home → Backup → "Share or save to
Files" → "Save to Files" → pick iCloud Drive or On My iPhone → Save. (You
can also AirDrop it, or email it to yourself.) On a computer, "Download
backup file" puts it in Downloads.

**To load a backup:** Backup → "Pick a backup file" → choose the file. The
page tells you what's in it, then you pick:

- **Add to what's here** keeps the app's current data and adds the backup's.
  If the same member is in both, the backup's copy wins.
- **Replace everything** wipes the app's data and puts the backup in its place.

This is also how to move data between Safari and the Home Screen app: make a
backup in one, load it in the other.

What's in the file: it's plain text in **JSON** format, so you can open it
in any text editor and read it. It holds every database store (right now
`members` and `library`) and which member was picked in "Who's here?". It never
leaves the phone unless you share it.

New things this step teaches (in `js/backup.js` and `js/db.js`):

- **`JSON.stringify` and `JSON.parse`** turn objects into text and text
  back into objects. That's all a backup file is.
- **`File`, `URL.createObjectURL` and `<a download>`**: making a file in the
  page and asking the browser to save it, with no server involved.
- **`navigator.share`** opens the phone's share sheet. iPhones only allow it
  right after a tap, so the page prepares the file *when it opens*, and the
  tap just hands it over.
- **Checking input you didn't create.** `checkBackup()` makes sure a picked
  file really is one of our backups before anything is changed.
- **Transactions are all-or-nothing.** `HubDB.restore` in `db.js` loads
  everything in one transaction, so if something fails halfway the browser
  undoes it and your data is left as it was.
- **New sections are backed up on their own.** `HubDB.storeNames()` asks the
  database which stores exist, so when Lists is added it's included with no
  change to the Backup page.

## The Library

Home → Library. It has five sections: **Glossary**, **Welcome guide**,
**Grounding & coping**, **System lore** and **Trusted resources**. Tap a
section button to see just that one, or type in **Search** to find a word.
Tap a page's title to open it.

**Every page is yours to change.** The Library comes with starter pages:
plural words for the glossary, grounding exercises, and fill-in-the-blank
templates (the bits in [square brackets]) for the welcome guide and lore.
Tap a page, then **Edit** to rewrite it, or **Delete** to remove it. "Add a
page" at the bottom adds a new one. Each page can be signed with **Written
by**, which starts as whoever is picked in "Who's here?".

If a starter page gets deleted by accident, "Bring back missing starter
pages" adds back only the ones that are missing. Pages you've edited are
never touched. Library pages are included in backups automatically.

New things this step teaches:

- **Changing the database's shape.** A new kind of data needs a new store,
  so `DB_VERSION` in `db.js` went from 1 to 2 and `onupgradeneeded` creates
  the `library` store. Phones that already have members keep them: the
  upgrade only adds the new, empty store.
- **Seeding data once.** `seedOnce()` in `library.js` copies the starter
  pages in the first time the Library opens, and writes a note in
  localStorage so it never does it again (even if you delete them all).
  Starter pages have fixed ids like `starter-glossary-front`, which is how
  "Bring back missing starter pages" knows which ones are missing.
- **Settings lists drive the page.** `SECTIONS` at the top of `library.js`
  builds the section buttons, the form's drop-down and the groups. To add a
  section, add a line there.
- **Template literals.** The starter pages in `library-starters.js` use
  `` `backticks` `` so the text can run over several lines.
- **Making links safely.** `appendTextWithLinks()` finds web addresses with a
  *regular expression* (a pattern for matching text) and builds each link with
  `createElement`, never `innerHTML`, so typed text can't turn into HTML.
- **`<details>` for a tidy page.** Each page and the "Add a page" form are
  `<details>`, so only titles show until something is tapped.

## Lists

Home → Lists. There are five lists, the same as the Notion hub: **To-do**,
**Shopping**, **Wishlist**, **Packing** and **Chores**. Each item can be
for one or more members, for the **collective** (everyone), or both.

- **Adding:** type in the box at the top and tap **Add**. It goes into the
  list you're looking at (To-do if "All" is picked), for the person shown
  under the box. "Add an item with details" further down lets you pick the
  list and who it's for, and add a due date, the energy it needs (Low spoon,
  Medium, High spoon) and notes.
- **Ticking off:** tap the box (or the words). The item is crossed out, then
  hides. Tick **Show ticked-off items** to see them again and untick one.
- **Whose items:** starts on whoever is picked in "Who's here?" and shows
  their items plus the collective's. Pick "Everyone's" to see it all, or
  "Collective only". Switching "Who's here?" switches this too.
- **Energy:** pick "Low spoon" on a low day to see only the easy things.
- **Due dates:** items due soonest come first; late ones say **Overdue**.
- **Editing and deleting:** tap **Edit** on an item. Its "Delete item"
  button is in the form, out of the way of your thumb while ticking.
  **Delete ticked-off items** clears the done items you're looking at
  (handy after a shop).

New things this step teaches:

- **One store for many lists.** Every item from every list lives in one
  `lists` store, with a `list` field saying which list it's in. Moving an
  item from Wishlist to Shopping is just changing that field, and a new kind
  of list is one line in `LISTS` at the top of `lists.js`, with no database
  change. `DB_VERSION` went up to 3 to create the store.
- **Checkboxes in forms.** An unticked checkbox isn't sent at all, so
  `data.has("collective")` means "was it ticked?". Several boxes with the
  same `name` (one per member) come back together with `data.getAll("members")`.
- **A name to avoid.** The input is called `text`, not `item`, because
  `form.elements.item` is already a built-in function of every form, so an
  input with that name can't be reached that way. (Found while testing!)
- **Sorting with a compare function.** `compareItems()` tells `sort()` which
  of two items goes first: not-done before done, then by due date.
- **Dates as text.** A date box gives `"2026-12-24"`. Written that way, dates
  sort correctly as plain text, so "is it overdue?" is just
  `item.due < todayText()`.
- **A page's own stylesheet.** `css/lists.css` holds the styles only this
  page uses, so `styles.css` stays shared and tidy.

## The Closet

Home → Closet. Every piece of clothing gets a card with who
wears it, its colour, aesthetic, whether it's sensory-safe, its condition,
where it's kept, notes, and an optional photo. The fields match the Closet
database in the Notion hub.

- **Whose is it?** Tick one or more members under **Worn by**, or tick
  **Shared** if anyone can wear it. New items start ticked for whoever is
  picked in "Who's here?", which saves a tap.
- **Finding things.** The top row of buttons is *whose*: **Everyone's**,
  **Shared**, or a member. Picking a member shows their clothes *and* the
  shared ones, since the question is usually "what can I wear?". The second
  row is the category (Top, Bottom, Outerwear, Shoes, Accessory, Cosplay;
  dog gear now lives in the Inventory as "Nonhuman gear"). **Search** looks through every field, including names.
- **Aesthetic** works like Roles on the Members page: pick from Cozy,
  Cottagecore, Techwear, Alt, Kidcore, or add your own with "Custom…".
- **Photos** can be taken with the camera or picked from the library.
  Closet items (photos included) are in backups automatically.

New things this step teaches:

- **Another database upgrade.** `DB_VERSION` went to 4 and
  `onupgradeneeded` adds a `closet` store. Members and Library pages stay put.
- **Tick boxes that share a name.** Every member box is called `wornBy`, and
  `FormData.getAll("wornBy")` returns all the ticked ones as a list.
- **Shrinking photos with a `<canvas>`.** `shrinkPhoto()` in `closet.js`
  draws the photo at most 800px wide and saves it as JPEG text (a *data
  URL*). A phone photo goes from a few MB to about 100 KB, and because it's
  text it fits straight into backup files.
- **A gotcha worth knowing:** the item's name box is called `name`, not
  `item`, because `form.elements.item` is already a built-in function on
  every form. Using it would quietly break editing.
- **Settings lists again.** `CATEGORIES` and `AESTHETICS` at the top of
  `closet.js` build the buttons and drop-downs. Add a line to add a choice.

### Aesthetic moodboards

Closet → **Aesthetic moodboards**. A moodboard is a visual guide to one
aesthetic: a name, a description, a colour palette, pictures, and links
(Pinterest boards, playlists, videos). Each board can be the
**Collective's**, one member's, or several members'. Tick as many as fit.

- **Pictures** come from the camera or photo library, several at a time.
  The first one is the cover; tap **Make cover** on another to swap. Tap a
  picture on a board to see it full screen.
- **Clothes that match.** If a board's name matches an aesthetic tag on
  Closet items (say, "Cozy"), the board lists those clothes under **In the
  Closet**. The name box suggests aesthetics the Closet already uses.
- **Video and music stay as links.** A video would fill the phone fast, so
  the app keeps a link to it instead.
- Boards and their pictures are in backups automatically. Pictures make
  backup files bigger, so the file may take a moment to share.

New things this step teaches:

- **Picking several files.** `<input type="file" multiple>` lets you choose
  many pictures, and `moodboard.js` shrinks them one at a time so the phone
  doesn't run out of memory.
- **GIFs are special.** Drawing a GIF on a `<canvas>` keeps only its first
  frame, so GIFs are saved as they are (up to 2 MB) using `FileReader`.
- **Lists inside a record.** A board holds a list of colours and a list of
  pictures. The form edits copies of them (`formColours`, `formPictures`),
  and nothing is saved until **Add board** or **Save changes** is tapped.
- **A pop-up with `<dialog>`.** `showModal()` opens the big picture on top
  of everything, with a dark background (styled with `::backdrop`).
- **Safe links.** Only lines starting with `http://` or `https://` become
  links, so typed text can never become a harmful `javascript:` link.
- **A page's own stylesheet.** `css/moodboard.css` holds this page's styles,
  so the shared `styles.css` didn't need to change.

## Support page

Home → Support. This is for plans written ahead of time, so nobody has to
work things out in a hard moment. It copies the Notion hub's "Support &
Accessibility" table. Each plan has:

- a **Title** and a **Type**: Shutdown/meltdown plan, Sensory plan,
  Routine, Visual schedule, Accommodation, Script or Safe foods
- **Use when**: when to reach for it. It shows under the title, so you can
  read it without opening the plan.
- **Who it's for**: Collective, any members, or both
- **Notes**: the plan itself

**Fill in a template** puts a starting point for the chosen type into Notes,
with the bits to fill in [in square brackets]. For **Routines** and **Visual
schedules**, each line of Notes becomes a step you can tick off. The ticks
aren't saved, so the routine starts fresh each time the page opens.

When someone is picked in "Who's here?", a tick box appears at the top:
**Only show plans for [name] and the Collective**. Grounding exercises stay
in the Library, and the Support page links there instead of copying them.
Support plans are included in backups automatically.

New things this step teaches:

- **Another database upgrade.** `DB_VERSION` in `db.js` went from 4 to 5
  to add the `support` store. Each upgrade only adds what's missing, so a
  phone on an older version keeps everything and just gets the new store.
- **Many tick boxes, one name.** Every member tick box is called `members`,
  and `FormData.getAll("members")` gives back an array of the ticked ones.
- **Listening on the whole page.** The "Who's here?" drop-down is built by
  `theme.js` after the page loads, so `support.js` listens for `change`
  events on the whole `document` and checks where they came from. Events
  "bubble up" from the element that changed to the page around it.
- **`:has()` in CSS.** `label:has(input:checked)` means "a label that
  contains a ticked box", which is how ticked steps get crossed out with no
  JavaScript.

## The Calendar

Home → Calendar. The month is at the top: tap **‹** and **›** to move between
months, **Today** to jump back, and any day to see what's on it. Days with
events get little coloured dots (a member's colour, or the theme colour for
collective events). **Coming up** lists the next five events from today.

**Show** picks whose events to see: everyone's, collective ones only, or
one member's (their own events plus the collective ones). Handy when
someone fronts and only wants to see what's relevant to them.

Tap an event to open it, then **Edit** or **Delete**. **Add an event on this
day** opens the form with that date filled in, and ticks whoever is picked in
"Who's here?". The fields match the Calendar database in the Notion hub:
what, type (School, Appointment, Social, Spiritual, Hobby, Rest day, Other),
date, all day or a start and end time, an optional last day for things that
run over several days, where, who it's for (Collective and/or members),
sensory prep and notes. Events are included in backups automatically.

New things this step teaches:

- **Dates as text.** Events save their day as text like `"2026-12-21"`
  instead of a JavaScript `Date`, which avoids time-zone mix-ups. Text in this
  shape also sorts in date order, so `happensOn()` can compare days with a
  plain `<=`. `dateKey()` and `keyToDate()` convert between the two.
- **Building a month grid.** `renderMonth()` works out how many days the
  month has (`new Date(year, month + 1, 0)` is the last day of the month) and
  how many blank boxes go before the 1st, then CSS grid lays the days out in
  7 columns. `WEEK_STARTS_ON` at the top of `calendar.js` switches the week
  between Sunday and Monday.
- **The phone's own formats.** `toLocaleDateString()` and
  `toLocaleTimeString()` write dates and times the way the phone is set up
  (12 or 24 hour, day or month first), so there's no format code to keep.
- **Tick boxes with one name.** Every member box is called `members`, and
  `FormData.getAll("members")` gives back the ids of the ticked ones.
- **A sixth database version.** `DB_VERSION` went to 6 to add the `events`
  store. Everything saved before (members, Library, lists, closet, support plans) is kept.

### Repeating and cancelled events

**Repeats** in the event form can be every day, every week, every 2 weeks,
every month (same date) or every year, with an optional **Repeat until**
day. Weekly therapy is added once and shows up every week, marked with ↻.

To skip one session, tap that day's event and **Cancel this one**. It stays
on the calendar crossed out (an empty ring in the month view) so everyone
can see it's off, and **It's back on** undoes it. A one-off event has
**Mark cancelled** instead. **Edit all repeats** and **Delete all repeats**
change or remove the whole series.

New things this step teaches:

- **Working days out instead of saving them.** A repeating event is saved
  once. `startsOn()` checks whether a day fits the pattern: for "every week",
  the number of days since the first one divides by 7 with nothing left over
  (`days % 7 === 0`). Each time it lands on a day is an *occurrence*:
  `{ event, start }`.
- **Counting days safely.** `daysBetween()` uses `Date.UTC`, where every
  day is exactly 24 hours, so the day the clocks change doesn't throw it off.
- **Cancelling without deleting.** Cancelled days are a list of dates on
  the event (`cancelledDates`), so one session can be skipped and brought
  back without touching the others.
- **Old records keep working.** Events saved before repeats existed have no
  `repeat` field; the code treats a missing one as "doesn't repeat", so no
  database version change was needed.

## The Inventory

Home → Inventory. This is for the things we own: comfort items, SSD gear,
craft supplies, tech, books, spiritual things and anything else. The fields
match the Inventory database in the Notion hub.

- **Spaces.** The first row of buttons is *whose space*: **Everything**, the
  **Collective**, or a member. A member's space holds everything they own,
  including things they share with other members. The page opens in the
  space of whoever is picked in "Who's here?", and follows it if that changes.
- **Types.** The second row is the category, including **Nonhuman gear**
  (dog gear, tails, ears, collars), which used to be in the Closet.
  **Search** looks through names, places and notes.
- **Whose is it?** Tick **Collective** if it belongs to everyone, and/or tick
  as many members as share it. Leave them all empty if nobody's sure yet. A
  new item starts in the space and type you're looking at.
- **Where it lives** suggests the usual places (Bedroom, Closet, Desk,
  Backpack, Altar, Elsewhere), but you can type any place. A new place is
  suggested next time too.
- **− and +** on each item change how many there are without opening the
  form, handy for supplies that get used up.
- **Condition** only shows on the card when it's "Worn" or "Needs repair",
  so things that need fixing stand out.

Items are grouped by category and sorted A to Z. They're included in
backups automatically.

**Photos** (Inventory and Closet). Each card has a square at the left. Tap
the photo to see it big, then tap anywhere to close it. If there's no photo
yet, the square says **+ Add photo**: tapping it opens that item's form and
the phone's camera or photo library straight away. Photos are shrunk to
about 100 KB before they're saved, and they go into backups too.

New things this step teaches:

- **Another database upgrade.** `DB_VERSION` in `db.js` went to 7 and
  `onupgradeneeded` creates the `inventory` store. Everything saved before
  (members, Library, lists, closet, support plans, events) is kept.
- **Tick boxes that share a name.** Every member's tick box is called
  `owners`, and `FormData.getAll("owners")` gives back the list of ticked
  member ids in one go.
- **`<datalist>`.** A text box with suggestions: pick one or type your own.
  `fillLocationSuggestions()` in `inventory.js` builds the list.
- **Number boxes.** `<input type="number">` with `inputmode="numeric"` brings
  up the number keypad, and `parseInt` turns the typed text into a number.
- **Settings lists again.** `CATEGORIES`, `CONDITIONS` and `LOCATIONS` at the
  top of `inventory.js` drive the drop-downs and the groups. To add a
  category, add a line there.
- **Sharing code between pages.** `js/photos.js` holds the photo code
  (`HubPhotos.shrink`, `HubPhotos.view`, `HubPhotos.thumbnail`), and both
  `closet.html` and `inventory.html` load it before their own script. Fix
  something there and both pages get the fix.
- **`<dialog>` and `showModal()`.** The browser's own pop-up, used to show a
  photo big on a dark background.
- **Opening the photo picker from code.** `photoInput.click()` does what
  tapping the Photo box does. Phones only allow it straight after a real tap,
  which is why it's inside the "+ Add photo" button's click handler.
- **One function for many buttons.** `makeChip()` builds every tab button on
  the page; the two rows just give it different labels and click actions.

## "Add a member" tucked below the list

New members don't come along often, so the form now sits *below* the
members list, folded inside a `<details>` called "Add a member" (the same
pattern as "Add an item" on the other pages). It opens by itself when
there are no members yet and when you tap **Edit** on someone, and folds
away again after Save or Cancel. In `js/members.js` that's just
`memberPanel.open = true` or `false`.

## Member media (photos, videos, audio)

Every member's page has a **Media** tab. "Add photos, videos or audio" picks
files from the phone. Tap a preview to see it bigger, add a caption, or
delete it.

How it works (`js/media.js`, plus `js/gallery.js`):

- **Files are copied into the app.** IndexedDB can store real files, which
  the browser calls *Blobs*. They go in a new store called `media`, one
  record per file, with the `memberId` of the member it belongs to. Like
  everything else, they stay on this phone and are never uploaded.
- **Showing a Blob.** An `<img>` needs a web address, so
  `URL.createObjectURL(blob)` makes a temporary one that only works inside
  this app. Each one uses memory until it's freed with `revokeObjectURL`,
  so the page frees them every time it redraws.
- **The viewer is a `<dialog>`**, the browser's built-in pop-up box.
  `showModal()` opens it and dims the page behind it.
- **Backups include media.** A backup is a text file, so each Blob is
  written as a *data URL* (the file's bytes as text, starting
  `data:image/jpeg;base64,`) and turned back into a Blob when loaded.
  This works for any store, so other pages can save files too.
- **Asking to keep storage.** The first time media is added, the app calls
  `navigator.storage.persist()`, which asks the browser not to clear the
  app's data when the phone is low on space.

Things to know: big videos take up a lot of space on the phone and make
backup files big and slow, so the app asks before adding a video or audio
file over 20 MB. Deleting a member also deletes their media (it asks first).

## A page for each member

Tapping someone on the Members list opens their own page, in their own
colours and font, with three tabs:

- **About**: everything from the form, in cards. Triggers start folded.
- **Things**: *their* events, list items, clothes, moodboards, belongings and
  support plans. Collective things stay on the shared pages.
- **Media**: their photos, videos, audio and links.

"Switch to Ash" picks them in "Who's here?", so the whole app takes on their
look and the home page greets them. Under Edit, "Their page's style" has a
profile picture, banner, a few words, a font and their colours.

What this step teaches:

- **One page, many members.** There's one `member.html`, and the address says
  whose page to show: `member.html#their-id`. `member.js` reads the part after
  the `#` (`location.hash`), fetches that member and fills in the page.
- **Why `#` and not `?`** Browsers send everything before the `#` to the
  website, but never what comes after it. So the id stays on the phone.
- **Nothing is stored twice.** The Things tab looks through the other stores
  for records with this member's id. "See all" opens the full page with
  `#who=their-id`, and `HubTheme.linkedMember()` in `theme.js` tells that page
  who to start on.
- **Sharing code.** When two pages need the same function, it moves into its
  own file that both load: `member-info.js` and `event-dates.js`.
- **`{ ...old, name: "Ash" }`** copies everything from `old`, then changes only
  what's listed. Saving the form uses it so no detail gets lost.

## Switching profiles

The round picture at the top of every page is the profile switcher. Tap it,
tap a name, and the app becomes theirs, like switching accounts in a social
media app. It only changes what you're looking at. Nothing is ever deleted or
moved by switching.

- **Home has two tabs** when someone is picked. The one with their name holds
  only their own things. **Collective** is the same menu as always.
- On a member's page, switching goes to the new person's page.
- **How pages find out:** `switchTo()` in `theme.js` sends out our own event,
  `memberswitch`. Any page can listen for it with `addEventListener`, the same
  way it listens for taps. So `theme.js` doesn't need to know what each page does.

## The Media page

`media.html` shows everyone's media in one gallery, with buttons for
Collective and each member. It's the same `media` store as the members' own
pages, so a photo added in one place shows in both. Collective media is saved
with `memberId: "collective"`. The grid and viewer are in `js/gallery.js`,
written once and used by both pages.

## Saving space: smaller photos and links

A phone photo can be 2 to 5 MB, which adds up. Two things help:

1. **Photos are shrunk when you add them** to at most 1600 pixels on the
   longest side (`MEDIA_MAX_SIZE` in `js/media.js`). In our test a 2.5 MB photo
   became 0.3 MB. The original stays in the camera roll. Photos added before
   this change are left exactly as they were.
2. **"Add a link instead"** saves only a web address, with an optional tiny
   preview. Good for long videos and whole albums. It needs internet to open,
   it stops working if the online copy is deleted, and that site's sharing
   settings decide who else can see it. The app doesn't contact the site
   until you tap Open.

**Why can't it link to the camera roll?** Phones don't let websites do that.
When you pick a photo, the browser hands the app a copy, never the photo's
place in the Photos app.

## Chat and Notes

Two ways to talk to each other. **Chat** is for hanging out: quick, casual,
and it scrolls away. **Notes** are for things that shouldn't get lost: they
stay until the person says they've read them. Both are on Home, with a
badge like "3 new" for whoever is here.

**They're separate, not secret.** The app has no lock, so anyone using this
phone can open any chat or note. Smaller chats and personal notes are folded
away from people they aren't for, as a courtesy. Backup files include them too.

### Chat

- **Everyone** is the group chat. It's always there, and new members are in
  it automatically.
- **Start a chat with some of us** makes a smaller one for two or more
  members. Only they can write in it.
- **Who's writing** is whoever is picked in the profile switcher. It says
  "Writing as Ash" above the message box; tap that to switch. In the group
  chat you can also write with no one picked, and it's marked "Unsigned".
- **⋯** beside a message: react, reply, or delete (your own and unsigned ones).
- **📷** adds a photo, shrunk to 1000 pixels before it's saved.
- **"New since you were last here"** shows where you left off. Opening a chat
  marks it as read for the person who's picked, and nobody else.
- A half-written message is kept if someone switches or the app closes.

### Notes

- Tick **Everyone**, or one or more names. A note can have a photo.
- **I've read this** is a button on purpose. Just opening the page doesn't
  count, so a note isn't missed because of a quick switch. The note then
  shows "Read by Ash", so the writer knows it arrived.
- **Pin** keeps a note at the top even after it's read.
- Changing a note's words or photo makes it new again for everyone.

### New things this step teaches

- **"Sending" is just saving.** `chat.js` puts a message in the database with
  the writer's id and the time. "Receiving" is reading the database later.
- **Three stores at once.** `DB_VERSION` went to 10 and adds `chats`,
  `messages` and `notes`. Each message has a `chatId` saying which chat it's
  in, the same way list items have a `list`.
- **What counts as new?** Each chat keeps a `lastRead` time for every member.
  A message is new for Ash if someone else sent it after Ash's time. See
  `newMessages()` in `social.js`.
- **Two screens in one page.** `chat.html` is the list and
  `chat.html#chat=…` is one chat. The browser sends a `hashchange` event when
  that part changes, so the phone's back button works by itself.
- **`position: sticky`** in `social.css` keeps the message box at the bottom
  while the messages scroll.
- **A `Map`** is a lookup table. `people.get(id)` finds a member straight away
  instead of searching a list every time.
- **Drawing only some of it.** The chat shows the latest 60 messages, and
  "Show earlier messages" adds more, so a long chat stays quick.
- **Easy things to change:** `REACTIONS` at the top of `chat.js` is the list
  of emoji. Swap in your own.

## Try it yourself

Opening `index.html` by double-clicking usually works, but the reliable way
(and the way GitHub Pages serves it) is through a small local web server:

- With Python installed: open a terminal in the `system-hub` folder and run
  `python3 -m http.server`, then visit http://localhost:8000
- Or with VS Code: install the "Live Server" extension and click "Go Live".

## Things to know

- **Data lives in this browser only.** Clearing Safari's website data, or
  opening the app in a different browser, means a different (empty) database.
  Make a backup on the Backup page now and then, and keep the file
  somewhere off the phone.
- **Adding a new store later:** raise `DB_VERSION` in `db.js` by one and add
  another `createObjectStore` line in `onupgradeneeded`, like `lists` does.

## Coming next (not built yet)

- Calendar ideas for later: reminders, editing just one repeat
