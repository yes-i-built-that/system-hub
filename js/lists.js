/*
  lists.js — makes the Lists page work.

  It follows the same pattern as members.js and library.js:
    1. Find the HTML elements we need.
    2. When a form is submitted (or a box is ticked), save with HubDB.
    3. Re-draw the lists from the database ("render").

  The fields match the Lists database in the Notion hub. Every item, from
  every list, is one record in the "lists" store, like this:
    {
      id:         "3f2a…",
      text:       "Buy oat milk",      the item itself ("Item" in Notion)
      list:       "shopping",        one of the ids in LISTS below
      members:    ["a member's id"],  who it belongs to (can be empty)
      collective: false,             true = it's for everyone
      done:       false,             ticked off?
      doneAt:     null,              when it was ticked (a timestamp), or null
      due:        "2026-12-24",      a date, or "" for no date
      energy:     "low",             one of the ids in ENERGY below, or ""
      notes:      "the big carton",
      created:    1766340000000,     when it was added
      updated:    1766340000000,     when it was last changed
    }

  Why one store for all the lists, instead of one per list? Because then
  an item can move from "Wishlist" to "Shopping" just by changing one field,
  and adding a new kind of list never needs a database change.
*/

const STORE = "lists";

// The kinds of list, from the Notion hub. To add, rename or reorder a list,
// change this line-up: the buttons, the drop-down and the groups on the page
// are all built from it.
//   id:    a short name saved with each item (don't change it once items use it)
//   label: what people see
const LISTS = [
  { id: "todo", label: "To-do" },
  { id: "shopping", label: "Shopping" },
  { id: "wishlist", label: "Wishlist" },
  { id: "packing", label: "Packing" },
  { id: "chores", label: "Chores" },
];

// How much energy an item takes ("spoons"), also from the Notion hub.
const ENERGY = [
  { id: "low", label: "Low spoon" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High spoon" },
];

// ---- 1. Find the elements on the page ----
const quickForm = document.getElementById("quick-form");
const quickListName = document.getElementById("quick-list-name");
const quickFor = document.getElementById("quick-for");
const tabsBox = document.getElementById("list-tabs");
const whoseFilter = document.getElementById("whose-filter");
const energyFilter = document.getElementById("energy-filter");
const showDone = document.getElementById("show-done");
const listsBox = document.getElementById("lists-box");
const emptyMessage = document.getElementById("empty-message");
const formBox = document.getElementById("form-box");
const form = document.getElementById("item-form");
const formTitle = document.getElementById("form-title");
const memberBoxes = document.getElementById("member-checkboxes");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const deleteButton = document.getElementById("delete-button");
const clearDoneButton = document.getElementById("clear-done");

// Things the page remembers while it's open.
let currentList = "all"; // which list button is picked
let members = [];        // every member, for names and colours

// ---- Small helpers ----

function makeOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function findMember(id) {
  return members.find(function (m) { return m.id === id; });
}

function listLabel(id) {
  const list = LISTS.find(function (l) { return l.id === id; });
  return list ? list.label : id;
}

function energyLabel(id) {
  const energy = ENERGY.find(function (e) { return e.id === id; });
  return energy ? energy.label : "";
}

// Members who can be given items: everyone except fused members.
// (Dormant members are included; they might still have a wishlist.)
function activeMembers() {
  return members.filter(function (m) { return m.status !== "Fused"; });
}

// Whoever is picked in "Who's here?" (saved by theme.js), or "".
function whoIsHere() {
  try {
    const saved = JSON.parse(localStorage.getItem("system-hub-theme"));
    return saved ? saved.memberId : "";
  } catch (error) {
    return "";
  }
}

// Today's date as "YYYY-MM-DD" in the phone's own time zone, the same
// shape a date box gives us, so two dates can be compared as text.
function todayText() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return now.getFullYear() + "-" + month + "-" + day;
}

