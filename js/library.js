/*
  library.js — makes the Library page work.

  It follows the same pattern as members.js:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the page with HubDB.
    3. Re-draw the list from the database ("render").

  Each Library page is one record in the "library" store, like this:
    {
      id:        "3f2a…"  (or "starter-…" for the pages the app came with)
      title:     "Front / fronting",
      section:   "glossary",          one of the ids in SECTIONS below
      text:      "The member who is…",
      writtenBy: "a member's id", or "" for no one
      starter:   true                 only until someone edits it
      created:   1766340000000        when it was added (a timestamp)
      updated:   1766340000000        when it was last saved
    }
*/

const STORE = "library";

// The Library's sections. To add, rename or reorder a section, change this
// list: the buttons at the top, the drop-down in the form and the groups
// on the page are all built from it.
//   id:    a short name saved with each page (don't change it once pages use it)
//   label: what people see
//   sort:  "title" sorts pages A to Z (good for a glossary);
//          "created" keeps them in the order they were added (good for guides)
const SECTIONS = [
  { id: "glossary", label: "Glossary", sort: "title" },
  { id: "welcome", label: "Welcome guide", sort: "created" },
  { id: "grounding", label: "Grounding & coping", sort: "created" },
  { id: "lore", label: "System lore", sort: "created" },
  { id: "resources", label: "Trusted resources", sort: "created" },
];

// localStorage key that remembers the starter pages were added once, so
// they aren't added again if someone deletes them on purpose.
const SEEDED_KEY = "system-hub-library-seeded";

// ---- 1. Find the elements on the page ----
const tabsBox = document.getElementById("section-tabs");
const searchInput = document.getElementById("search-input");
const listBox = document.getElementById("library-list");
const emptyMessage = document.getElementById("empty-message");
const formBox = document.getElementById("form-box");
const form = document.getElementById("library-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const restoreButton = document.getElementById("restore-starters");
const restoreMessage = document.getElementById("restore-message");

// Things the page remembers while it's open.
let currentSection = "all"; // which section button is picked
let members = [];           // everyone, for "Written by"

// ---- Section buttons and the form's drop-downs ----

function buildSectionTabs() {
  tabsBox.innerHTML = "";
  const choices = [{ id: "all", label: "All" }].concat(SECTIONS);
  for (const section of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = section.label;
    // aria-pressed tells screen readers which button is "on". The CSS
    // also uses it to colour the picked button.
    button.setAttribute("aria-pressed", section.id === currentSection);
    button.addEventListener("click", function () {
      currentSection = section.id;
      buildSectionTabs();
      renderLibrary();
    });
    tabsBox.appendChild(button);
  }
}

function makeOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function fillSectionSelect() {
  const select = form.elements.section;
  select.innerHTML = "";
  for (const section of SECTIONS) select.appendChild(makeOption(section.id, section.label));
}

// "Written by": no one, or any member (fused and dormant members included,
// since they may well have written something).
function fillWrittenBySelect() {
  const select = form.elements.writtenBy;
  const keep = select.value;
  select.innerHTML = "";
  select.appendChild(makeOption("", "No one / unsigned"));
  for (const member of members) select.appendChild(makeOption(member.id, member.name));
  select.value = keep;
}

// Whoever is picked in "Who's here?" (saved by theme.js), so new pages are
// signed by them unless someone changes it.
function whoIsHere() {
  try {
    const saved = JSON.parse(localStorage.getItem("system-hub-theme"));
    return saved ? saved.memberId : "";
  } catch (error) {
    return "";
  }
}

function memberName(id) {
  const member = members.find(function (m) { return m.id === id; });
  return member ? member.name : "";
}

// ---- Starter pages ----
// The starter pages themselves are in js/library-starters.js (STARTER_PAGES),
// kept apart so this file stays about how the page works.

// Add any starter page whose id isn't in the store yet. Pages that exist,
// edited or not, are never touched. Returns how many were added.
async function addMissingStarters() {
  const existing = await HubDB.getAll(STORE);
  const ids = existing.map(function (page) { return page.id; });
  const now = Date.now();
  let added = 0;
  // .entries() gives each page with its position (index). Adding the index
  // to the time keeps the starters in the order they're written in.
  for (const [index, starter] of STARTER_PAGES.entries()) {
    if (ids.includes(starter.id)) continue;
    await HubDB.put(STORE, {
      id: starter.id,
      title: starter.title,
      section: starter.section,
      text: starter.text,
      writtenBy: "",
      starter: true,
      created: now + index,
      updated: now + index,
    });
    added++;
  }
  return added;
}

// The very first time the Library opens, put the starter pages in.
async function seedOnce() {
  if (localStorage.getItem(SEEDED_KEY)) return;
  await addMissingStarters();
  localStorage.setItem(SEEDED_KEY, "yes");
}

restoreButton.addEventListener("click", async function () {
  const added = await addMissingStarters();
  restoreMessage.hidden = false;
  restoreMessage.textContent = added === 0
    ? "All the starter pages are already here."
    : "Added back " + added + " starter page" + (added === 1 ? "" : "s") + ".";
  renderLibrary();
});

// ---- 2. Draw the Library ----

async function renderLibrary() {
  const pages = await HubDB.getAll(STORE);
  const search = searchInput.value.trim().toLowerCase();

  listBox.innerHTML = "";
  let shown = 0;

  for (const section of SECTIONS) {
    if (currentSection !== "all" && currentSection !== section.id) continue;

    // Pages in this section that match the search (if there is one).
    const inSection = pages.filter(function (page) {
      if (page.section !== section.id) return false;
      if (search === "") return true;
      return (page.title + "\n" + page.text).toLowerCase().includes(search);
    });
    if (inSection.length === 0) continue;

    if (section.sort === "title") {
      inSection.sort(function (a, b) { return a.title.localeCompare(b.title); });
    } else {
      inSection.sort(function (a, b) { return a.created - b.created; });
    }

    const group = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = section.label;
    group.appendChild(heading);

    const list = document.createElement("ul");
    list.className = "library-list";
    for (const page of inSection) list.appendChild(buildPageItem(page, search !== ""));
    group.appendChild(list);

    listBox.appendChild(group);
    shown += inSection.length;
  }

  emptyMessage.hidden = shown > 0;
  emptyMessage.textContent = search
    ? "No pages match \"" + searchInput.value.trim() + "\"."
    : "Nothing here yet. Add a page below.";
}

// One page in the list: a <details>, so only the title shows until it's
// tapped. While searching, matching pages start open.
function buildPageItem(page, startOpen) {
  const li = document.createElement("li");

  const details = document.createElement("details");
  details.className = "library-page";
  details.open = startOpen;

  const summary = document.createElement("summary");
  summary.textContent = page.title; // textContent: typed text stays text
  details.appendChild(summary);

  // Little notes under the title: who wrote it, or that it's a starter.
  const by = memberName(page.writtenBy);
  const notes = [];
  if (by) notes.push("Written by " + by);
  if (page.starter) notes.push("Starter page, edit it to make it yours");
  if (notes.length > 0) {
    const meta = document.createElement("p");
    meta.className = "muted page-meta";
    meta.textContent = notes.join(" · ");
    details.appendChild(meta);
  }

  const body = document.createElement("div");
  body.className = "page-text pre-line";
  appendTextWithLinks(body, page.text);
  details.appendChild(body);

  const buttons = document.createElement("div");
  buttons.className = "button-row";

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "secondary";
  editButton.textContent = "Edit";
  editButton.addEventListener("click", function () { startEditing(page); });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "danger";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", function () { deletePage(page); });

  buttons.append(editButton, deleteButton);
  details.appendChild(buttons);

  li.appendChild(details);
  return li;
}

// Show text, turning anything that starts with http:// or https:// into a
// tappable link. We build the link with createElement and textContent
// instead of innerHTML, so typed text can never become HTML.
function appendTextWithLinks(box, text) {
  // split() with a "capturing group" ( ) keeps the links in the result:
  // "see https://a.com now" → ["see ", "https://a.com", " now"]
  // The pattern needs a dot in the address (so "https://" alone isn't a
  // link), and leaves a final . , or ) out of the link, since that's
  // usually the end of the sentence. (?: ) is a group that isn't kept.
  const parts = text.split(/(https?:\/\/[\w-]+(?:\.[\w-]+)+(?:[^\s]*[^\s.,)])?)/);
  for (const part of parts) {
    if (/^https?:\/\//.test(part)) {
      const link = document.createElement("a");
      link.href = part;
      link.textContent = part;
      link.target = "_blank";      // open in a new tab, so the app stays put
      link.rel = "noopener";       // a safety habit for links that open new tabs
      box.appendChild(link);
    } else {
      box.appendChild(document.createTextNode(part));
    }
  }
}

