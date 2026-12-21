/*
  closet.js — makes the Closet page work.

  Same pattern as members.js and library.js:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the item with HubDB.
    3. Re-draw the list from the database ("render").

  Each piece of clothing is one record in the "closet" store, like this:
    {
      id:          "3f2a…",
      item:        "Big grey hoodie",
      category:    "Top",                one of CATEGORIES below
      shared:      false,                true = anyone can wear it
      wornBy:      ["member id", …],     who it belongs to (if not shared)
      color:       "grey",
      aesthetics:  ["Cozy", "Alt"],
      sensorySafe: "Yes",                "Yes", "Sometimes", "No" or ""
      condition:   "Worn",               "Great", "Worn", "Needs repair" or ""
      location:    "top drawer",
      photo:       "data:image/jpeg;base64,…"  or "" for no photo
      notes:       "tag is scratchy",
      created:     1766340000000,        when it was added (a timestamp)
      updated:     1766340000000         when it was last saved
    }

  The fields match the Closet database in the Notion hub.
*/

const STORE = "closet";

// The categories, in the order they're shown. Edit this list to add or
// rename one; the buttons, the form's drop-down and the groups on the page
// are all built from it. (Items saved with a category that's later removed
// still show up, under "Other".)
const CATEGORIES = [
  "Top",
  "Bottom",
  "Outerwear",
  "Shoes",
  "Accessory",
  "Cosplay",
  // "Dog gear" used to be here. It moved to the Inventory page as
  // "Nonhuman gear". Old Dog gear items still show, under "Other".
];

// Built-in aesthetics. Custom ones that anyone adds are remembered too,
// the same way custom roles are on the Members page.
const AESTHETICS = ["Cozy", "Cottagecore", "Techwear", "Alt", "Kidcore"];

// A special value for the "Custom…" option in the aesthetic drop-down.
const CUSTOM = "__custom__";

// Photos are shrunk so the longest side is at most this many pixels.
// A phone photo is often 4000px wide and several megabytes; 800px is
// plenty to recognise a hoodie, and is only about 100 KB.
const PHOTO_MAX_SIZE = 800;