// "2026-12-24" → "Thu 24 Dec". We build the Date from its parts so it's
// midnight here, not midnight in London (which could show the wrong day).
function friendlyDate(text) {
  const parts = text.split("-").map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

// ---- Buttons and drop-downs ----

function buildListTabs() {
  tabsBox.innerHTML = "";
  const choices = [{ id: "all", label: "All" }].concat(LISTS);
  for (const list of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = list.label;
    // aria-pressed tells screen readers which button is "on". The CSS
    // also uses it to colour the picked button.
    button.setAttribute("aria-pressed", list.id === currentList);
    button.addEventListener("click", function () {
      currentList = list.id;
      buildListTabs();
      updateQuickAdd();
      renderLists();
    });
    tabsBox.appendChild(button);
  }
}

// "Whose items": everyone, just the collective, or one member's items
// (which also shows collective items, since those are theirs too).
function fillWhoseFilter() {
  const keep = whoseFilter.value;
  whoseFilter.innerHTML = "";
  whoseFilter.appendChild(makeOption("all", "Everyone's"));
  whoseFilter.appendChild(makeOption("collective", "Collective only"));
  for (const member of activeMembers()) {
    whoseFilter.appendChild(makeOption(member.id, member.name + " + collective"));
  }
  whoseFilter.value = keep || "all";
  if (whoseFilter.value === "") whoseFilter.value = "all"; // keep was removed
}

function fillEnergySelects() {
  energyFilter.innerHTML = "";
  energyFilter.appendChild(makeOption("", "Any"));
  const formSelect = form.elements.energy;
  formSelect.innerHTML = "";
  formSelect.appendChild(makeOption("", "Not set"));
  for (const energy of ENERGY) {
    energyFilter.appendChild(makeOption(energy.id, energy.label));
    formSelect.appendChild(makeOption(energy.id, energy.label));
  }
}

function fillListSelect() {
  const select = form.elements.list;
  select.innerHTML = "";
  for (const list of LISTS) select.appendChild(makeOption(list.id, list.label));
}

// One checkbox per member in the form. "keepIds" are members already on
// the item being edited, so a fused member's old item still shows them.
function buildMemberCheckboxes(keepIds) {
  memberBoxes.innerHTML = "";
  const shown = members.filter(function (m) {
    return m.status !== "Fused" || keepIds.includes(m.id);
  });
  for (const member of shown) {
    const label = document.createElement("label");
    label.className = "checkbox-line";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "members";   // every box has the same name…
    box.value = member.id;  // …and its own value, so FormData.getAll works
    box.checked = keepIds.includes(member.id);
    label.append(box, " " + member.name);
    memberBoxes.appendChild(label);
  }
}

// ---- Who a new item is for ----
// New items follow "Whose items": a member's view adds to that member,
// "Collective only" adds to the collective, and "Everyone's" adds to
// whoever's here (or the collective if no one is picked).
function defaultOwner() {
  const whose = whoseFilter.value;
  if (whose === "collective") return { members: [], collective: true };
  if (whose !== "all") return { members: [whose], collective: false };
  const here = whoIsHere();
  if (here && findMember(here)) return { members: [here], collective: false };
  return { members: [], collective: true };
}

// The list a new item goes into: the one being looked at, or To-do.
function defaultList() {
  return currentList === "all" ? LISTS[0].id : currentList;
}

// Update the little "Add to To-do / for Ash" text on the quick-add box.
function updateQuickAdd() {
  quickListName.textContent = listLabel(defaultList());
  quickFor.textContent = "For: " + ownerText(defaultOwner());
}

// "Ash, River" / "the collective" / "Ash and the collective" / "no one".
function ownerText(item) {
  const names = item.members
    .map(function (id) { const m = findMember(id); return m ? m.name : ""; })
    .filter(Boolean);
  if (item.collective) names.push("the collective");
  if (names.length === 0) return "no one";
  if (names.length === 1) return names[0];
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}

// ---- 2. Draw the lists ----

// Does this item pass the "Whose items" and "Energy" filters?
function matchesFilters(item) {
  const whose = whoseFilter.value;
  if (whose === "collective" && !item.collective) return false;
  if (whose !== "all" && whose !== "collective") {
    if (!item.collective && !item.members.includes(whose)) return false;
  }
  if (energyFilter.value && item.energy !== energyFilter.value) return false;
  return true;
}

// Order inside a list: things to do first, soonest due date first (no date
// goes last), then oldest first. Ticked-off items go at the bottom.
function compareItems(a, b) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (a.done) return (b.doneAt || 0) - (a.doneAt || 0); // newest ticked first
  if (a.due !== b.due) {
    if (!a.due) return 1;
    if (!b.due) return -1;
    return a.due < b.due ? -1 : 1;
  }
  return a.created - b.created;
}

