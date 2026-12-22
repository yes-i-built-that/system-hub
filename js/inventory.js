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
      shared:    false,                true = the collective's (belongs to everyone)
      owners:    ["a member's id", …], who it belongs to (can be empty)
      location:  "Bedroom",            any text; LOCATIONS are just suggestions
      quantity:  1,
      condition: "great",              one of the ids in CONDITIONS below
      notes:     "From Grandma. Wash cold.",
      photo:     "data:image/jpeg;base64,…"  or "" for no photo
      created:   1766340000000,        when it was added (a timestamp)
      updated:   1766340000000         when it was last saved
    }

  The fields copy the Inventory database in the Notion hub (Item, Category,
  Owner, Shared, Location, Quantity, Condition, Notes, Photo). Photos are
  shrunk first by js/photos.js, so they don't fill up the phone.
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
  { id: "nonhuman", label: "Nonhuman gear" }, // dog gear, tails, ears, collars…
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
const categoryTabs = document.getElementById("category-tabs");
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
const photoInput = document.getElementById("photo-input");
const photoPreviewRow = document.getElementById("photo-preview-row");
const photoPreview = document.getElementById("photo-preview");
const removePhotoButton = document.getElementById("remove-photo");

// Things the page remembers while it's open.
let showing = "all";         // whose space: "all", "shared" (the collective), or a member's id
let showingCategory = "all"; // what type: "all" or a category id
let members = [];    // everyone, so we can show owners' names
let currentPhoto = ""; // the photo in the form (a data URL), or ""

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
    // The exception: we came here from that member's own page.
    if (m.id === HubTheme.linkedMember()) return true;
    return m.status !== "Fused" && m.status !== "Dormant";
  });
}

// Whoever is picked in "Who's here?" (saved by theme.js).
function whoIsHere() {
  return HubTheme.memberHere(); // in js/theme.js
}

// ---- Building the buttons and the form's choices ----

// One rounded button ("chip"). "picked" colours it as the chosen one.
function makeChip(label, picked, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chip";
  button.textContent = label;
  // aria-pressed tells screen readers which button is "on". The CSS
  // also uses it to colour the picked button.
  button.setAttribute("aria-pressed", picked);
  button.addEventListener("click", onClick);
  return button;
}

// Whose space: Everything, Collective, then one per member.
function buildOwnerTabs() {
  tabsBox.innerHTML = "";
  const choices = [{ id: "all", label: "Everything" }, { id: "shared", label: "Collective" }];
  for (const member of activeMembers()) choices.push({ id: member.id, label: member.name });

  for (const choice of choices) {
    tabsBox.appendChild(makeChip(choice.label, choice.id === showing, function () {
      showSpace(choice.id);
    }));
  }
}

// Switch to someone's space (or "all", or "shared" for the collective).
function showSpace(id) {
  showing = id;
  buildOwnerTabs();
  // If the form is closed, a new item will start as this space's.
  // (If it's open, leave it alone so nothing typed gets changed.)
  if (!formBox.open) setNewItemOwners();
  renderInventory();
}

// What type: All types, then one per category.
function buildCategoryTabs() {
  categoryTabs.innerHTML = "";
  const choices = [{ id: "all", label: "All types" }].concat(CATEGORIES);
  for (const choice of choices) {
    categoryTabs.appendChild(makeChip(choice.label, choice.id === showingCategory, function () {
      showingCategory = choice.id;
      buildCategoryTabs();
      // A new item goes in the type being looked at.
      if (!formBox.open && choice.id !== "all") form.elements.category.value = choice.id;
      renderInventory();
    }));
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
  // A member's space holds everything they own, including things they
  // share with other members. (The collective's things are in its own space.)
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
    if (showingCategory !== "all" && showingCategory !== category.id) continue;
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
  } else if (showing === "all" && showingCategory === "all") {
    emptyMessage.textContent = "Nothing here yet. Add an item below.";
  } else {
    emptyMessage.textContent = "Nothing in " + spaceName() + " yet. Add an item below.";
  }
}

// "Ash's space", "the collective's space" or "here", for messages.
function spaceName() {
  if (showing === "shared") return "the collective's space";
  if (showing === "all") return "here";
  return memberName(showing) + "'s space";
}

