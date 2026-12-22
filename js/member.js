/*
  member.js — makes one member's own page.

  There's only one member.html, however many members there are. The address
  says whose page it is: "member.html#3f2a…" means the member whose id is
  3f2a…. So this file:
    1. Reads the id from the address and gets that member from the database.
    2. Puts the page in THEIR colours and font.
    3. Fills in three tabs: About, Things and Media.

  "Things" doesn't store anything new. It looks through the Lists, Calendar,
  Closet and so on for whatever has this member's name on it.
*/

// location.hash is the part of the address from the # onwards.
const memberId = decodeURIComponent(location.hash.slice(1));

const profile = document.getElementById("profile");
const profileHead = document.getElementById("profile-head");
const aboutBox = document.getElementById("about");
const thingsBox = document.getElementById("things");

let member = null; // whose page this is, once loaded

// Get the member and draw everything.
async function renderPage() {
  const saved = await HubDB.get("members", memberId);
  profile.hidden = !saved;
  document.getElementById("not-found").hidden = Boolean(saved);
  if (!saved) return;

  member = memberWithDefaults(saved);
  document.title = member.name + " · The Void Hub";
  HubTheme.showOnPage(themeFromMember(member));

  renderHead();
  renderAbout();
  await renderThings();
  await renderMedia();
}

// ---- The top: banner, picture, name ----

function renderHead() {
  const banner = document.createElement("div");
  banner.className = "banner";
  if (member.banner) banner.style.backgroundImage = 'url("' + member.banner + '")';

  const name = document.createElement("h1");
  name.className = "profile-name";
  name.textContent = member.name; // textContent: typed text stays text

  profileHead.replaceChildren(banner, buildAvatar(member), name);

  // Pronouns and age on one line, e.g. "they/them · 24".
  const subtitle = [member.pronouns, member.age].filter(Boolean).join(" · ");
  if (subtitle) profileHead.appendChild(makeLine(subtitle, "muted"));
  if (member.motto) profileHead.appendChild(makeLine(member.motto, "motto"));

  const tags = document.createElement("div");
  tags.className = "tags";
  if (member.status !== "Active") tags.appendChild(makeTag(member.status, "status-tag"));
  for (const role of member.roles) tags.appendChild(makeTag(role));
  profileHead.appendChild(tags);

  const buttons = document.createElement("div");
  buttons.className = "button-row";

  // "Switch to…" does the same as picking them in "Who's here?". Fused and
  // dormant members aren't in that list, so they don't get the button.
  const canBeHere = member.status !== "Fused" && member.status !== "Dormant";
  const saved = loadSavedTheme();
  const isHere = Boolean(saved) && saved.memberId === member.id;
  if (canBeHere && !isHere) {
    buttons.appendChild(makeButton("Switch to " + member.name, "", async function () {
      saveTheme(themeFromMember(member));
      await HubTheme.refresh(); // redraws "Who's here?" with the new choice
      renderHead();
    }));
  }
  buttons.appendChild(makeButton("Edit", "secondary", function () {
    // The form lives on the Members page, so there's only one to look after.
    location.href = "members.html#edit=" + encodeURIComponent(member.id);
  }));
  buttons.appendChild(makeButton("Delete", "danger", deleteMember));
  profileHead.appendChild(buttons);
}

function makeButton(text, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  if (className) button.className = className;
  button.textContent = text;
  button.addEventListener("click", onClick);
  return button;
}

async function deleteMember() {
  // confirm() shows an OK/Cancel box. Deleting can't be undone, so we ask.
  const media = await HubMedia.forMember(member.id);
  const extra = media.length ? " Their " + media.length + " photo/media file(s) will be deleted too." : "";
  if (!confirm("Delete " + member.name + "? This can't be undone." + extra)) return;

  await HubDB.remove("members", member.id);
  for (const record of media) await HubDB.remove(MEDIA_STORE, record.id);
  location.replace("members.html");
}

// ---- The tabs ----
const tabButtons = document.querySelectorAll(".profile-tabs .chip");
for (const button of tabButtons) {
  button.addEventListener("click", function () {
    for (const other of tabButtons) {
      const picked = other === button;
      other.setAttribute("aria-pressed", picked);
      document.getElementById(other.dataset.tab).hidden = !picked;
    }
  });
}

// ---- About ----