// The items that "Delete ticked-off items" and the page both care about.
async function visibleItems(includeDone) {
  const all = await HubDB.getAll(STORE);
  return all.filter(function (item) {
    if (currentList !== "all" && item.list !== currentList) return false;
    if (item.done && !includeDone) return false;
    return matchesFilters(item);
  });
}

async function renderLists() {
  const items = await visibleItems(showDone.checked);
  listsBox.innerHTML = "";

  for (const list of LISTS) {
    const inList = items.filter(function (item) { return item.list === list.id; });
    // In "All", skip empty lists. When one list is picked, show it even
    // if it's empty, so the heading says where you are.
    if (inList.length === 0 && currentList === "all") continue;
    if (currentList !== "all" && currentList !== list.id) continue;
    inList.sort(compareItems);

    const group = document.createElement("section");
    const heading = document.createElement("h2");
    const left = inList.filter(function (item) { return !item.done; }).length;
    heading.textContent = list.label + " (" + left + " to go)";
    group.appendChild(heading);

    const ul = document.createElement("ul");
    ul.className = "item-list";
    for (const item of inList) ul.appendChild(buildItemRow(item));
    group.appendChild(ul);

    listsBox.appendChild(group);
  }

  // Only needed in "All": a single picked list always shows its heading.
  emptyMessage.hidden = items.length > 0 || currentList !== "all";
  emptyMessage.textContent = "Nothing to do here. Add something above.";
}

// One item: a big tick box, the text, and small details underneath.
function buildItemRow(item) {
  const li = document.createElement("li");
  li.className = "list-item" + (item.done ? " is-done" : "");

  // The <label> wraps the tick box and the words, so tapping anywhere
  // on the words ticks the box too (a bigger target for thumbs).
  const label = document.createElement("label");
  label.className = "item-main";

  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = item.done;
  box.addEventListener("change", function () { toggleDone(item, box.checked, li); });

  const words = document.createElement("span");
  words.className = "item-text";
  words.textContent = item.text; // textContent: typed text stays text

  label.append(box, words);
  li.appendChild(label);

  // Small details: who it's for, due date, energy.
  const tags = document.createElement("div");
  tags.className = "tags item-tags";

  for (const id of item.members) {
    const member = findMember(id);
    if (!member) continue; // member was deleted
    const tag = document.createElement("span");
    tag.className = "tag member-tag";
    tag.textContent = member.name;
    // The member's own colour as a stripe on the tag.
    if (member.color) tag.style.borderLeftColor = member.color;
    tags.appendChild(tag);
  }
  if (item.collective) tags.appendChild(makeTag("Collective"));
  if (item.due) {
    const overdue = !item.done && item.due < todayText();
    const isToday = item.due === todayText();
    let text = "Due " + friendlyDate(item.due);
    if (isToday) text = "Due today";
    if (overdue) text = "Overdue: " + friendlyDate(item.due);
    const dueTag = makeTag(text);
    if (overdue) dueTag.classList.add("overdue");
    tags.appendChild(dueTag);
  }
  if (item.energy) tags.appendChild(makeTag(energyLabel(item.energy)));
  if (tags.children.length > 0) li.appendChild(tags);

  if (item.notes) {
    const notes = document.createElement("p");
    notes.className = "muted pre-line item-notes";
    notes.textContent = item.notes;
    li.appendChild(notes);
  }

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "secondary item-edit";
  editButton.textContent = "Edit";
  editButton.setAttribute("aria-label", "Edit " + item.text);
  editButton.addEventListener("click", function () { startEditing(item); });
  li.appendChild(editButton);

  return li;
}

function makeTag(text) {
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = text;
  return tag;
}

// ---- 3. Ticking an item off (or back on) ----
async function toggleDone(item, done, li) {
  item.done = done;
  item.doneAt = done ? Date.now() : null;
  item.updated = Date.now();
  await HubDB.put(STORE, item);

  // Cross it out straight away, then redraw a moment later, so you can see
  // it was ticked before it moves to the bottom (or hides).
  li.classList.toggle("is-done", done);
  setTimeout(renderLists, 700);
}

// ---- 4. Adding: the quick box ----
quickForm.addEventListener("submit", async function (event) {
  event.preventDefault(); // don't reload the page
  const text = quickForm.elements.text.value.trim();
  if (text === "") return;

  const owner = defaultOwner();
  const now = Date.now();
  await HubDB.put(STORE, {
    id: crypto.randomUUID(),
    text: text,
    list: defaultList(),
    members: owner.members,
    collective: owner.collective,
    done: false,
    doneAt: null,
    due: "",
    energy: "",
    notes: "",
    created: now,
    updated: now,
  });

  quickForm.reset();
  quickForm.elements.text.focus(); // ready for the next item straight away
  renderLists();
});