// ---- 1. Find the elements on the page ----
const whoseTabs = document.getElementById("whose-tabs");
const categoryTabs = document.getElementById("category-tabs");
const searchInput = document.getElementById("search-input");
const listBox = document.getElementById("closet-list");
const emptyMessage = document.getElementById("empty-message");
const formBox = document.getElementById("form-box");
const form = document.getElementById("closet-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const wornByBoxes = document.getElementById("worn-by-boxes");
const noMembersHint = document.getElementById("no-members-hint");
const aestheticSelect = document.getElementById("aesthetic-select");
const customAestheticRow = document.getElementById("custom-aesthetic-row");
const customAestheticInput = document.getElementById("custom-aesthetic-input");
const addCustomAestheticButton = document.getElementById("add-custom-aesthetic");
const chosenAestheticsBox = document.getElementById("chosen-aesthetics");
const photoInput = document.getElementById("photo-input");
const photoPreviewRow = document.getElementById("photo-preview-row");
const photoPreview = document.getElementById("photo-preview");
const removePhotoButton = document.getElementById("remove-photo");

// Things the page remembers while it's open.
let members = [];              // everyone, for "Worn by" and the filter buttons
let currentWhose = "all";      // "all", "shared", or a member's id
let currentCategory = "all";   // "all" or one of CATEGORIES
let chosenAesthetics = [];     // aesthetics picked in the form
let aestheticChoices = AESTHETICS;
let currentPhoto = "";         // the photo in the form (a data URL), or ""

// ---- Old or imported records ----
// Fill in anything missing, so the rest of the code can assume every
// field is there (see withDefaults in members.js for the same idea).
function withDefaults(item) {
  return {
    id: item.id,
    item: item.item || "",
    category: item.category || "",
    shared: Boolean(item.shared),
    wornBy: item.wornBy || [],
    color: item.color || "",
    aesthetics: item.aesthetics || [],
    sensorySafe: item.sensorySafe || "",
    condition: item.condition || "",
    location: item.location || "",
    photo: item.photo || "",
    notes: item.notes || "",
    created: item.created || 0,
    updated: item.updated || 0,
  };
}

// Look up a member by id. Returns undefined if they were deleted.
function findMember(id) {
  return members.find(function (m) { return m.id === id; });
}

// ---- The filter buttons ----

// A helper that makes one round "chip" button. When it's tapped, onPick runs.
function makeChip(text, pressed, onPick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chip";
  button.textContent = text;
  // aria-pressed tells screen readers which button is "on". The CSS uses
  // it to colour the picked button too.
  button.setAttribute("aria-pressed", pressed);
  button.addEventListener("click", onPick);
  return button;
}

// "Whose": All, Shared, then one button per member.
function buildWhoseTabs() {
  whoseTabs.innerHTML = "";
  const choices = [
    { id: "all", label: "Everyone's" },
    { id: "shared", label: "Shared" },
  ];
  for (const member of members) {
    // Fused and dormant members are left out to keep the row short.
    // Their clothes still show under "Everyone's".
    if (member.status === "Fused" || member.status === "Dormant") continue;
    choices.push({ id: member.id, label: member.name });
  }
  for (const choice of choices) {
    whoseTabs.appendChild(makeChip(choice.label, choice.id === currentWhose, function () {
      currentWhose = choice.id;
      buildWhoseTabs();
      renderCloset();
    }));
  }
}

// Categories: All, then one button per category.
function buildCategoryTabs() {
  categoryTabs.innerHTML = "";
  for (const category of ["all"].concat(CATEGORIES)) {
    const label = category === "all" ? "All types" : category;
    categoryTabs.appendChild(makeChip(label, category === currentCategory, function () {
      currentCategory = category;
      buildCategoryTabs();
      renderCloset();
    }));
  }
}

// ---- The form: category drop-down and "Worn by" tick boxes ----

function makeOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function buildCategorySelect() {
  const select = form.elements.category;
  select.innerHTML = "";
  for (const category of CATEGORIES) select.appendChild(makeOption(category, category));
}

// One tick box per member. "checkedIds" are the ones to tick.
function buildWornByBoxes(checkedIds) {
  wornByBoxes.innerHTML = "";
  noMembersHint.hidden = members.length > 0;
  for (const member of members) {
    const label = document.createElement("label");
    label.className = "check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "wornBy";      // every box has the same name...
    box.value = member.id;    // ...and its own value, the member's id
    box.checked = checkedIds.includes(member.id);
    // A small dot in the member's colour, so it's easy to spot yourself.
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = member.color || "#7c6cf0";
    const name = document.createElement("span");
    name.textContent = member.name;
    label.append(box, dot, name);
    wornByBoxes.appendChild(label);
  }
}

// When "Shared" is ticked, the member boxes don't matter, so hide them.
function updateWornByVisibility() {
  wornByBoxes.hidden = form.elements.shared.checked;
}
form.elements.shared.addEventListener("change", updateWornByVisibility);

// ---- The aesthetic picker (works like the role picker on Members) ----

// The drop-down offers the built-in aesthetics plus any custom one that
// a saved item already uses. That's how custom ones are "remembered".
function updateAestheticChoices(items) {
  const custom = [];
  for (const item of items) {
    for (const a of item.aesthetics) {
      if (!AESTHETICS.includes(a) && !custom.includes(a)) custom.push(a);
    }
  }
  custom.sort(function (a, b) { return a.localeCompare(b); });
  aestheticChoices = AESTHETICS.concat(custom);
  renderAestheticPicker();
}

function renderAestheticPicker() {
  aestheticSelect.innerHTML = "";
  aestheticSelect.appendChild(makeOption("", "Add an aesthetic…"));
  for (const a of aestheticChoices) {
    if (!chosenAesthetics.includes(a)) aestheticSelect.appendChild(makeOption(a, a));
  }
  aestheticSelect.appendChild(makeOption(CUSTOM, "Custom…"));

  chosenAestheticsBox.innerHTML = "";
  for (const a of chosenAesthetics) {
    const tag = makeTag(a);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "tag-remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove " + a);
    remove.addEventListener("click", function () {
      chosenAesthetics = chosenAesthetics.filter(function (x) { return x !== a; });
      renderAestheticPicker();
    });
    tag.appendChild(remove);
    chosenAestheticsBox.appendChild(tag);
  }
}

function addAesthetic(text) {
  text = text.trim();
  if (text === "" || chosenAesthetics.includes(text)) return;
  chosenAesthetics.push(text);
  renderAestheticPicker();
}

aestheticSelect.addEventListener("change", function () {
  if (aestheticSelect.value === CUSTOM) {
    customAestheticRow.hidden = false;
    customAestheticInput.focus();
    aestheticSelect.value = "";
  } else if (aestheticSelect.value !== "") {
    addAesthetic(aestheticSelect.value);
  }
});

function addCustomAesthetic() {
  addAesthetic(customAestheticInput.value);
  customAestheticInput.value = "";
  customAestheticRow.hidden = true;
}
addCustomAestheticButton.addEventListener("click", addCustomAesthetic);
// Enter in the custom box adds the aesthetic instead of submitting the form.
customAestheticInput.addEventListener("keydown", function (event) {
  if (event.key === "Enter") {
    event.preventDefault();
    addCustomAesthetic();
  }
});

