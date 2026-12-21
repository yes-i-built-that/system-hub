/*
  members.js — makes the Members page work.

  The pattern here is one we'll reuse for every feature:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the data with HubDB.
    3. Re-draw the list from the database ("render").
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

// The longer text fields, with the label to show for each one.
// Keeping them in a list means the form-filling and card-drawing code
// can loop over them instead of repeating itself five times.
// They're shown under "More" on each card in this order.
const TEXT_FIELDS = [
  { key: "traits", label: "Traits" },
  { key: "communicationStyle", label: "Communication style" },
  { key: "likes", label: "Likes" },
  { key: "dislikes", label: "Dislikes" },
  { key: "aesthetic", label: "Aesthetic" },
  { key: "comfortItems", label: "Comfort items" },
  { key: "sensoryLikes", label: "Sensory likes" },
  { key: "sensoryAvoids", label: "Sensory avoids" },
  { key: "positiveTriggers", label: "Positive triggers" },
  { key: "negativeTriggers", label: "Negative triggers" },
  { key: "notes", label: "Notes" },
];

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

// ---- Old records ----
// IndexedDB doesn't have a fixed list of columns. Each record is just an
// object, so members saved before we added new fields simply don't have them.
// This function fills in anything missing, so the rest of the code can
// assume every field is there.
function withDefaults(member) {
  // The first version stored one "role" as text. Now it's a list called "roles".
  let roles = member.roles;
  if (!roles) roles = member.role ? [member.role] : [];

  const full = {
    id: member.id,
    name: member.name || "",
    pronouns: member.pronouns || "",
    age: member.age || "",
    status: member.status || "Active",
    roles: roles,
    color: member.color || "#7c6cf0",
    // Theme background: "auto", "light", "dark" or "custom" (their own colour).
    themeMode: member.themeMode || "auto",
    themeBackground: member.themeBackground || "#2a2433",
  };
  // Every text field: use the saved text, or "" if it doesn't exist yet.
  for (const field of TEXT_FIELDS) {
    full[field.key] = member[field.key] || "";
  }
  return full;
}

// ---- 2. Draw the lists of members ----

// Photos shown on the page need a temporary web address made with
// URL.createObjectURL. Each one uses memory until it's "revoked", so we
// remember them all here and free them every time the list is redrawn.
let mediaURLs = [];

async function renderMembers() {
  // "await" pauses here until the database answers.
  const saved = await HubDB.getAll(STORE);

  // Get all media once and sort it into a list per member:
  //   { "member-id-1": [record, record], "member-id-2": [record] }
  for (const url of mediaURLs) URL.revokeObjectURL(url);
  mediaURLs = [];
  const mediaByMember = {};
  const allMedia = await HubDB.getAll(MEDIA_STORE);
  allMedia.sort(function (a, b) { return a.addedAt.localeCompare(b.addedAt); });
  for (const record of allMedia) {
    if (!mediaByMember[record.memberId]) mediaByMember[record.memberId] = [];
    mediaByMember[record.memberId].push(record);
  }
  const members = saved.map(withDefaults);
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
    list.appendChild(buildMemberItem(member, mediaByMember[member.id] || []));
  }
  for (const member of fused) {
    fusedList.appendChild(buildMemberItem(member, mediaByMember[member.id] || []));
  }
}

// Build the <li> for one member.
// We use textContent (not innerHTML) for anything a person typed.
// That way, if a name contains < or >, it shows as text instead of
// being treated as HTML. It's a good safety habit.
function buildMemberItem(member, media) {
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

  // Pronouns and age on one line, e.g. "they/them · 24".
  const subtitle = [member.pronouns, member.age].filter(Boolean).join(" · ");
  if (subtitle) {
    info.appendChild(makeLine(subtitle, "muted"));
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

  info.appendChild(buildMediaSection(member, media));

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

// ---- Media: photos, videos and audio ----

// The "Media" part of a member's card: a grid of small previews and an
// "Add" button. It's a <details>, so it stays folded until tapped.
function buildMediaSection(member, media) {
  const section = document.createElement("details");
  section.className = "member-more member-media";
  // Stay open after adding or deleting, so the person sees the change.
  section.open = openMediaFor === member.id;

  const summary = document.createElement("summary");
  summary.textContent = media.length ? "Media (" + media.length + ")" : "Media";
  section.appendChild(summary);

  if (media.length) {
    const grid = document.createElement("div");
    grid.className = "media-grid";
    for (const record of media) grid.appendChild(buildThumbnail(record, member));
    section.appendChild(grid);
  }

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "secondary";
  addButton.textContent = "Add photos, videos or audio";
  addButton.addEventListener("click", function () {
    // Remember who we're adding for, then open the phone's file picker.
    // What happens next is in the "change" listener below.
    addingMediaFor = member;
    mediaInput.click();
  });
  section.appendChild(addButton);
  return section;
}

// One small preview. Tapping it opens the viewer.
function buildThumbnail(record, member) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "media-thumb";
  const kind = HubMedia.kind(record);
  button.setAttribute("aria-label", "Open " + kind + (record.caption ? ": " + record.caption : ""));

  if (kind === "image" || kind === "video") {
    const url = URL.createObjectURL(record.blob);
    mediaURLs.push(url);
    const preview = document.createElement(kind === "image" ? "img" : "video");
    preview.src = url;
    if (kind === "image") preview.alt = record.caption || "";
    // For a video, load just enough to show its first frame.
    if (kind === "video") { preview.muted = true; preview.preload = "metadata"; }
    button.appendChild(preview);
    if (kind === "video") button.appendChild(makeBadge("▶"));
  } else {
    // Audio and other files get a symbol and the file's name.
    button.classList.add("media-thumb-file");
    button.appendChild(makeBadge(kind === "audio" ? "♪" : "📄"));
    const name = document.createElement("span");
    name.className = "media-thumb-name";
    name.textContent = record.caption || record.name;
    button.appendChild(name);
  }

  button.addEventListener("click", function () { openViewer(record, member); });
  return button;
}

function makeBadge(text) {
  const span = document.createElement("span");
  span.className = "media-badge";
  span.textContent = text;
  return span;
}

// ---- Adding media ----
const mediaInput = document.getElementById("media-input");
let addingMediaFor = null;  // the member whose "Add" button was tapped
let openMediaFor = null;    // the member whose Media section stays open

// Anything bigger than this gets a "are you sure?" first. Big videos fill
// up the phone's storage and make backup files slow to save.
const BIG_FILE = 50 * 1024 * 1024; // 50 MB

mediaInput.addEventListener("change", async function () {
  const files = Array.from(mediaInput.files);
  const member = addingMediaFor;
  mediaInput.value = ""; // so picking the same file again still works
  if (!member || files.length === 0) return;

  for (const file of files) {
    if (file.size > BIG_FILE) {
      const ok = confirm(file.name + " is " + HubMedia.sizeText(file.size) + ". Big files fill up the phone and make backups slow. Add it anyway?");
      if (!ok) continue;
    }
    try {
      await HubMedia.add(file, member.id);
    } catch (error) {
      // Usually this means the phone is out of space.
      alert("Couldn't save " + file.name + ". (" + error.message + ")");
    }
  }
  openMediaFor = member.id;
  renderMembers();
});

// ---- The viewer ----
const viewer = document.getElementById("media-viewer");
const viewBox = document.getElementById("media-view-box");
const viewInfo = document.getElementById("media-view-info");
const captionInput = document.getElementById("media-caption");
let viewing = null;     // the record shown in the viewer
let viewingURL = null;  // its temporary address, freed on close

function openViewer(record, member) {
  viewing = record;
  viewingURL = URL.createObjectURL(record.blob);
  viewBox.innerHTML = "";

  const kind = HubMedia.kind(record);
  let element;
  if (kind === "image") {
    element = document.createElement("img");
    element.alt = record.caption || "";
  } else if (kind === "video" || kind === "audio") {
    element = document.createElement(kind);
    element.controls = true;        // show play / pause / volume
    element.playsInline = true;     // on iPhone, play here, not full screen
  } else {
    element = document.createElement("a");
    element.textContent = "Open " + record.name;
    element.download = record.name;
    element.href = viewingURL;
  }
  if (kind !== "file") element.src = viewingURL;
  viewBox.appendChild(element);

  viewInfo.textContent = member.name + " · " + record.name + " · " +
    HubMedia.sizeText(record.blob.size) + " · added " +
    new Date(record.addedAt).toLocaleDateString();
  captionInput.value = record.caption;
  viewer.showModal();
}

function closeViewer() {
  viewer.close();
}

// "close" fires however the viewer closes (button, or Escape on a
// keyboard), so the clean-up lives here.
viewer.addEventListener("close", function () {
  viewBox.innerHTML = ""; // stops any video or audio that's playing
  if (viewingURL) URL.revokeObjectURL(viewingURL);
  viewingURL = null;
  viewing = null;
});

document.getElementById("media-close").addEventListener("click", closeViewer);

document.getElementById("media-save").addEventListener("click", async function () {
  viewing.caption = captionInput.value.trim();
  await HubDB.put(MEDIA_STORE, viewing);
  openMediaFor = viewing.memberId;
  closeViewer();
  renderMembers();
});

document.getElementById("media-delete").addEventListener("click", async function () {
  const sure = confirm("Delete this from the app? This can't be undone. (It isn't deleted from your camera roll.)");
  if (!sure) return;
  await HubDB.remove(MEDIA_STORE, viewing.id);
  openMediaFor = viewing.memberId;
  closeViewer();
  renderMembers();
});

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

  const member = {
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
  };
  for (const field of TEXT_FIELDS) {
    member[field.key] = data.get(field.key).trim();
  }

  await HubDB.put(STORE, member);
  resetForm();
  renderMembers();
  // If this member is the one in "Who's here?", show their new colours now.
  HubTheme.refresh();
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

  formTitle.textContent = "Edit " + member.name;
  saveButton.textContent = "Save changes";

  // Unfold the panel and scroll down to it, since it's below the list.
  memberPanel.open = true;
  memberPanel.scrollIntoView({ behavior: "smooth" });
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
  for (const section of form.querySelectorAll("details")) section.open = false;
  formTitle.textContent = "Add a member";
  saveButton.textContent = "Add member";
  // Fold the panel away again.
  memberPanel.open = false;
}

cancelButton.addEventListener("click", resetForm);

// ---- 4. Deleting ----
async function deleteMember(member) {
  // confirm() shows an OK/Cancel box. Deleting can't be undone, so we ask.
  const media = await HubMedia.forMember(member.id);
  const extra = media.length ? " Their " + media.length + " photo/media file(s) will be deleted too." : "";
  const sure = confirm("Delete " + member.name + "? This can't be undone." + extra);
  if (!sure) return;

  await HubDB.remove(STORE, member.id);
  for (const record of media) await HubDB.remove(MEDIA_STORE, record.id);

  // If we were editing this member, leave edit mode.
  if (form.elements.id.value === member.id) resetForm();
  renderMembers();
  HubTheme.refresh(); // takes them out of "Who's here?"
}

// ---- Start: draw the role picker and the list when the page loads ----
renderRolePicker();
renderMembers();