function renderAbout() {
  aboutBox.replaceChildren();
  const filled = TEXT_FIELDS.filter(function (f) { return member[f.key]; });
  if (filled.length === 0) {
    aboutBox.appendChild(makeLine("Nothing written yet. Tap Edit to add likes, comforts, notes and more.", "muted card"));
    return;
  }

  // One card per group: Personality, Comfort and sensory, Triggers, Notes.
  // A Set keeps only one of each, in the order they first appear.
  for (const group of new Set(filled.map(function (f) { return f.group; }))) {
    // Triggers start folded, so nobody reads them without meaning to.
    const folded = group === "Triggers";
    const card = document.createElement(folded ? "details" : "div");
    card.className = "card about-card";
    const title = document.createElement(folded ? "summary" : "h2");
    title.textContent = group;
    card.appendChild(title);

    for (const field of filled) {
      if (field.group !== group) continue;
      // The Notes card has one field with the same name, so skip its label.
      if (field.label !== group) {
        const heading = document.createElement("h3");
        heading.textContent = field.label;
        card.appendChild(heading);
      }
      card.appendChild(makeLine(member[field.key], "pre-line"));
    }
    aboutBox.appendChild(card);
  }
}

// ---- Things ----

// How many of each thing to show here. "See all" opens the full page.
const THINGS_COUNT = 6;

async function renderThings() {
  // Is this member's id in a list of ids? (Old records may have no list.)
  function mine(ids) { return (ids || []).includes(member.id); }

  // Promise.all asks for everything at once and waits for the last answer.
  const [lists, events, closet, inventory, boards, plans] = await Promise.all(
    ["lists", "events", "closet", "inventory", "moodboards", "support"].map(function (store) {
      return HubDB.getAll(store);
    })
  );

  const todo = lists.filter(function (item) { return mine(item.members) && !item.done; });
  // Soonest due date first; no date goes last ("9999" is after any real year).
  todo.sort(function (a, b) { return (a.due || "9999").localeCompare(b.due || "9999"); });

  // Each event's next date, once each, so weekly therapy doesn't fill the
  // whole list. We look a few repeats ahead in case the next is cancelled.
  const coming = [];
  for (const event of events.filter(function (e) { return mine(e.members); })) {
    const next = upcomingOccurrences([event], 5)
      .find(function (occurrence) { return !isCancelled(occurrence); });
    if (next) coming.push(next);
  }
  coming.sort(function (a, b) { return a.start.localeCompare(b.start) || byTime(a, b); });

  // Shared clothes belong to everyone, so they're left to the Closet page.
  const clothes = closet.filter(function (item) { return mine(item.wornBy) && !item.shared; });
  const belongings = inventory.filter(function (item) { return mine(item.owners); });
  const theirBoards = boards.filter(function (board) { return mine(board.members); });
  const theirPlans = plans.filter(function (plan) { return mine(plan.members); });

  thingsBox.replaceChildren(
    buildThings("Coming up", "calendar.html", textList(coming.map(function (o) {
      return shortDate(o.start) + " · " + timeText(o.event) + " · " + o.event.title;
    }))),
    buildThings("To do and lists", "lists.html", textList(todo.map(function (item) {
      return item.text + (item.due ? " (due " + shortDate(item.due) + ")" : "");
    }))),
    buildThings("Closet", "closet.html", pictureGrid(clothes.map(function (item) {
      return { name: item.item, photo: item.photo };
    }))),
    buildThings("Moodboards", "moodboard.html", pictureGrid(theirBoards.map(function (board) {
      return { name: board.title, photo: board.images && board.images[0] ? board.images[0].src : "" };
    }))),
    buildThings("Inventory", "inventory.html", pictureGrid(belongings.map(function (item) {
      return { name: item.name, photo: item.photo };
    }))),
    buildThings("Support plans", "support.html", textList(theirPlans.map(function (plan) {
      return plan.title;
    })))
  );
}

// One card: a heading, a link to the full page, and what's inside (or
// "Nothing yet" when content is null).
function buildThings(title, page, content) {
  const card = document.createElement("div");
  card.className = "card";

  const top = document.createElement("div");
  top.className = "things-heading";
  const heading = document.createElement("h2");
  heading.textContent = title;
  const link = document.createElement("a");
  // "#who=" tells the other page to start on this member (see theme.js).
  link.href = page + "#who=" + encodeURIComponent(member.id);
  link.textContent = content ? "See all →" : "Add →";
  link.setAttribute("aria-label", link.textContent.replace(" →", "") + ": " + title);
  top.append(heading, link);

  card.append(top, content || makeLine("Nothing yet.", "muted"));
  return card;
}

