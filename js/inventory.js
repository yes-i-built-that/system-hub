/*
  inventory.js — makes the Inventory page work.

  It follows the same pattern as members.js and library.js:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the item with HubDB.
    3. Re-draw the list from the database ("render").

  Each item is one record in the "inventory" store, like this:
    {
      id:        "3f2a…",
      name:      "Weighted blanket",
      category:  "comfort",            one of the ids in CATEGORIES below
      shared:    false,                true = belongs to everyone
      owners:    ["a member's id", …], who it belongs to (can be empty)
      location:  "Bedroom",            any text; LOCATIONS are just suggestions
      quantity:  1,
      condition: "great",              one of the ids in CONDITIONS below
      notes:     "From Grandma. Wash cold.",
      created:   1766340000000,        when it was added (a timestamp)
      updated:   1766340000000         when it was last saved
    }

  The fields copy the Inventory database in the Notion hub (Item, Category,
  Owner, Shared, Location, Quantity, Condition, Notes). Notion's Photo field
  is left out for now: photos are big, and the phone's storage is small.
*/

const STORE = "inventory";

// ---- Settings lists ----
// To add, rename or reorder a choice, change these lists. The drop-downs
// and the groups on the page are all built from them.
//   id:    a short name saved with each item (don't change it once items use it)
//   label: what people see

// The categories from the Notion hub. Items are grouped by these, in this order.
const CATEGORIES = [
  { id: "comfort", label: "Comfort / stim" },
  { id: "ssd", label: "SSD gear" },
  { id: "craft", label: "Craft supplies" },
  { id: "tech", label: "Tech" },
  { id: "books", label: "Books" },
  { id: "spiritual", label: "Spiritual" },
  { id: "other", label: "Other" },
];

const CONDITIONS = [
  { id: "great", label: "Great" },
  { id: "worn", label: "Worn" },
  { id: "repair", label: "Needs repair" },
];

// Usual places, offered as suggestions. You can still type any place.
const LOCATIONS = ["Bedroom", "Closet", "Desk", "Backpack", "Altar", "Elsewhere"];