// Who an item belongs to, in words: "Collective", "Ash & Rook", or "No owner yet".
function ownerText(item) {
  const names = item.owners.map(memberName).filter(Boolean); // Boolean drops empty names
  const parts = [];
  if (item.shared) parts.push("Collective");
  if (names.length > 0) parts.push(names.join(" & "));
  return parts.length > 0 ? parts.join(" · ") : "No owner yet";
}

// One item card: name, who/where, quantity buttons, then Edit and Delete.
function buildItem(item) {
  const li = document.createElement("li");
  li.className = "inventory-item";

  // The photo (tap to see it big), or an "Add photo" box that opens the
  // form and the phone's camera / photo picker straight away.
  li.appendChild(HubPhotos.thumbnail(item.photo, item.name, function () {
    startEditing(item);
    photoInput.click(); // opens the picker, as if "Photo" had been tapped
  }));

  // Everything else goes in a box to the right of the photo.
  const info = document.createElement("div");
  info.className = "item-info";
  li.appendChild(info);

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
  info.appendChild(top);

  const where = document.createElement("p");
  where.className = "muted item-meta";
  where.textContent = ownerText(item) + (item.location ? " · " + item.location : "");
  info.appendChild(where);

  if (item.notes) {
    const notes = document.createElement("p");
    notes.className = "pre-line item-notes";
    notes.textContent = item.notes;
    info.appendChild(notes);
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

  // The counter gets its own line, so everything fits next to the photo.
  buttons.append(editButton, deleteButton);
  info.append(counter, buttons);
  return li;
}

async function changeQuantity(item, change) {
  item.quantity = Math.max(0, item.quantity + change); // never below 0
  item.updated = Date.now();
  await HubDB.put(STORE, item);
  renderInventory();
}

searchInput.addEventListener("input", renderInventory);

// ---- Photo in the form ----

function showPhotoPreview() {
  photoPreviewRow.hidden = currentPhoto === "";
  if (currentPhoto) photoPreview.src = currentPhoto;
  else photoPreview.removeAttribute("src");
}

// "change" fires when a photo is picked or taken.
photoInput.addEventListener("change", async function () {
  const file = photoInput.files[0];
  if (!file) return;
  try {
    currentPhoto = await HubPhotos.shrink(file); // in js/photos.js
    showPhotoPreview();
  } catch (error) {
    alert(error.message);
  }
  photoInput.value = ""; // so picking the same photo again still works
});

removePhotoButton.addEventListener("click", function () {
  currentPhoto = "";
  showPhotoPreview();
});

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

  const item = {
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
    photo: currentPhoto,
    created: old ? old.created : now,
    updated: now,
  };

  try {
    await HubDB.put(STORE, item);
  } catch (error) {
    // Most likely the phone is out of space (photos are the big part).
    alert("Couldn't save this item: " + error.message);
    return;
  }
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
  currentPhoto = item.photo || ""; // items saved before photos existed have none
  showPhotoPreview();

  formTitle.textContent = "Edit \"" + item.name + "\"";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

// Who a new item belongs to at first: whoever is looked at in "Whose"
// (or the collective), or else whoever is picked in "Who's here?".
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
  currentPhoto = "";
  showPhotoPreview();
  // A new item goes in the type being looked at, if one is picked.
  if (showingCategory !== "all") form.elements.category.value = showingCategory;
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

  // Start in the space of whoever is picked in "Who's here?".
  const here = whoIsHere();
  if (activeMembers().some(function (m) { return m.id === here; })) showing = here;

  buildOwnerTabs();
  buildCategoryTabs();
  fillFormChoices();
  resetForm();
  renderInventory();
}

// When someone picks a name in "Who's here?", switch to their space.
// That drop-down is built by theme.js after the page loads, so we listen
// on the whole page and check where the change came from. (Events "bubble
// up" from the element that changed to everything around it.)
document.addEventListener("change", function (event) {
  if (!event.target.closest("#theme-picker")) return;
  const id = event.target.value;
  showSpace(activeMembers().some(function (m) { return m.id === id; }) ? id : "all");
});

start();