// A plain list of lines, or null if there aren't any.
function textList(lines) {
  if (lines.length === 0) return null;
  const ul = document.createElement("ul");
  ul.className = "things-list";
  for (const line of lines.slice(0, THINGS_COUNT)) {
    const li = document.createElement("li");
    li.textContent = line;
    ul.appendChild(li);
  }
  return ul;
}

// Small pictures with names under them. Anything without a photo is just
// its name. The ones with photos go first.
function pictureGrid(items) {
  if (items.length === 0) return null;
  const sorted = items.slice().sort(function (a, b) {
    return Number(Boolean(b.photo)) - Number(Boolean(a.photo));
  });
  const grid = document.createElement("div");
  grid.className = "things-grid";
  for (const item of sorted.slice(0, THINGS_COUNT)) {
    const box = document.createElement("div");
    if (item.photo) {
      const img = document.createElement("img");
      img.src = item.photo;
      img.alt = "";
      box.appendChild(img);
    }
    box.append(item.name);
    grid.appendChild(box);
  }
  return grid;
}

// ---- Media: photos, videos, audio and links ----
const mediaGrid = document.getElementById("media-grid");
const mediaSize = document.getElementById("media-size");
const mediaInput = document.getElementById("media-input");
const linkForm = document.getElementById("link-form");

// Pictures shown on the page need a temporary web address made with
// URL.createObjectURL. Each one uses memory until it's "revoked", so we
// remember them all here and free them every time the grid is redrawn.
let mediaURLs = [];

async function renderMedia() {
  for (const url of mediaURLs) URL.revokeObjectURL(url);
  mediaURLs = [];

  const media = await HubMedia.forMember(member.id);
  mediaGrid.replaceChildren(...media.map(buildThumbnail));

  // Add up the size of everything, so it's easy to keep an eye on.
  let bytes = 0;
  for (const record of media) bytes += HubMedia.size(record);
  mediaSize.textContent = media.length === 0
    ? "Nothing here yet."
    : media.length + (media.length === 1 ? " item" : " items") + ", using " + HubMedia.sizeText(bytes) + " on this phone.";
}

// One small preview. Tapping it opens the viewer.
function buildThumbnail(record) {
  const kind = HubMedia.kind(record);
  const button = makeButton("", "media-thumb", function () { openViewer(record); });
  button.setAttribute("aria-label", "Open " + kind + (record.caption ? ": " + record.caption : ""));

  // What to draw: the photo or video itself, or a link's preview picture.
  const file = kind === "link" ? record.preview : record.blob;
  if (file && (kind === "image" || kind === "video" || kind === "link")) {
    const url = URL.createObjectURL(file);
    mediaURLs.push(url);
    const preview = document.createElement(kind === "video" ? "video" : "img");
    preview.src = url;
    if (kind === "video") {
      // For a video, load just enough to show its first frame.
      preview.muted = true;
      preview.preload = "metadata";
    } else {
      preview.alt = record.caption || "";
    }
    button.appendChild(preview);
    if (kind === "video") button.appendChild(makeBadge("▶", "media-badge"));
    if (kind === "link") button.appendChild(makeBadge("🔗", "link-badge"));
  } else {
    // Audio, other files and links with no preview get a symbol and a name.
    button.classList.add("media-thumb-file");
    button.appendChild(makeBadge({ audio: "♪", link: "🔗" }[kind] || "📄", "media-badge"));
    const name = document.createElement("span");
    name.className = "media-thumb-name";
    name.textContent = record.caption || record.name;
    button.appendChild(name);
  }
  return button;
}

function makeBadge(text, className) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

// ---- Adding files ----

// Photos get shrunk, but videos and audio can't be from here. Anything
// bigger than this gets an "are you sure?" first.
const BIG_FILE = 20 * 1024 * 1024; // 20 MB

document.getElementById("add-media").addEventListener("click", function () {
  mediaInput.click(); // opens the phone's file picker
});

mediaInput.addEventListener("change", async function () {
  const files = Array.from(mediaInput.files);
  mediaInput.value = ""; // so picking the same file again still works

  for (const file of files) {
    if (file.size > BIG_FILE && !file.type.startsWith("image/")) {
      const ok = confirm(file.name + " is " + HubMedia.sizeText(file.size) + ". Big files fill up the phone and make backups slow. Adding a link instead would take almost no space. Save the whole file anyway?");
      if (!ok) continue;
    }
    try {
      await HubMedia.add(file, member.id); // shrinks photos, see media.js
    } catch (error) {
      // Usually this means the phone is out of space.
      alert("Couldn't save " + file.name + ". (" + error.message + ")");
    }
  }
  renderMedia();
});

