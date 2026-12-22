/*
  support.js — makes the Support page work.

  Same pattern as members.js and library.js:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the plan with HubDB.
    3. Re-draw the list from the database ("render").

  Each plan is one record in the "support" store. The fields copy the
  Notion hub's "Support & Accessibility" table:
    {
      id:         "3f2a…",
      title:      "Loud places plan",
      type:       "sensory",            one of the ids in TYPES below
      useWhen:    "Too much noise, can't think",
      collective: true,                 for everyone?
      members:    ["member id", …],     and/or for these members
      notes:      "1. Headphones on\n2. …",
      created:    1766340000000,
      updated:    1766340000000
    }
*/

const STORE = "support";

// The kinds of support, from the Notion hub. To add or rename one, change
// this list: the buttons, the drop-down and the groups all come from it.
//   id:       a short name saved with each plan (don't change it once used)
//   label:    what people see
//   steps:    true = show each line of Notes as a step you can tick off
//   template: text "Fill in a template" puts in Notes. The [square
//             brackets] are the bits to fill in.
const TYPES = [
  {
    id: "shutdown",
    label: "Shutdown/meltdown plan",
    steps: false,
    template:
`Signs it's starting: [e.g. can't find words, everything is too loud]

What helps:
- [e.g. dim lights, weighted blanket]
- [e.g. no questions, just sit nearby]

What doesn't help: [e.g. being touched, being asked what's wrong]

Afterwards: [e.g. water, a snack, rest, no plans for the evening]

Who to tell: [name, or "nobody needs to know"]`,
  },
  {
    id: "sensory",
    label: "Sensory plan",
    steps: false,
    template:
`Sounds: [likes / avoids, e.g. brown noise good, sirens bad]
Light: [e.g. sunglasses indoors is fine]
Touch and textures: [e.g. soft hoodies, no tags]
Smells: [e.g. lavender ok, perfume no]
Taste: [e.g. sour sweets help reset]

Kit to carry: [e.g. earplugs, fidget, sunglasses]`,
  },
  {
    id: "routine",
    label: "Routine",
    steps: true,
    template:
`[First step, e.g. Drink a glass of water]
[Next step, e.g. Meds]
[Next step, e.g. Get dressed]
[Next step, e.g. Check the calendar]`,
  },
  {
    id: "visual",
    label: "Visual schedule",
    steps: true,
    template:
`🌅 [e.g. Wake up, curtains open]
🪥 [e.g. Teeth]
🍳 [e.g. Breakfast]
🎒 [e.g. Bag check: keys, phone, headphones]`,
  },
  {
    id: "accommodation",
    label: "Accommodation",
    steps: false,
    template:
`What we need: [e.g. written instructions instead of phone calls]

Why it helps: [optional, only if you want to explain]

Where it applies: [e.g. work, doctor, family]`,
  },
  {
    id: "script",
    label: "Script",
    steps: false,
    template:
`Situation: [e.g. ordering food, cancelling plans, being misgendered]

What to say:
"[e.g. Hi, could I get…]"

If it goes wrong:
"[e.g. Sorry, I need a minute.]"`,
  },
  {
    id: "safefoods",
    label: "Safe foods",
    steps: false,
    template:
`Always OK: [e.g. plain pasta, toast, crackers]
Good on bad days: [e.g. yoghurt, smoothies, things with no cooking]
Drinks: [e.g. oat milk, apple juice]
Avoid: [e.g. mixed textures]

Keep in stock: [e.g. noodles, cereal]`,
  },
];

// ---- 1. Find the elements on the page ----
const hereFilter = document.getElementById("here-filter");
const hereOnly = document.getElementById("here-only");
const hereLabel = document.getElementById("here-label");
const tabsBox = document.getElementById("type-tabs");
const listBox = document.getElementById("support-list");
const emptyMessage = document.getElementById("empty-message");
const formBox = document.getElementById("form-box");
const form = document.getElementById("support-form");
const formTitle = document.getElementById("form-title");
const memberBoxes = document.getElementById("member-boxes");
const notesHint = document.getElementById("notes-hint");
const templateButton = document.getElementById("template-button");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");

// Things the page remembers while it's open.
let currentType = "all"; // which type button is picked
let members = [];        // everyone, for "Who it's for"

// Small helpers.
function typeInfo(id) {
  return TYPES.find(function (t) { return t.id === id; }) || TYPES[0];
}
function memberName(id) {
  const member = members.find(function (m) { return m.id === id; });
  return member ? member.name : "";
}
function makeOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

// Whoever is picked in "Who's here?" (theme.js saves it in localStorage).
function whoIsHere() {
  return HubTheme.memberHere(); // in js/theme.js
}

