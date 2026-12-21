/*
  members.js — makes the Members page work.

  The pattern here is one we'll reuse for every feature:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the data with HubDB.
    3. Re-draw the list from the database ("render").
*/

const STORE = "members";

// The choices for Role. Edit this list to add, remove or rename roles;
// the checkboxes on the page are built from it.
const ROLES = [
  "Host",
  "Carer",
  "Protector",
  "Syskid",
  "Nonhuman",
  "Prosecutor",
  "Persecutor",
  "Trauma holder",
];

// The longer text fields, with the label to show for each one.
// Keeping them in a list means the form-filling and card-drawing code
// can loop over them instead of repeating itself five times.
const TEXT_FIELDS = [
  { key: "aesthetic", label: "Aesthetic" },
  { key: "comfortItems", label: "Comfort items" },
  { key: "sensoryLikes", label: "Sensory likes" },
  { key: "sensoryAvoids", label: "Sensory avoids" },
  { key: "notes", label: "Notes" },
];

// ---- 1. Find the elements on the page ----
// document.getElementById looks up an element by its id="..." in the HTML.
const form = document.getElementById("member-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const roleOptions = document.getElementById("role-options");
const list = document.getElementById("member-list");
const fusedSection = document.getElementById("fused-section");
const fusedList = document.getElementById("fused-list");
const emptyMessage = document.getElementById("empty-message");

// Build one checkbox per role. Each looks like:
//   <label class="chip"><input type="checkbox" name="roles" value="Host"> Host</label>
// They all share name="roles", so FormData can collect every ticked one.
for (const role of ROLES) {
  const label = document.createElement("label");
  label.className = "chip";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.name = "roles";
  box.value = role;
  label.appendChild(box);
  label.appendChild(document.createTextNode(" " + role));
  roleOptions.appendChild(label);
}

// ---- Old records ----
// IndexedDB doesn't have a fixed list of columns. Each record is just an
// object, so members saved before we added new fields simply don't have them.
// This function fills in anything missing, so the rest of the code can
// assume every field is there.
function withDefaults(member) {
  // The first version stored one "role" as text. Now it's a list called "roles".
  let roles = member.roles;
  if (!roles) roles = member.role ? [member.role] : [];

  return {
    id: member.id,
    name: member.name || "",
    pronouns: member.pronouns || "",
    status: member.status || "Active",
    roles: roles,
    color: member.color || "#7c6cf0",
    aesthetic: member.aesthetic || "",
    comfortItems: member.comfortItems || "",
    sensoryLikes: member.sensoryLikes || "",
    sensoryAvoids: member.sensoryAvoids || "",
    notes: member.notes || "",
  };
}

// ---- 2. Draw the lists of members ----
async function renderMembers() {
  // "await" pauses here until the database answers.
  const saved = await HubDB.getAll(STORE);
  const members = saved.map(withDefaults);

  // Sort alphabetically by name so the order is predictable.
  members.sort(function (a, b) {
    return a.name.localeCompare(b.name);
  });

  // Split into fused and everyone else.
  const fused = members.filter(function (m) { return m.status === "Fused"; });
  const others = members.filter(function (m) { return m.status !== "Fused"; });

  // Clear the old lists, then build them again.
  list.innerHTML = "";
  fusedList.innerHTML = "";
  emptyMessage.hidden = others.length > 0;
  fusedSection.hidden = fused.length === 0;

  for (const member of others) list.appendChild(buildMemberItem(member));
  for (const member of fused) fusedList.appendChild(buildMemberItem(member));
}

// Build the <li> for one member.
// We use textContent (not innerHTML) for anything a person typed.
// That way, if a name contains < or >, it shows as text instead of
// being treated as HTML. It's a good safety habit.
function buildMemberItem(member) {
  const li = document.createElement("li");
  li.className = "member";
  // A coloured stripe down the left edge in the member's colour.
  li.style.borderLeftColor = member.color;

  const swatch = document.createElement("div");
  swatch.className = "member-swatch";
  swatch.style.background = member.color;

  const info = document.createElement("div");
  info.className = "member-info";

  // Name, with the status badge beside it. Active is the usual case and
  // Fused members already have their own section, so those get no badge.
  const heading = document.createElement("div");
  heading.className = "member-heading";
  const name = document.createElement("h3");
  name.className = "member-name";
  name.textContent = member.name;
  heading.appendChild(name);
  if (member.status !== "Active" && member.status !== "Fused") {
    heading.appendChild(makeTag(member.status, "status-tag"));
  }
  info.appendChild(heading);

  if (member.pronouns) {
    info.appendChild(makeLine(member.pronouns, "muted"));
  }

  // Role tags.
  if (member.roles.length > 0) {
    const tags = document.createElement("div");
    tags.className = "tags";
    for (const role of member.roles) tags.appendChild(makeTag(role));
    info.appendChild(tags);
  }

  // The longer fields go inside a <details> so the card stays short
  // until someone taps "More".
  const filled = TEXT_FIELDS.filter(function (f) { return member[f.key]; });
  if (filled.length > 0) {
    const more = document.createElement("details");
    more.className = "member-more";
    const summary = document.createElement("summary");
    summary.textContent = "More";
    more.appendChild(summary);

    for (const field of filled) {
      const heading = document.createElement("h4");
      heading.textContent = field.label;
      more.appendChild(heading);
      more.appendChild(makeLine(member[field.key], "pre-line"));
    }
    info.appendChild(more);
  }

  const buttons = document.createElement("div");
  buttons.className = "button-row";

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "secondary";
  editButton.textContent = "Edit";
  editButton.addEventListener("click", function () {
    startEditing(member);
  });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "danger";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", function () {
    deleteMember(member);
  });

  buttons.appendChild(editButton);
  buttons.appendChild(deleteButton);
  info.appendChild(buttons);

  li.appendChild(swatch);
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