// ---- Photos ----

// Shrink a photo the phone gave us and turn it into a "data URL": the
// whole picture written out as one long piece of text, starting
// "data:image/jpeg;base64,…". Text is easy to keep in IndexedDB, and it
// goes into backup files with no extra work.
function shrinkPhoto(file) {
  return new Promise(function (resolve, reject) {
    // An "object URL" is a temporary address for the file, so an <img>
    // can load it.
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      // Work out the new size, keeping the same shape.
      const scale = Math.min(1, PHOTO_MAX_SIZE / Math.max(img.width, img.height));
      const width = Math.round(img.width * scale);
      const height = Math.round(img.height * scale);
      // Draw the picture smaller on a hidden <canvas>, then save it as JPEG.
      // 0.8 is the quality (0 to 1): good-looking but much smaller.
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url); // free the temporary address
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be opened as a picture."));
    };
    img.src = url;
  });
}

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
    currentPhoto = await shrinkPhoto(file);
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

// ---- 2. Draw the list ----

// Does this item pass the "Whose" button that's picked?
// Picking a member shows their own clothes AND shared ones, because
// "what can I wear?" is usually the question.
function matchesWhose(item) {
  if (currentWhose === "all") return true;
  if (currentWhose === "shared") return item.shared;
  return item.shared || item.wornBy.includes(currentWhose);
}

// Does this item contain the search words? We join its text fields into
// one lowercase string and check the search text is somewhere in it.
function matchesSearch(item, words) {
  if (!words) return true;
  const names = item.wornBy.map(function (id) {
    const m = findMember(id);
    return m ? m.name : "";
  });
  const haystack = [
    item.item, item.category, item.color, item.location, item.notes,
    item.sensorySafe, item.condition,
  ].concat(item.aesthetics, names).join(" ").toLowerCase();
  return haystack.includes(words);
}

async function renderCloset() {
  const items = (await HubDB.getAll(STORE)).map(withDefaults);
  updateAestheticChoices(items);

  const words = searchInput.value.trim().toLowerCase();
  const shown = items.filter(function (item) {
    if (!matchesWhose(item)) return false;
    if (currentCategory !== "all" && item.category !== currentCategory) return false;
    return matchesSearch(item, words);
  });

  // A to Z by name inside each group.
  shown.sort(function (a, b) { return a.item.localeCompare(b.item); });

  listBox.innerHTML = "";
  emptyMessage.hidden = shown.length > 0;
  emptyMessage.textContent = items.length === 0
    ? "Nothing in the closet yet. Tap \"Add an item\" below."
    : "Nothing matches. Try another button or search.";

  // One group per category, in CATEGORIES order. Anything with a
  // category that isn't in the list goes under "Other" at the end.
  const groups = CATEGORIES.concat(["Other"]);
  for (const group of groups) {
    const inGroup = shown.filter(function (item) {
      if (group === "Other") return !CATEGORIES.includes(item.category);
      return item.category === group;
    });
    if (inGroup.length === 0) continue;

    const section = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = group + " (" + inGroup.length + ")";
    const ul = document.createElement("ul");
    ul.className = "closet-list";
    for (const item of inGroup) ul.appendChild(buildItemCard(item));
    section.append(heading, ul);
    listBox.appendChild(section);
  }
}

// Build the card for one item. textContent (never innerHTML) for anything
// a person typed, so it always shows as plain text.
function buildItemCard(item) {
  const li = document.createElement("li");
  li.className = "closet-item";

  if (item.photo) {
    const img = document.createElement("img");
    img.className = "closet-photo";
    img.src = item.photo;
    img.alt = "Photo of " + item.item;
    li.appendChild(img);
  }

  const info = document.createElement("div");
  info.className = "closet-info";

  const name = document.createElement("h3");
  name.className = "closet-name";
  name.textContent = item.item;
  info.appendChild(name);

  // Whose it is: "Shared", or each member's name with their colour dot.
  const whose = document.createElement("div");
  whose.className = "tags";
  if (item.shared) {
    whose.appendChild(makeTag("Shared", "shared-tag"));
  } else {
    for (const id of item.wornBy) {
      const member = findMember(id);
      if (!member) continue; // that member was deleted
      const tag = makeTag(member.name);
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = member.color || "#7c6cf0";
      tag.prepend(dot);
      whose.appendChild(tag);
    }
  }
  if (whose.children.length > 0) info.appendChild(whose);

  // Colour and where it's kept, on one line, e.g. "black · top drawer".
  const details = [item.color, item.location].filter(Boolean).join(" · ");
  if (details) info.appendChild(makeLine(details, "muted"));

  // Aesthetic, sensory and condition tags.
  const tags = document.createElement("div");
  tags.className = "tags";
  for (const a of item.aesthetics) tags.appendChild(makeTag(a));
  if (item.sensorySafe) {
    tags.appendChild(makeTag("Sensory-safe: " + item.sensorySafe,
      "sensory-" + item.sensorySafe.toLowerCase()));
  }
  // "Great" is the normal case, so only the other two get a tag.
  if (item.condition && item.condition !== "Great") {
    tags.appendChild(makeTag(item.condition, "status-tag"));
  }
  if (tags.children.length > 0) info.appendChild(tags);

  if (item.notes) info.appendChild(makeLine(item.notes, "pre-line"));

  const buttons = document.createElement("div");
  buttons.className = "button-row";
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
  buttons.append(editButton, deleteButton);
  info.appendChild(buttons);

  li.appendChild(info);
  return li;
}