// ---- 5. Adding with details, or editing ----
form.addEventListener("submit", async function (event) {
  event.preventDefault();

  const data = new FormData(form);
  const id = data.get("id");
  // When editing, keep what the form doesn't show (created, done…).
  const old = id ? await HubDB.get(STORE, id) : null;
  const now = Date.now();

  await HubDB.put(STORE, {
    id: id || crypto.randomUUID(),
    text: data.get("text").trim(),
    list: data.get("list"),
    // getAll gives every ticked box called "members", as a list of ids.
    members: data.getAll("members"),
    // An unticked checkbox isn't sent at all, so "is it there?" = ticked.
    collective: data.has("collective"),
    done: old ? old.done : false,
    doneAt: old ? old.doneAt : null,
    due: data.get("due"),
    energy: data.get("energy"),
    notes: data.get("notes").trim(),
    created: old ? old.created : now,
    updated: now,
  });

  resetForm();
  renderLists();
});

function startEditing(item) {
  form.elements.id.value = item.id;
  form.elements.text.value = item.text;
  form.elements.list.value = item.list;
  form.elements.collective.checked = item.collective;
  buildMemberCheckboxes(item.members);
  form.elements.due.value = item.due;
  form.elements.energy.value = item.energy;
  form.elements.notes.value = item.notes;

  formTitle.textContent = "Edit \"" + item.text + "\"";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  deleteButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

// Put the form back to "adding", with the same defaults as quick add.
function resetForm() {
  form.reset();
  form.elements.id.value = "";
  const owner = defaultOwner();
  form.elements.list.value = defaultList();
  form.elements.collective.checked = owner.collective;
  buildMemberCheckboxes(owner.members);
  formTitle.textContent = "Add an item with details";
  saveButton.textContent = "Add item";
  cancelButton.hidden = true;
  deleteButton.hidden = true;
  formBox.open = false;
}

cancelButton.addEventListener("click", resetForm);

// ---- 6. Deleting ----
// The "Delete item" button lives in the form and only shows while editing,
// so it's hard to hit by accident while ticking things off.
deleteButton.addEventListener("click", async function () {
  const id = form.elements.id.value;
  if (!id) return;
  const sure = confirm("Delete \"" + form.elements.text.value + "\"? This can't be undone.");
  if (!sure) return;
  await HubDB.remove(STORE, id);
  resetForm();
  renderLists();
});

clearDoneButton.addEventListener("click", async function () {
  const done = (await visibleItems(true)).filter(function (item) { return item.done; });
  if (done.length === 0) {
    alert("There are no ticked-off items here.");
    return;
  }
  const sure = confirm("Delete " + done.length + " ticked-off item" +
    (done.length === 1 ? "" : "s") + "? This can't be undone.");
  if (!sure) return;
  for (const item of done) await HubDB.remove(STORE, item.id);
  renderLists();
});

// ---- Filters ----
// Changing any filter redraws the page. Changing "Whose items" also
// changes who quick-add items are for.
whoseFilter.addEventListener("change", function () {
  updateQuickAdd();
  if (!form.elements.id.value) resetForm();
  renderLists();
});
energyFilter.addEventListener("change", renderLists);
showDone.addEventListener("change", renderLists);

// When someone new picks their name in "Who's here?" (built by theme.js),
// switch "Whose items" to them. We listen on the whole page because the
// picker is added after this file runs. Picking no one shows everyone's.
document.addEventListener("change", function (event) {
  if (!event.target.closest("#theme-picker")) return;
  const id = event.target.value;
  whoseFilter.value = id && findMember(id) ? id : "all";
  whoseFilter.dispatchEvent(new Event("change"));
});

// ---- Start ----
async function start() {
  members = await HubDB.getAll("members");
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });

  buildListTabs();
  fillListSelect();
  fillEnergySelects();
  fillWhoseFilter();

  // Start on whoever's here, if anyone.
  const here = whoIsHere();
  if (here && findMember(here)) whoseFilter.value = here;
  // (If they're fused, their option doesn't exist and value stays empty.)
  if (whoseFilter.value === "") whoseFilter.value = "all";

  updateQuickAdd();
  resetForm();
  renderLists();
}

start();