searchInput.addEventListener("input", renderLibrary);

// ---- 3. Saving: add or edit ----
form.addEventListener("submit", async function (event) {
  event.preventDefault(); // don't reload the page

  const data = new FormData(form);
  const id = data.get("id");
  // When editing, keep the original "created" time so the page stays in
  // the same place in its section.
  const old = id ? await HubDB.get(STORE, id) : null;
  const now = Date.now();

  await HubDB.put(STORE, {
    id: id || crypto.randomUUID(),
    title: data.get("title").trim(),
    section: data.get("section"),
    text: data.get("text").trim(),
    writtenBy: data.get("writtenBy"),
    starter: false, // once anyone saves it, it's theirs
    created: old ? old.created : now,
    updated: now,
  });

  resetForm();
  renderLibrary();
});

function startEditing(page) {
  form.elements.id.value = page.id;
  form.elements.title.value = page.title;
  form.elements.section.value = page.section;
  form.elements.text.value = page.text;
  // Starter pages have no author yet, so suggest whoever's here.
  form.elements.writtenBy.value = page.writtenBy || (page.starter ? whoIsHere() : "");

  formTitle.textContent = "Edit \"" + page.title + "\"";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

function resetForm() {
  form.reset();
  form.elements.id.value = "";
  // New pages go in the section being looked at, signed by whoever's here.
  if (currentSection !== "all") form.elements.section.value = currentSection;
  form.elements.writtenBy.value = whoIsHere();
  formTitle.textContent = "Add a page";
  saveButton.textContent = "Add page";
  cancelButton.hidden = true;
  formBox.open = false;
}

cancelButton.addEventListener("click", resetForm);

// Opening "Add a page" while a section is picked puts the new page there.
formBox.addEventListener("toggle", function () {
  if (formBox.open && !form.elements.id.value && currentSection !== "all") {
    form.elements.section.value = currentSection;
  }
});

// ---- 4. Deleting ----
async function deletePage(page) {
  const sure = confirm("Delete \"" + page.title + "\"? This can't be undone.");
  if (!sure) return;
  await HubDB.remove(STORE, page.id);
  if (form.elements.id.value === page.id) resetForm();
  renderLibrary();
}

// ---- Start ----
// async so we can wait for the members and the starter pages before drawing.
async function start() {
  members = await HubDB.getAll("members");
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });

  buildSectionTabs();
  fillSectionSelect();
  fillWrittenBySelect();
  resetForm();

  await seedOnce();
  renderLibrary();
}

start();