// ---- Type buttons and the form's drop-down ----

function buildTypeTabs() {
  tabsBox.innerHTML = "";
  const choices = [{ id: "all", label: "All" }].concat(TYPES);
  for (const type of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = type.label;
    button.setAttribute("aria-pressed", type.id === currentType);
    button.addEventListener("click", function () {
      currentType = type.id;
      buildTypeTabs();
      renderSupport();
    });
    tabsBox.appendChild(button);
  }
}

function fillTypeSelect() {
  const select = form.elements.type;
  select.innerHTML = "";
  for (const type of TYPES) select.appendChild(makeOption(type.id, type.label));
}

// One tick box per member. Fused and dormant members are included, since
// an old plan might still be theirs.
function buildMemberBoxes() {
  memberBoxes.innerHTML = "";
  for (const member of members) {
    const label = document.createElement("label");
    label.className = "check-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "members";   // every box shares this name...
    box.value = member.id;  // ...and FormData.getAll("members") collects the ticked values
    const text = document.createElement("span");
    text.textContent = member.name;
    label.append(box, text);
    memberBoxes.appendChild(label);
  }
}

// Under the Notes box, say whether lines become tickable steps.
function updateNotesHint() {
  notesHint.textContent = typeInfo(form.elements.type.value).steps
    ? "Put one step on each line. They show up as steps you can tick off."
    : "";
}
form.elements.type.addEventListener("change", updateNotesHint);

// ---- "Only show plans for who's here" ----

// Show the tick box only when someone is picked, with their name in it.
function updateHereFilter() {
  const here = whoIsHere();
  const name = memberName(here);
  hereFilter.hidden = !name;
  if (name) hereLabel.textContent = "Only show plans for " + name + " and the Collective";
  else hereOnly.checked = false;
}

hereOnly.addEventListener("change", renderSupport);

// theme.js builds the "Who's here?" drop-down after this file runs, so we
// can't grab it directly. Instead we listen on the whole page: a "change"
// event "bubbles up" from the drop-down to the document, and we check
// whether it came from inside #theme-picker.
document.addEventListener("change", function (event) {
  if (event.target.closest("#theme-picker")) {
    updateHereFilter();
    renderSupport();
  }
});

// ---- 2. Draw the list ----

async function renderSupport() {
  const plans = await HubDB.getAll(STORE);
  const here = whoIsHere();

  listBox.innerHTML = "";
  let shown = 0;

  for (const type of TYPES) {
    if (currentType !== "all" && currentType !== type.id) continue;

    const inType = plans.filter(function (plan) {
      if (plan.type !== type.id) return false;
      // With the "who's here" box ticked, keep Collective plans and plans
      // that list the member who's here.
      if (hereOnly.checked && !plan.collective && !plan.members.includes(here)) return false;
      return true;
    });
    if (inType.length === 0) continue;

    inType.sort(function (a, b) { return a.title.localeCompare(b.title); });

    const group = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = type.label;
    group.appendChild(heading);

    const list = document.createElement("ul");
    list.className = "library-list"; // reuse the Library's list look
    for (const plan of inType) list.appendChild(buildPlanItem(plan));
    group.appendChild(list);

    listBox.appendChild(group);
    shown += inType.length;
  }

  emptyMessage.hidden = shown > 0;
  emptyMessage.textContent = plans.length === 0
    ? "No plans yet. Add one below. \"Fill in a template\" gives you a starting point."
    : "Nothing matches. Try \"All\", or untick the box at the top.";
}

// One plan: a <details>, so only the title and "Use when" show until tapped.
function buildPlanItem(plan) {
  const li = document.createElement("li");

  const details = document.createElement("details");
  details.className = "library-page support-plan";

  const summary = document.createElement("summary");
  summary.textContent = plan.title;
  details.appendChild(summary);

  // "Use when" goes inside the <summary>, under the title, so it can be
  // read without opening the plan. (Anything outside <summary> is hidden
  // while a <details> is closed.) The CSS puts it on its own line.
  if (plan.useWhen) {
    const when = document.createElement("span");
    when.className = "use-when";
    when.textContent = "Use when: " + plan.useWhen;
    summary.appendChild(when);
  }

  // Who it's for, as little tags.
  const tags = document.createElement("div");
  tags.className = "tags";
  const names = [];
  if (plan.collective) names.push("Collective");
  for (const id of plan.members) {
    const name = memberName(id);
    if (name) names.push(name); // skip members who were deleted
  }
  for (const name of names) {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = name;
    tags.appendChild(tag);
  }
  if (names.length > 0) details.appendChild(tags);

  // The notes: as tickable steps for routines and schedules, otherwise as
  // plain text with its line breaks kept.
  if (typeInfo(plan.type).steps) {
    details.appendChild(buildSteps(plan.notes));
  } else if (plan.notes) {
    const body = document.createElement("div");
    body.className = "page-text pre-line";
    body.textContent = plan.notes;
    details.appendChild(body);
  }

  const buttons = document.createElement("div");
  buttons.className = "button-row";

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "secondary";
  editButton.textContent = "Edit";
  editButton.addEventListener("click", function () { startEditing(plan); });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "danger";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", function () { deletePlan(plan); });

  buttons.append(editButton, deleteButton);
  details.appendChild(buttons);

  li.appendChild(details);
  return li;
}