// ---- 1. Find the elements on the page ----
const tabsBox = document.getElementById("owner-tabs");
const searchInput = document.getElementById("search-input");
const listBox = document.getElementById("inventory-list");
const emptyMessage = document.getElementById("empty-message");
const formBox = document.getElementById("form-box");
const form = document.getElementById("inventory-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const ownerBoxes = document.getElementById("owner-boxes");
const locationList = document.getElementById("location-suggestions");

// Things the page remembers while it's open.
let showing = "all"; // which "Whose" button is picked: "all", "shared", or a member's id
let members = [];    // everyone, so we can show owners' names

// ---- Small helpers ----

function makeOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

// Find the label for an id in one of the settings lists above.
// If the id isn't there (e.g. a list was changed), show the id itself.
function labelFor(list, id) {
  const entry = list.find(function (item) { return item.id === id; });
  return entry ? entry.label : id;
}

function memberName(id) {
  const member = members.find(function (m) { return m.id === id; });
  return member ? member.name : "";
}

// Members who are around now. Fused and dormant members are left out of
// the buttons and tick boxes, but their names still show on old items.
function activeMembers() {
  return members.filter(function (m) {
    return m.status !== "Fused" && m.status !== "Dormant";
  });
}

// Whoever is picked in "Who's here?" (saved by theme.js).
function whoIsHere() {
  try {
    const saved = JSON.parse(localStorage.getItem("system-hub-theme"));
    return saved ? saved.memberId : "";
  } catch (error) {
    return "";
  }
}

// ---- Building the buttons and the form's choices ----

// "Whose" buttons: Everything, Shared, then one per member.
function buildOwnerTabs() {
  tabsBox.innerHTML = "";
  const choices = [{ id: "all", label: "Everything" }, { id: "shared", label: "Shared" }];
  for (const member of activeMembers()) choices.push({ id: member.id, label: member.name });

  for (const choice of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = choice.label;
    // aria-pressed tells screen readers which button is "on". The CSS
    // also uses it to colour the picked button.
    button.setAttribute("aria-pressed", choice.id === showing);
    button.addEventListener("click", function () {
      showing = choice.id;
      buildOwnerTabs();
      // If the form is closed, a new item will start as this person's.
      // (If it's open, leave it alone so nothing typed gets changed.)
      if (!formBox.open) setNewItemOwners();
      renderInventory();
    });
    tabsBox.appendChild(button);
  }
}

function fillFormChoices() {
  const category = form.elements.category;
  category.innerHTML = "";
  for (const entry of CATEGORIES) category.appendChild(makeOption(entry.id, entry.label));

  const condition = form.elements.condition;
  condition.innerHTML = "";
  for (const entry of CONDITIONS) condition.appendChild(makeOption(entry.id, entry.label));
}

// A tick box for each member. "keepIds" are the owners to tick, and any
// fused or dormant owner in it gets a box too, so editing an old item
// doesn't quietly remove them.
function buildOwnerBoxes(keepIds) {
  ownerBoxes.innerHTML = "";
  const people = activeMembers();
  for (const id of keepIds) {
    const extra = members.find(function (m) { return m.id === id; });
    if (extra && !people.includes(extra)) people.push(extra);
  }
  for (const member of people) {
    const label = document.createElement("label");
    label.className = "check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "owners";       // every box shares this name...
    box.value = member.id;     // ...and carries its member's id
    box.checked = keepIds.includes(member.id);
    label.append(box, " " + member.name);
    ownerBoxes.appendChild(label);
  }
}

// Location suggestions: the usual places, plus any place already typed on
// an item, so a new place only has to be typed once.
function fillLocationSuggestions(items) {
  const places = LOCATIONS.slice(); // .slice() makes a copy we can add to
  for (const item of items) {
    if (item.location && !places.includes(item.location)) places.push(item.location);
  }
  locationList.innerHTML = "";
  for (const place of places) locationList.appendChild(makeOption(place, place));
}

// ---- 2. Draw the inventory ----

// Does this item belong under the picked "Whose" button?
function matchesOwner(item) {
  if (showing === "all") return true;
  if (showing === "shared") return item.shared;
  return item.owners.includes(showing);
}

// Does this item match what's typed in Search?
function matchesSearch(item, search) {
  if (search === "") return true;
  const text = [item.name, item.location, item.notes].join("\n").toLowerCase();
  return text.includes(search);
}

async function renderInventory() {
  const items = await HubDB.getAll(STORE);
  fillLocationSuggestions(items);
  const search = searchInput.value.trim().toLowerCase();

  listBox.innerHTML = "";
  let shown = 0;

  for (const category of CATEGORIES) {
    const inCategory = items.filter(function (item) {
      return item.category === category.id && matchesOwner(item) && matchesSearch(item, search);
    });
    if (inCategory.length === 0) continue;

    // A to Z by name inside each category.
    inCategory.sort(function (a, b) { return a.name.localeCompare(b.name); });

    const group = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = category.label + " (" + inCategory.length + ")";
    group.appendChild(heading);

    const list = document.createElement("ul");
    list.className = "inventory-list";
    for (const item of inCategory) list.appendChild(buildItem(item));
    group.appendChild(list);

    listBox.appendChild(group);
    shown += inCategory.length;
  }

  emptyMessage.hidden = shown > 0;
  if (search) {
    emptyMessage.textContent = "Nothing matches \"" + searchInput.value.trim() + "\".";
  } else if (showing === "all") {
    emptyMessage.textContent = "Nothing here yet. Add an item below.";
  } else {
    emptyMessage.textContent = "Nothing here yet.";
  }
}

// Who an item belongs to, in words: "Shared", "Ash & Rook", or "No owner yet".
function ownerText(item) {
  const names = item.owners.map(memberName).filter(Boolean); // Boolean drops empty names
  const parts = [];
  if (item.shared) parts.push("Shared");
  if (names.length > 0) parts.push(names.join(" & "));
  return parts.length > 0 ? parts.join(" · ") : "No owner yet";
}

// One item card: name, who/where, quantity buttons, then Edit and Delete.
function buildItem(item) {
  const li = document.createElement("li");
  li.className = "inventory-item";

  const top = document.createElement("div");
  top.className = "item-heading";
  const name = document.createElement("h3");
  name.className = "item-name";
  name.textContent = item.name; // textContent: typed text stays text
  top.appendChild(name);
  // Only show the condition when it's worth noticing.
  if (item.condition !== "great") {
    const tag = document.createElement("span");
    tag.className = "tag" + (item.condition === "repair" ? " repair-tag" : "");
    tag.textContent = labelFor(CONDITIONS, item.condition);
    top.appendChild(tag);
  }
  li.appendChild(top);

  const where = document.createElement("p");
  where.className = "muted item-meta";
  where.textContent = ownerText(item) + (item.location ? " · " + item.location : "");
  li.appendChild(where);

  if (item.notes) {
    const notes = document.createElement("p");
    notes.className = "pre-line item-notes";
    notes.textContent = item.notes;
    li.appendChild(notes);
  }

  const buttons = document.createElement("div");
  buttons.className = "button-row";

  // − 3 + : change how many without opening the form (handy for supplies).
  const counter = document.createElement("div");
  counter.className = "counter";
  const minus = document.createElement("button");
  minus.type = "button";
  minus.className = "secondary";
  minus.textContent = "−";
  minus.setAttribute("aria-label", "One fewer " + item.name);
  minus.disabled = item.quantity <= 0;
  minus.addEventListener("click", function () { changeQuantity(item, -1); });
  const count = document.createElement("span");
  count.className = "count";
  count.textContent = item.quantity;
  const plus = document.createElement("button");
  plus.type = "button";
  plus.className = "secondary";
  plus.textContent = "+";
  plus.setAttribute("aria-label", "One more " + item.name);
  plus.addEventListener("click", function () { changeQuantity(item, 1); });
  counter.append(minus, count, plus);

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "secondary";
  editButton.textContent = "Edit";
  editButton.addEventListener("click", function () { startEditing(item); });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "danger";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", function () { deleteItem(item); });

  buttons.append(counter, editButton, deleteButton);
  li.appendChild(buttons);
  return li;
}

async function changeQuantity(item, change) {
  item.quantity = Math.max(0, item.quantity + change); // never below 0
  item.updated = Date.now();
  await HubDB.put(STORE, item);
  renderInventory();
}

searchInput.addEventListener("input", renderInventory);

// ---- 3. Saving: add or edit ----
form.addEventListener("submit", async function (event) {
  event.preventDefault(); // don't reload the page

  const data = new FormData(form);
  const id = data.get("id");
  const old = id ? await HubDB.get(STORE, id) : null;
  const now = Date.now();
  // parseInt turns the typed text "3" into the number 3. If the box is
  // empty, that gives NaN ("not a number"), so we use 1 instead.
  const quantity = parseInt(data.get("quantity"), 10);

  await HubDB.put(STORE, {
    id: id || crypto.randomUUID(),
    name: data.get("name").trim(),
    category: data.get("category"),
    // A ticked checkbox sends "on"; an unticked one sends nothing (null).
    shared: data.get("shared") === "on",
    // getAll gives every ticked "owners" box, as a list of member ids.
    owners: data.getAll("owners"),
    location: data.get("location").trim(),
    quantity: Number.isNaN(quantity) ? 1 : Math.max(0, quantity),
    condition: data.get("condition"),
    notes: data.get("notes").trim(),
    created: old ? old.created : now,
    updated: now,
  });

  resetForm();
  renderInventory();
});

function startEditing(item) {
  form.elements.id.value = item.id;
  form.elements.name.value = item.name;
  form.elements.category.value = item.category;
  form.elements.shared.checked = item.shared;
  buildOwnerBoxes(item.owners);
  form.elements.location.value = item.location;
  form.elements.quantity.value = item.quantity;
  form.elements.condition.value = item.condition;
  form.elements.notes.value = item.notes;

  formTitle.textContent = "Edit \"" + item.name + "\"";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

// Who a new item belongs to at first: whoever is looked at in "Whose"
// (or Shared), or else whoever is picked in "Who's here?".
function setNewItemOwners() {
  form.elements.shared.checked = showing === "shared";
  if (showing === "shared") {
    buildOwnerBoxes([]);
  } else if (showing !== "all") {
    buildOwnerBoxes([showing]);
  } else {
    const here = whoIsHere();
    buildOwnerBoxes(here ? [here] : []);
  }
}

// Empty the form, ready for a new item.
function resetForm() {
  form.reset();
  form.elements.id.value = "";
  setNewItemOwners();
  formTitle.textContent = "Add an item";
  saveButton.textContent = "Add item";
  cancelButton.hidden = true;
  formBox.open = false;
}

cancelButton.addEventListener("click", resetForm);

// ---- 4. Deleting ----
async function deleteItem(item) {
  const sure = confirm("Delete \"" + item.name + "\"? This can't be undone.");
  if (!sure) return;
  await HubDB.remove(STORE, item.id);
  if (form.elements.id.value === item.id) resetForm();
  renderInventory();
}

// ---- Start ----
async function start() {
  members = await HubDB.getAll("members");
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });

  buildOwnerTabs();
  fillFormChoices();
  resetForm();
  renderInventory();
}

start();
