/*
  members.js — makes the Members page work.

  The pattern here is one we'll reuse for every feature:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the data with HubDB.
    3. Re-draw the list from the database ("render").

  Tapping someone in the list opens their own page: member.html, made by
  member.js. That page's Edit button comes back here, to
  "members.html#edit=<their id>", so there's only one form to look after.
*/

const STORE = "members";

// The built-in choices for Role. Edit this list to add, remove or rename
// roles; the drop-down is built from it. Custom roles that anyone adds are
// remembered too (see roleChoices below), so they don't need to go here.
const ROLES = [
  "Host",
  "Co-host",
  "Carer",
  "Protector",
  "Introject",
  "Nonhuman alter",
  "Trauma holder",
  "Regressor",
  "Prosecutor",
  "Persecutor",
];

// A special value for the "Custom role…" option, so we can tell it apart
// from a real role.
const CUSTOM = "__custom__";

// ---- 1. Find the elements on the page ----
// document.getElementById looks up an element by its id="..." in the HTML.
const form = document.getElementById("member-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const roleSelect = document.getElementById("role-select");
const customRoleRow = document.getElementById("custom-role-row");
const customRoleInput = document.getElementById("custom-role-input");
const addCustomRoleButton = document.getElementById("add-custom-role");
const chosenRolesBox = document.getElementById("chosen-roles");
const list = document.getElementById("member-list");
const fusedSection = document.getElementById("fused-section");
const fusedList = document.getElementById("fused-list");
const emptyMessage = document.getElementById("empty-message");
// The folding "Add a member" panel that holds the form.
const memberPanel = document.getElementById("member-panel");

// ---- The role picker ----
// "Variables" that remember things while the page is open:
let chosenRoles = [];        // roles picked for the member in the form
let roleChoices = ROLES;     // everything the drop-down offers

// Work out the drop-down's choices: the built-in ROLES, plus any custom
// role that any saved member has. That's how custom roles are "remembered":
// once a member has one, it shows up in the list for everyone.
function updateRoleChoices(members) {
  const custom = [];
  for (const member of members) {
    for (const role of member.roles) {
      if (!ROLES.includes(role) && !custom.includes(role)) custom.push(role);
    }
  }
  custom.sort(function (a, b) { return a.localeCompare(b); });
  roleChoices = ROLES.concat(custom);
  renderRolePicker();
}

// Redraw the drop-down and the chosen-role tags.
function renderRolePicker() {
  roleSelect.innerHTML = "";
  roleSelect.appendChild(makeOption("", "Add a role…"));
  for (const role of roleChoices) {
    // Roles already chosen are left out, so you can't add one twice.
    if (!chosenRoles.includes(role)) roleSelect.appendChild(makeOption(role, role));
  }
  roleSelect.appendChild(makeOption(CUSTOM, "Custom role…"));

  chosenRolesBox.innerHTML = "";
  for (const role of chosenRoles) {
    const tag = makeTag(role);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "tag-remove";
    remove.textContent = "×";
    // Screen readers read this label instead of just "×".
    remove.setAttribute("aria-label", "Remove " + role);
    remove.addEventListener("click", function () {
      chosenRoles = chosenRoles.filter(function (r) { return r !== role; });
      renderRolePicker();
    });
    tag.appendChild(remove);
    chosenRolesBox.appendChild(tag);
  }
}

function makeOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

// Add a role to the member in the form (ignoring blanks and repeats).
function addRole(role) {
  role = role.trim();
  if (role === "" || chosenRoles.includes(role)) return;
  chosenRoles.push(role);
  renderRolePicker();
}

// "change" fires when someone picks something in the drop-down.
roleSelect.addEventListener("change", function () {
  if (roleSelect.value === CUSTOM) {
    customRoleRow.hidden = false;
    customRoleInput.focus();
    roleSelect.value = "";
  } else if (roleSelect.value !== "") {
    addRole(roleSelect.value);
  }
});

function addCustomRole() {
  addRole(customRoleInput.value);
  customRoleInput.value = "";
  customRoleRow.hidden = true;
}

addCustomRoleButton.addEventListener("click", addCustomRole);

// Pressing Enter in the custom role box would normally submit the whole
// form. Here we make it add the role instead.
customRoleInput.addEventListener("keydown", function (event) {
  if (event.key === "Enter") {
    event.preventDefault();
    addCustomRole();
  }
});

// ---- 2. Draw the lists of members ----

async function renderMembers() {
  // "await" pauses here until the database answers.
  const saved = await HubDB.getAll(STORE);
  const members = saved.map(memberWithDefaults); // in member-info.js
  updateRoleChoices(members);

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
  // Nobody here yet? Open the "Add a member" panel so it's easy to find.
  if (members.length === 0) memberPanel.open = true;
  fusedSection.hidden = fused.length === 0;

  for (const member of others) {
    list.appendChild(buildMemberItem(member));
  }
  for (const member of fused) {
    fusedList.appendChild(buildMemberItem(member));
  }
}

// Build the <li> for one member: a short row that links to their page.
// We use textContent (not innerHTML) for anything a person typed.
// That way, if a name contains < or >, it shows as text instead of
// being treated as HTML. It's a good safety habit.
function buildMemberItem(member) {
  const li = document.createElement("li");
  const row = document.createElement("a");
  row.className = "member";
  row.href = memberPageLink(member.id);
  // A coloured stripe down the left edge in the member's colour.
  row.style.borderLeftColor = member.color;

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

  // One quiet line underneath, e.g. "they/them · Host, Protector".
  const subtitle = [member.pronouns, member.roles.join(", ")].filter(Boolean).join(" · ");
  if (subtitle) info.appendChild(makeLine(subtitle, "muted"));

  const arrow = document.createElement("span");
  arrow.className = "member-arrow";
  arrow.textContent = "›";
  arrow.setAttribute("aria-hidden", "true"); // decoration: screen readers skip it

  row.append(buildAvatar(member), info, arrow);
  li.appendChild(row);
  return li;
}

// ---- Profile picture and banner ----
// Both work the same way, so one function sets up either of them. It gives
// back an object with set(photo) and get(), so the form can use it.
function setUpPicturePicker(name, maxSize) {
  const input = document.getElementById(name + "-input");
  const row = document.getElementById(name + "-row");
  let photo = ""; // the picture as a data URL, or "" for none

  function set(newPhoto) {
    photo = newPhoto;
    row.hidden = photo === "";
    if (photo) row.querySelector("img").src = photo;
  }

  input.addEventListener("change", async function () {
    const file = input.files[0];
    if (!file) return;
    try {
      set(await HubPhotos.shrink(file, maxSize)); // in js/photos.js
    } catch (error) {
      alert(error.message);
    }
    input.value = ""; // so picking the same photo again still works
  });
  row.querySelector("button").addEventListener("click", function () { set(""); });

  return { set: set, get: function () { return photo; } };
}

const avatarPicker = setUpPicturePicker("avatar", 400);
const bannerPicker = setUpPicturePicker("banner", 1000);

// The Font drop-down, from the FONTS list in theme.js.
for (const font of FONTS) form.elements.font.appendChild(makeOption(font.id, font.label));

// ---- Theme background ----
// The "Background colour" picker only matters when "My own colour" is
// chosen, so we hide it the rest of the time.
const backgroundRow = document.getElementById("theme-background-row");
function updateBackgroundRow() {
  backgroundRow.hidden = form.elements.themeMode.value !== "custom";
}
form.elements.themeMode.addEventListener("change", updateBackgroundRow);

// ---- 3. Saving: add or edit ----
form.addEventListener("submit", async function (event) {
  // Normally a form reloads the page when submitted. We don't want that.
  event.preventDefault();

  // FormData reads every input in the form by its "name".
  const data = new FormData(form);

  // When editing, start from what's already saved, so anything this form
  // doesn't know about is kept.
  const old = data.get("id") ? await HubDB.get(STORE, data.get("id")) : null;

  const member = {
    ...old, // "..." copies in every field of old (or nothing, if it's null)
    // If the hidden id is empty, this is a new member, so make a new id.
    // crypto.randomUUID() makes a random unique id like "3f2a...".
    id: data.get("id") || crypto.randomUUID(),
    name: data.get("name").trim(),
    pronouns: data.get("pronouns").trim(),
    age: data.get("age").trim(),
    status: data.get("status"),
    // The role picker isn't a normal input, so we use our own list.
    roles: chosenRoles,
    color: data.get("color"),
    themeMode: data.get("themeMode"),
    themeBackground: data.get("themeBackground"),
    font: data.get("font"),
    motto: data.get("motto").trim(),
    avatar: avatarPicker.get(),
    banner: bannerPicker.get(),
  };
  for (const field of TEXT_FIELDS) {
    member[field.key] = data.get(field.key).trim();
  }

  try {
    await HubDB.put(STORE, member);
  } catch (error) {
    // Most likely the phone is out of space.
    alert("Couldn't save: " + error.message);
    return;
  }
  // Go to their page to see how it looks. "replace" (instead of a normal
  // link) means the back button won't land on the finished form again.
  location.replace(memberPageLink(member.id));
});

// Fill the form with a member's details so they can be changed.
function startEditing(member) {
  form.elements.id.value = member.id;
  form.elements.name.value = member.name;
  form.elements.pronouns.value = member.pronouns;
  form.elements.age.value = member.age;
  form.elements.status.value = member.status;
  form.elements.color.value = member.color;
  form.elements.themeMode.value = member.themeMode;
  form.elements.themeBackground.value = member.themeBackground;
  updateBackgroundRow();
  form.elements.font.value = member.font;
  form.elements.motto.value = member.motto;
  avatarPicker.set(member.avatar);
  bannerPicker.set(member.banner);
  for (const field of TEXT_FIELDS) {
    form.elements[field.key].value = member[field.key];
  }

  // Copy the roles (slice makes a copy, so changing the form doesn't
  // change the member until Save is pressed).
  chosenRoles = member.roles.slice();
  renderRolePicker();

  // Open the collapsible sections that have something in them.
  for (const section of form.querySelectorAll("details")) {
    const hasText = Array.from(section.querySelectorAll("textarea"))
      .some(function (t) { return t.value !== ""; });
    section.open = hasText;
  }
  // Page style is always shown when editing, so it's easy to find.
  document.getElementById("style-section").open = true;

  formTitle.textContent = "Edit " + member.name;
  saveButton.textContent = "Save changes";

  // Unfold the panel, and hide the list so only the form is on screen.
  memberPanel.open = true;
  document.getElementById("everyone-section").hidden = true;
  fusedSection.hidden = true;
}

// Put the form back to "add" mode.
function resetForm() {
  form.reset(); // clears every input back to its starting value
  form.elements.id.value = "";
  chosenRoles = [];
  customRoleInput.value = "";
  customRoleRow.hidden = true;
  renderRolePicker();
  updateBackgroundRow();
  avatarPicker.set("");
  bannerPicker.set("");
  for (const section of form.querySelectorAll("details")) section.open = false;
  formTitle.textContent = "Add a member";
  saveButton.textContent = "Add member";
  // Fold the panel away again.
  memberPanel.open = false;
}

cancelButton.addEventListener("click", function () {
  const id = form.elements.id.value;
  if (id) location.replace(memberPageLink(id)); // was editing: back to their page
  else resetForm();
});

// ---- Start ----
async function start() {
  renderRolePicker();
  await renderMembers();

  // Did we arrive from a member's Edit button ("#edit=<their id>")?
  if (!location.hash.startsWith("#edit=")) return;
  const id = decodeURIComponent(location.hash.slice("#edit=".length));
  const saved = await HubDB.get(STORE, id);
  if (saved) startEditing(memberWithDefaults(saved));
}
start();

// Going "back" can show a remembered copy of the page instead of loading it
// again. event.persisted says that happened, so draw the list afresh.
window.addEventListener("pageshow", function (event) {
  if (event.persisted && !form.elements.id.value) renderMembers();
});