// Turn each non-empty line into a tick box. The ticks are NOT saved: they
// reset when the page reloads, so the routine is fresh next time.
function buildSteps(notes) {
  const list = document.createElement("ol");
  list.className = "steps";
  const lines = (notes || "").split("\n")
    .map(function (line) { return line.trim(); })
    .filter(function (line) { return line !== ""; });
  for (const line of lines) {
    const li = document.createElement("li");
    const label = document.createElement("label");
    label.className = "check-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    const text = document.createElement("span");
    text.textContent = line;
    label.append(box, text);
    li.appendChild(label);
    list.appendChild(li);
  }
  return list;
}

// ---- 3. Saving: add or edit ----

form.addEventListener("submit", async function (event) {
  event.preventDefault(); // don't reload the page

  const data = new FormData(form);
  const id = data.get("id");
  const old = id ? await HubDB.get(STORE, id) : null;
  const now = Date.now();

  await HubDB.put(STORE, {
    id: id || crypto.randomUUID(),
    title: data.get("title").trim(),
    type: data.get("type"),
    useWhen: data.get("useWhen").trim(),
    // A ticked checkbox is in FormData as "on"; an unticked one is missing.
    collective: data.get("collective") === "on",
    // getAll gives every ticked member box's value, as an array.
    members: data.getAll("members"),
    notes: data.get("notes").trim(),
    created: old ? old.created : now,
    updated: now,
  });

  resetForm();
  renderSupport();
});

// Put the template for the chosen type into Notes. If there's already
// something there, check first so nothing is lost by accident.
templateButton.addEventListener("click", function () {
  const notes = form.elements.notes;
  if (notes.value.trim() !== "" &&
      !confirm("Replace what's in Notes with the template?")) return;
  notes.value = typeInfo(form.elements.type.value).template;
  notes.focus();
});

function startEditing(plan) {
  form.elements.id.value = plan.id;
  form.elements.title.value = plan.title;
  form.elements.type.value = plan.type;
  form.elements.useWhen.value = plan.useWhen;
  form.elements.collective.checked = plan.collective;
  for (const box of memberBoxes.querySelectorAll("input")) {
    box.checked = plan.members.includes(box.value);
  }
  form.elements.notes.value = plan.notes;
  updateNotesHint();

  formTitle.textContent = "Edit \"" + plan.title + "\"";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

function resetForm() {
  form.reset();
  form.elements.id.value = "";
  // New plans start as the type being looked at, for whoever's here.
  if (currentType !== "all") form.elements.type.value = currentType;
  const here = whoIsHere();
  for (const box of memberBoxes.querySelectorAll("input")) {
    box.checked = box.value === here;
  }
  updateNotesHint();
  formTitle.textContent = "Add a plan";
  saveButton.textContent = "Add plan";
  cancelButton.hidden = true;
  formBox.open = false;
}

cancelButton.addEventListener("click", resetForm);

// Opening "Add a plan" while a type is picked starts it as that type.
formBox.addEventListener("toggle", function () {
  if (formBox.open && !form.elements.id.value) {
    if (currentType !== "all") form.elements.type.value = currentType;
    updateNotesHint();
  }
});

// ---- 4. Deleting ----

async function deletePlan(plan) {
  const sure = confirm("Delete \"" + plan.title + "\"? This can't be undone.");
  if (!sure) return;
  await HubDB.remove(STORE, plan.id);
  if (form.elements.id.value === plan.id) resetForm();
  renderSupport();
}

// ---- Start ----

async function start() {
  members = await HubDB.getAll("members");
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });

  buildTypeTabs();
  fillTypeSelect();
  buildMemberBoxes();
  resetForm();
  updateHereFilter();
  // Arrived from a member's own page? Tick "Only show plans for…" for them.
  if (HubTheme.linkedMember() && !hereFilter.hidden) hereOnly.checked = true;
  renderSupport();
}

start();