// ---- Adding a link ----
linkForm.addEventListener("submit", async function (event) {
  event.preventDefault(); // don't reload the page
  const url = linkForm.elements.url.value.trim();
  if (!HubMedia.isWebAddress(url)) {
    alert("That doesn't look like a web link. It should start with https://");
    return;
  }
  try {
    await HubMedia.addLink(url, linkForm.elements.caption.value.trim(),
      linkForm.elements.preview.files[0], member.id);
  } catch (error) {
    alert("Couldn't save the link. (" + error.message + ")");
    return;
  }
  linkForm.reset();
  document.getElementById("link-panel").open = false;
  renderMedia();
});

// ---- The viewer ----
const viewer = document.getElementById("media-viewer");
const viewBox = document.getElementById("media-view-box");
const viewInfo = document.getElementById("media-view-info");
const captionInput = document.getElementById("media-caption");
let viewing = null;     // the record shown in the viewer
let viewingURL = null;  // its temporary address, freed on close

function openViewer(record) {
  viewing = record;
  const kind = HubMedia.kind(record);
  const file = kind === "link" ? record.preview : record.blob;
  viewingURL = file ? URL.createObjectURL(file) : null;
  viewBox.replaceChildren();

  if (kind === "image" || (kind === "link" && file)) {
    const img = document.createElement("img");
    img.src = viewingURL;
    img.alt = record.caption || "";
    viewBox.appendChild(img);
  } else if (kind === "video" || kind === "audio") {
    const player = document.createElement(kind);
    player.controls = true;        // show play / pause / volume
    player.playsInline = true;     // on iPhone, play here, not full screen
    player.src = viewingURL;
    viewBox.appendChild(player);
  } else if (kind === "file") {
    const a = document.createElement("a");
    a.textContent = "Open " + record.name;
    a.download = record.name;
    a.href = viewingURL;
    viewBox.appendChild(a);
  }

  // The website is only contacted when this is tapped, never before.
  if (kind === "link" && HubMedia.isWebAddress(record.url)) {
    const a = document.createElement("a");
    a.className = "open-link";
    a.textContent = "Open " + record.url;
    a.href = record.url;
    a.target = "_blank";              // a new tab, so the app stays open
    a.rel = "noopener noreferrer";    // don't tell that site where we came from
    viewBox.appendChild(a);
  }

  viewInfo.textContent = record.name + " · " +
    (kind === "link" ? "link" : HubMedia.sizeText(HubMedia.size(record))) +
    " · added " + new Date(record.addedAt).toLocaleDateString();
  captionInput.value = record.caption;
  viewer.showModal();
}

// "close" fires however the viewer closes (button, or Escape on a
// keyboard), so the clean-up lives here.
viewer.addEventListener("close", function () {
  viewBox.replaceChildren(); // stops any video or audio that's playing
  if (viewingURL) URL.revokeObjectURL(viewingURL);
  viewingURL = null;
  viewing = null;
});

document.getElementById("media-close").addEventListener("click", function () { viewer.close(); });

document.getElementById("media-save").addEventListener("click", async function () {
  viewing.caption = captionInput.value.trim();
  await HubDB.put(MEDIA_STORE, viewing);
  viewer.close();
  renderMedia();
});

document.getElementById("media-delete").addEventListener("click", async function () {
  const sure = confirm("Delete this from the app? This can't be undone. (Anything in your camera roll or online stays there.)");
  if (!sure) return;
  await HubDB.remove(MEDIA_STORE, viewing.id);
  viewer.close();
  renderMedia();
});

// ---- Start ----
renderPage();

// Someone new was picked in "Who's here?": the "Switch to…" button may need
// to appear or go away. (theme.js adds that drop-down after this file runs,
// so we listen on the whole page.)
document.addEventListener("change", function (event) {
  if (event.target.closest("#theme-picker") && member) renderHead();
});

// The address changed to another member without leaving the page.
window.addEventListener("hashchange", function () { location.reload(); });

// Coming "back" to a remembered copy of this page: draw it afresh, in case
// something was added on another page.
window.addEventListener("pageshow", function (event) {
  if (event.persisted) renderPage();
});