function makeLine(text, className) {
  const p = document.createElement("p");
  p.textContent = text;
  if (className) p.className = className;
  return p;
}

function makeTag(text, extraClass) {
  const span = document.createElement("span");
  span.className = "tag" + (extraClass ? " " + extraClass : "");
  span.textContent = text;
  return span;
}

// Typing in the search box re-draws the list straight away.
searchInput.addEventListener("input", renderCloset);

// ---- 3. Saving: add or edit ----
form.addEventListener("submit", async function (event) {
  event.preventDefault(); // stop the page from reloading

  const data = new FormData(form);
  const id = data.get("id");
  // When editing, keep the original "created" time.
  const old = id ? await HubDB.get(STORE, id) : null;
  const now = Date.now();
  const shared = form.elements.shared.checked;

  const item = {
    id: id || crypto.randomUUID(),
    item: data.get("name").trim(),
    category: data.get("category"),
    shared: shared,
    // getAll gives every ticked box called "wornBy". If the item is shared,
    // we don't keep a list of members.
    wornBy: shared ? [] : data.getAll("wornBy"),
    color: data.get("color").trim(),
    aesthetics: chosenAesthetics,
    sensorySafe: data.get("sensorySafe"),
    condition: data.get("condition"),
    location: data.get("location").trim(),
    photo: currentPhoto,
    notes: data.get("notes").trim(),
    created: old && old.created ? old.created : now,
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
  renderCloset();
});

// Fill the form with an item so it can be changed.
function startEditing(item) {
  form.elements.id.value = item.id;
  // The box is called "name", not "item", because form.elements.item is
  // already a built-in function of every form (a classic gotcha!).
  form.elements.name.value = item.item;
  // If the item's category was removed from CATEGORIES, add it back to
  // the drop-down for now so editing doesn't silently change it.
  if (item.category && !CATEGORIES.includes(item.category)) {
    form.elements.category.appendChild(makeOption(item.category, item.category));
  }
  form.elements.category.value = item.category;
  form.elements.shared.checked = item.shared;
  buildWornByBoxes(item.wornBy);
  updateWornByVisibility();
  form.elements.color.value = item.color;
  form.elements.sensorySafe.value = item.sensorySafe;
  form.elements.condition.value = item.condition;
  form.elements.location.value = item.location;
  form.elements.notes.value = item.notes;
  chosenAesthetics = item.aesthetics.slice(); // a copy, until Save is pressed
  renderAestheticPicker();
  currentPhoto = item.photo;
  showPhotoPreview();

  formTitle.textContent = "Edit " + item.item;
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

// The member picked in "Who's here?" (theme.js saves it), or "".
// New items start as theirs, which saves a tap.
function whoIsHere() {
  const saved = loadSavedTheme();
  return saved && saved.memberId ? saved.memberId : "";
}

// Put the form back to "add" mode.
function resetForm() {
  form.reset();
  form.elements.id.value = "";
  buildCategorySelect();
  const here = whoIsHere();
  buildWornByBoxes(here ? [here] : []);
  updateWornByVisibility();
  chosenAesthetics = [];
  customAestheticInput.value = "";
  customAestheticRow.hidden = true;
  renderAestheticPicker();
  currentPhoto = "";
  showPhotoPreview();
  formTitle.textContent = "Add an item";
  saveButton.textContent = "Add item";
  cancelButton.hidden = true;
  formBox.open = false;
}

cancelButton.addEventListener("click", resetForm);

// ---- 4. Deleting ----
async function deleteItem(item) {
  const sure = confirm("Delete " + item.item + "? This can't be undone.");
  if (!sure) return;
  await HubDB.remove(STORE, item.id);
  if (form.elements.id.value === item.id) resetForm();
  renderCloset();
}

// ---- Start ----
async function start() {
  members = await HubDB.getAll("members");
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });
  buildWhoseTabs();
  buildCategoryTabs();
  resetForm();
  renderCloset();
}
start();