// ---- 3. Saving: add or edit ----
form.addEventListener("submit", async function (event) {
  // Normally a form reloads the page when submitted. We don't want that.
  event.preventDefault();

  // FormData reads every input in the form by its "name".
  const data = new FormData(form);

  const member = {
    // If the hidden id is empty, this is a new member, so make a new id.
    // crypto.randomUUID() makes a random unique id like "3f2a...".
    id: data.get("id") || crypto.randomUUID(),
    name: data.get("name").trim(),
    pronouns: data.get("pronouns").trim(),
    status: data.get("status"),
    // getAll (not get) because several checkboxes share the name "roles".
    roles: data.getAll("roles"),
    color: data.get("color"),
  };
  for (const field of TEXT_FIELDS) {
    member[field.key] = data.get(field.key).trim();
  }

  await HubDB.put(STORE, member);
  resetForm();
  renderMembers();
});

// Fill the form with a member's details so they can be changed.
function startEditing(member) {
  form.elements.id.value = member.id;
  form.elements.name.value = member.name;
  form.elements.pronouns.value = member.pronouns;
  form.elements.status.value = member.status;
  form.elements.color.value = member.color;
  for (const field of TEXT_FIELDS) {
    form.elements[field.key].value = member[field.key];
  }

  // Tick the boxes for this member's roles, untick the rest.
  for (const box of roleOptions.querySelectorAll("input")) {
    box.checked = member.roles.includes(box.value);
  }

  // A role from the old free-text field that isn't in ROLES has no checkbox,
  // so it would be lost on save. Add a checkbox for it so it's kept.
  for (const role of member.roles) {
    if (!ROLES.includes(role)) addExtraRole(role);
  }

  // Open the collapsible sections that have something in them.
  for (const section of form.querySelectorAll("details")) {
    const hasText = Array.from(section.querySelectorAll("textarea"))
      .some(function (t) { return t.value !== ""; });
    section.open = hasText;
  }

  formTitle.textContent = "Edit " + member.name;
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;

  // Scroll up to the form, since the list may be long.
  form.scrollIntoView({ behavior: "smooth" });
}

function addExtraRole(role) {
  const label = document.createElement("label");
  label.className = "chip extra-role";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.name = "roles";
  box.value = role;
  box.checked = true;
  label.appendChild(box);
  label.appendChild(document.createTextNode(" " + role));
  roleOptions.appendChild(label);
}

// Put the form back to "add" mode.
function resetForm() {
  form.reset(); // clears every input back to its starting value
  form.elements.id.value = "";
  for (const extra of roleOptions.querySelectorAll(".extra-role")) extra.remove();
  for (const section of form.querySelectorAll("details")) section.open = false;
  formTitle.textContent = "Add a member";
  saveButton.textContent = "Add member";
  cancelButton.hidden = true;
}

cancelButton.addEventListener("click", resetForm);

// ---- 4. Deleting ----
async function deleteMember(member) {
  // confirm() shows an OK/Cancel box. Deleting can't be undone, so we ask.
  const sure = confirm("Delete " + member.name + "? This can't be undone.");
  if (!sure) return;

  await HubDB.remove(STORE, member.id);

  // If we were editing this member, leave edit mode.
  if (form.elements.id.value === member.id) resetForm();
  renderMembers();
}

// ---- Start: draw the list when the page loads ----
renderMembers();
