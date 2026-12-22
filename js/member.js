/*
  member.js — makes one member's own page.

  There's only one member.html, however many members there are. The address
  says whose page it is: "member.html#3f2a…" means the member whose id is
  3f2a…. So this file:
    1. Reads the id from the address and gets that member from the database.
    2. Puts the page in THEIR colours and font.
    3. Fills in three tabs: About, Things and Media.

  Things is built by things.js and Media by gallery.js, because Home and the
  Media page use them too.
*/

// location.hash is the part of the address from the # onwards.
const memberId = decodeURIComponent(location.hash.slice(1));

const profile = document.getElementById("profile");
const profileHead = document.getElementById("profile-head");
const aboutBox = document.getElementById("about");
const thingsBox = document.getElementById("things");

// The Media tab. gallery.js builds it, because the Media page uses it too.
const gallery = buildGallery(document.getElementById("media"));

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
  await gallery.show([member.id], member.id);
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
    buttons.appendChild(makeButton("Switch to " + member.name, "", function () {
      HubTheme.switchTo(member); // the "memberswitch" listener below redraws
    }));
  }
  buttons.appendChild(makeButton("Edit", "secondary", function () {
    // The form lives on the Members page, so there's only one to look after.
    location.href = "members.html#edit=" + encodeURIComponent(member.id);
  }));
  buttons.appendChild(makeButton("Delete", "danger", deleteMember));
  profileHead.appendChild(buttons);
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
// The cards are built in things.js, because Home shows them too.
async function renderThings() {
  thingsBox.replaceChildren(...await buildThingsCards(member));
}

// ---- Start ----
renderPage();

// Someone switched profile. Go to the new person's own page, the way a
// social media app shows your own profile after you switch accounts.
document.addEventListener("memberswitch", function (event) {
  if (event.detail && event.detail !== memberId) {
    location.hash = encodeURIComponent(event.detail); // "hashchange" below reloads
  } else if (member) {
    renderHead(); // same person, or no one: just update the buttons
  }
});

// The address changed to another member without leaving the page.
window.addEventListener("hashchange", function () { location.reload(); });

// Coming "back" to a remembered copy of this page: draw it afresh, in case
// something was added on another page.
window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    HubTheme.refresh();
    renderPage();
  }
});
