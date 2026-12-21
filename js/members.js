/*
  members.js — makes the Members page work.

  The pattern here is one we'll reuse for every feature:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the data with HubDB.
    3. Re-draw the list from the database ("render").
*/

// ---- 1. Find the elements on the page ----
// document.getElementById looks up an element by its id="..." in the HTML.
const form = document.getElementById("member-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const list = document.getElementById("member-list");
const emptyMessage = document.getElementById("empty-message");

const STORE = "members";

// ---- 2. Draw the list of members ----
async function renderMembers() {
  // "await" pauses here until the database answers.
  const members = await HubDB.getAll(STORE);

  // Sort alphabetically by name so the order is predictable.
  members.sort(function (a, b) {
    return a.name.localeCompare(b.name);
  });

  // Clear the old list, then build it again.
  list.innerHTML = "";
  emptyMessage.hidden = members.length > 0;

  for (const member of members) {
    list.appendChild(buildMemberItem(member));
  }
}

// Build the <li> for one member.
// We use textContent (not innerHTML) for anything a person typed.
// That way, if a name contains < or >, it shows as text instead of
// being treated as HTML. It's a good safety habit.
function buildMemberItem(member) {
  const li = document.createElement("li");
  li.className = "member";

  const swatch = document.createElement("div");
  swatch.className = "member-swatch";
  swatch.style.background = member.color;

  const info = document.createElement("div");
  info.className = "member-info";

  const name = document.createElement("h3");
  name.className = "member-name";
  name.textContent = member.name;
  info.appendChild(name);

  // Only show the optional fields if they were filled in.
  if (member.pronouns) {
    info.appendChild(makeLine(member.pronouns, "muted"));
  }
  if (member.role) {
    info.appendChild(makeLine("Role: " + member.role));
  }
  if (member.notes) {
    info.appendChild(makeLine(member.notes));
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
    role: data.get("role").trim(),
    color: data.get("color"),
    notes: data.get("notes").trim(),
  };

  await HubDB.put(STORE, member);
  resetForm();
  renderMembers();
});

// Fill the form with a member's details so they can be changed.
function startEditing(member) {
  form.elements.id.value = member.id;
  form.elements.name.value = member.name;
  form.elements.pronouns.value = member.pronouns;
  form.elements.role.value = member.role;
  form.elements.color.value = member.color;
  form.elements.notes.value = member.notes;

  formTitle.textContent = "Edit " + member.name;
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;

  // Scroll up to the form, since the list may be long.
  form.scrollIntoView({ behavior: "smooth" });
}

// Put the form back to "add" mode.
function resetForm() {
  form.reset(); // clears every input back to its starting value
  form.elements.id.value = "";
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
